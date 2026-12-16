import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as pause } from "node:timers/promises";
import {
  campuses,
  compare,
  evidence,
  parse,
  duration,
} from "../src/shared/core.ts";
import { plan, search, normalize } from "../src/server/provider.ts";
test("IST intent and comparison including unknown fares", async () => {
  const q = parse("Get me to MSRIT before 9 am for under ₹50");
  assert.equal(q.to, "MSRIT");
  assert.equal(q.when, "Arrive by");
  assert.equal(q.clock.slice(-5), "09:00");
  assert.equal(q.budget, "49.99");
  const [a] = await search("indira"),
    [b] = campuses,
    [c] = await search("MG Road");
  for (const [x, y] of [
    [a, b],
    [b, a],
    [c, a],
  ]) {
    const opts = await plan(x, y, 1800000000000, true, "Quickest", true);
    assert(opts.every((r) => r.end === 1800000000000));
    assert.equal(duration(opts[0]), 33 * 60000);
    const modes = ["Bus", "Metro", "Walk", "Auto"];
    assert.equal(compare(opts, "", modes, "")[1].labels, "Cheapest");
    assert.deepEqual(
      compare(opts, q.budget, modes, q.order),
      compare(opts, "49.99", modes, "Quickest"),
    );
    assert.equal(compare(opts, "49.99", modes, "").length, 2);
  }
});
test("Google transit response contract and connection wait", () => {
  const t = 1800000000000;
  const step = (n: number) => ({
    travelMode: "TRANSIT",
    polyline: { encodedPolyline: "_p~iF~ps|U" },
    transitDetails: {
      stopDetails: {
        departureTime: new Date(t + n).toISOString(),
        arrivalTime: new Date(t + n + 60000).toISOString(),
        departureStop: { name: "A" },
        arrivalStop: { name: "B" },
      },
      transitLine: { nameShort: "T", vehicle: { type: "BUS" } },
    },
  });
  const v = normalize(
    {
      legs: [{ steps: [step(0), step(180000)] }],
      travelAdvisory: {
        transitFare: { currencyCode: "INR", units: "20", nanos: 500000000 },
      },
    },
    t,
    false,
  );
  assert.equal(v.fare, 20.5);
  assert.equal(v.changes, 1);
  assert.equal(duration(v), 240000);
  assert.equal(v.legs[0].mode, "Bus");
});
test("held out intervals require independent evidence", () => {
  const rows = Array.from({ length: 8 }, (_, i) => ({
    user: i % 3,
    at: Date.now() - (8 - i) * 600000,
  }));
  assert.equal(evidence(rows).wait, 5);
  assert.equal(evidence(rows.map((r) => ({ ...r, user: 1 }))).score, undefined);
});
test("private data, voting, deduplication, share expiry and revocation", async (t) => {
  const url = "http://127.0.0.1:39473/api/";
  const local =
    process.env.RM_IN_PROCESS === "1"
      ? await (await import("./in-process.ts")).inProcess()
      : undefined;
  if (!local) {
    const proc = spawn(process.execPath, ["src/server/server.ts"], {
      env: {
        ...process.env,
        DB: ":memory:",
        PORT: "39473",
        PROVIDER: "fixture",
      },
    });
    t.after(() => {
      proc.kill();
    });

    for (let i = 0; i < 60; i++) {
      try {
        await fetch(url);
        break;
      } catch {
        await pause(50);
      }
    }
  }
  let cookie = "";
  async function post(path: string, b: unknown = {}, ok = true) {
    const res = await (local ?? fetch)(url + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", cookie },
      body: JSON.stringify(b),
    });
    cookie = res.headers.get("set-cookie")?.split(";")[0] || cookie;
    const data = await res.json();
    assert.equal(res.ok, ok, path + JSON.stringify(data));
    return data;
  }
  const password = "sample-login-123",
    campus = "MSRIT",
    service = ["B", "north", "A"];
  await post("register", { email: "one@example.org", password });
  const first = cookie;
  await post("save", { home: campuses[0], campus, service });
  await post("expense", { mode: "Bus", day: "2025-01-01", paise: 2500 });
  await post("tip", { topic: "Campus", campus, body: "Board here" });
  await post("report", { service });
  await post("report", { service }, false);
  assert.equal((await post("evidence", { service })).count, 1);
  const trip = await post("start"),
    link = await post("share", trip);
  await post("register", { email: "two@example.org", password });
  assert.deepEqual(await post("me"), { expenses: [] });
  await post("remove", { id: 1 });
  await post("delete", { id: 1 });
  await post("share", trip, false);
  await post("vote", { id: 1 });
  await post("vote", { id: 1 });
  assert.equal((await post("tips", { campus }))[0].votes, 1);
  await post("vote", { id: 1, undo: true });
  assert.equal((await post("shared", link)).status, "On trip");
  cookie = first;
  assert.equal((await post("me")).expenses[0].paise, 2500);
  assert.equal((await post("me")).pref.campus, campus);
  await post("revoke", trip);
  await post("shared", link, false);
  await post("end", trip);
});
test("Google request boundary, empty coverage, quota failure and Places result", async () => {
  const prev = globalThis.fetch;
  process.env.PROVIDER = "google";
  const google = await import("../src/server/provider.ts?mock" as string);
  try {
    globalThis.fetch = async (url, opts) => {
      const body = JSON.parse(String(opts?.body));
      if (String(url).includes("places.googleapis.com")) {
        assert.equal(body.textQuery, "Cubbon");
        return Response.json({
          places: [
            {
              displayName: { text: "Test Park" },
              formattedAddress: "Test",
              location: { latitude: 13, longitude: 77.5 },
              id: "abc",
            },
          ],
        });
      }
      assert.equal(body.travelMode, "TRANSIT");
      assert.equal(body.arrivalTime, new Date(1800000000000).toISOString());
      return Response.json({});
    };
    const [p] = await google.search("Cubbon");
    assert.equal(p.id, "abc");
    const call = () =>
      google.plan(p, campuses[0], 1800000000000, true, "Quickest", false);
    assert.deepEqual(await call(), []);
    globalThis.fetch = async () => new Response("", { status: 429 });
    await assert.rejects(call, /Quota/);
  } finally {
    globalThis.fetch = prev;
    delete process.env.PROVIDER;
  }
});

import { convert, decodeVehicles } from "../src/server/otp.ts";
test("OTP preserves boarding, direction and realtime fields without inventing platforms", () => {
  const l = convert({
    mode: "BUS",
    startTime: 1000,
    endTime: 5000,
    from: { name: "A", lat: 13, lon: 77.5 },
    to: { name: "B", lat: 13, lon: 77.6 },
    route: { shortName: "Test" },
    trip: { gtfsId: "BMTC:example" },
    headsign: "North",
    distance: 123,
    realTime: true,
  });
  assert.equal(l.line, "Test");
  assert.deepEqual(l.boarding, [13, 77.5]);
  assert.equal(l.realtime, true);
  assert.equal(l.platform, undefined);
  assert.equal(l.head, "North");
});
test("VehiclePositions decodes a vehicle and ignores unneeded fields", () => {
  const bytes = Buffer.from("1210220e0a080a01581a0331323322002801", "hex");
  const [entry] = decodeVehicles(bytes);
  assert.equal(entry.vehicle?.trip?.tripId, "X");
  assert.equal(entry.vehicle?.trip?.startDate, "123");
  assert.equal(entry.vehicle?.timestamp, 1);
});

import {
  matchArrivals,
  arrivalText,
  keyOf,
  type Feed,
} from "../src/shared/arrivals.ts";
import type { Leg } from "../src/shared/core.ts";
test("Reclaim arrival and vehicle matching, midnight, stale feeds and partial outages", () => {
  const now = Date.parse("2026-12-16T23:58:00+05:30");
  const timestamp = String(now / 1000);
  const leg: Leg = {
    mode: "Bus",
    line: "test",
    from: "A",
    to: "B",
    head: "B",
    meters: 1000,
    path: [],
    start: now + 360000,
    end: now + 720000,
    trip: "BMTC:t",
    serviceDate: "20261216",
    tracking: { route: "r", from: "a", to: "b", board: 1, exit: 2 },
  };
  const trip = {
    tripId: "t",
    routeId: "r",
    startDate: "20261216",
    scheduleRelationship: "SCHEDULED",
  };
  const rows = [
    { stopId: "a", stopSequence: 1, arrival: { time: now / 1000 + 180 } },
    { stopId: "b", stopSequence: 2, arrival: { time: now / 1000 + 540 } },
  ];
  const times: Feed = {
    header: { timestamp },
    entity: [{ tripUpdate: { timestamp, trip, stopTimeUpdate: rows } }],
  };
  const gps: Feed = {
    header: { timestamp },
    entity: [
      {
        vehicle: {
          timestamp,
          trip,
          position: { latitude: 13, longitude: 77.55 },
        },
      },
    ],
  };
  const match = () => matchArrivals([leg], times, gps, now)[keyOf(leg)];
  assert.equal(match().board, now + 180000);
  assert.equal(match().exit, now + 540000);
  assert.deepEqual(match().gps, [13, 77.55]);
  assert.match(arrivalText(leg, match(), now), /00:01 tomorrow \(in 3 min\)/);
  assert.deepEqual(
    matchArrivals([leg], times, gps, now + 300000)[keyOf(leg)],
    {},
  );
  assert.equal(
    matchArrivals([leg], undefined, gps, now)[keyOf(leg)].board,
    undefined,
  );
  assert.equal(
    matchArrivals([leg], times, undefined, now)[keyOf(leg)].board,
    now + 180000,
  );
  trip.startDate = "20261215";
  assert.deepEqual(match(), {});
  trip.startDate = "20261216";
  rows[0].stopSequence = 7;
  assert.equal(match().board, undefined);
  trip.scheduleRelationship = "CANCELED";
  assert.equal(match().warning, "Trip cancelled");
  assert.equal(match().gps, undefined);
  trip.tripId = "extra";
  trip.scheduleRelationship = "NEW";
  assert.equal(match().extra, true);
  rows.reverse();
  assert.deepEqual(match(), {});
});
