import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import worker from "../worker/index.ts";
import {
  campuses,
  parse,
  evidence,
  spending,
  nextClass,
  ist,
  distance,
} from "../src/shared/core.ts";
test("incremental migration preserves legacy reports in both schemas", () => {
  for (const files of [
    ["migrations/001.sql", "migrations/002.sql"],
    ["worker/migrations/0001_schema.sql", "worker/migrations/0002_commute.sql"],
  ]) {
    const db = new DatabaseSync(":memory:");
    db.exec(readFileSync(files[0], "utf8"));
    db.exec("insert into arrivals values(1,'legacy',123)");
    db.exec(readFileSync(files[1], "utf8"));
    assert.equal(
      db.prepare("select kind from arrivals").get()?.kind,
      "Arrived",
    );
    db.close();
  }
});
test("Worker with SQLite D1 adapter verifies session, reports, moderation, verification, sharing and trip expenses", async () => {
  const db = new DatabaseSync(":memory:");
  for (const file of ["0001_schema", "0002_commute"])
    db.exec(readFileSync("worker/migrations/" + file + ".sql", "utf8"));
  const limit = { limit: async () => ({ success: true }) };
  const env = {
    GENERAL: limit,
    AUTH: limit,
    WRITE: limit,
    MODERATOR_ID: "2",
    PEPPER: "test",
    DB: {
      prepare: (q: string) => ({
        bind: (...p: any[]) => ({
          first: () => db.prepare(q).get(...p),
          all: () => ({ results: db.prepare(q).all(...p) }),
          run: () => ({
            meta: { last_row_id: db.prepare(q).run(...p).lastInsertRowid },
          }),
        }),
      }),
    },
  };
  let cookie = "";
  async function post(k: string, b: any = {}, status = 200) {
    const res = (await worker.fetch(
      new Request("https://example.org/api/" + k, {
        method: "POST",
        headers: { "Content-Type": "application/json", cookie },
        body: JSON.stringify(b),
      }),
      env,
    )) as Response;
    cookie = res.headers.get("set-cookie")?.split(";")[0] ?? cookie;
    const data = await res.json();
    assert.equal(res.status, status, k + JSON.stringify(data));
    return data;
  }
  const login = { email: "one@example.org", password: "test-pass-123" },
    campus = "MSRIT",
    service = ["A", "B", "C"];
  await post("report", { service }, 401);
  await post("register", login);
  await post("logout");
  await post("login", login);
  const first = cookie;
  await post("save", { campus, service, home: campuses[0] });
  const profile = {
    name: "Alice",
    year: 3,
    branch: "CS",
    review: true,
    publish: true,
    classes: Array(7).fill(""),
    budget: 50000,
    buffer: 15,
    evening: "20:00",
    modes: ["Bus", "Walk"],
  };
  await post("profile", profile);
  assert.equal((await post("me")).profile.budget, 50000);
  assert.equal((await post("me")).pref.campus, campus);
  await post("verify", { id: 1 }, 403);
  await post("tip", { campus, topic: "Campus", body: "Example" });
  for (const kind of ["Arrived", "Crowded", "Skipped stop", "Delayed"]) {
    const data = { kind, service, delay: 5, ref: { route: "1", from: "2" } };
    await post("report", data);
    await post("report", data, 400);
    db.exec("update arrivals set at=at-61000");
    await post("report", data, 400);
  }
  const stats = await post("evidence", { service });
  assert.equal(stats.reports.length, 4);
  assert.equal(stats.count, 1);
  assert.equal(stats.delay, undefined);
  assert.equal(stats.reports[0].user, undefined);
  const trip = await post("start", { eta: Date.now() + 600000 });
  const link = await post("share", trip);
  const consent = await post("publish", trip);
  await post("locate", { ...trip, ...consent, p: campuses[0].p });
  assert.ok((await post("shared", link)).location);
  await post("unlocate", trip);
  await post("locate", { ...trip, ...consent, p: campuses[0].p }, 400);
  assert.equal((await post("shared", link)).location, null);
  await post("revoke", trip);
  await post("shared", link, 400);
  const next = await post("share", trip);
  db.exec("update trips set expires=1");
  await post("shared", next, 400);
  await post("arrive", trip);
  const expense = {
    journey: trip.id,
    day: ist().slice(0, 10),
    paise: 2500,
    mode: "Bus",
  };
  await post("expense", expense);
  await post("expense", expense, 400);
  await post("register", { ...login, email: "two@example.org" });
  await post("expense", expense, 400);
  await post("vote", { id: 1 });
  await post("verify", { ...(await post("reviews"))[0], approve: true });
  const tip = (await post("tips", { campus }))[0];
  assert.equal(tip.votes, 1);
  assert.equal(JSON.parse(tip.author).verified, 1);
  await post("moderate", { id: 1, hidden: true });
  cookie = first;
  assert.equal((await post("tips", { campus })).length, 0);
  assert.equal((await post("me")).expenses.length, 1);
  db.close();
});
test("IST commute intent, weekly spending and evidence thresholds", () => {
  assert.equal(parse("Get me home after 5 PM").to, "home");
  assert.equal(
    parse("Find the cheapest route to college tomorrow").order,
    "Cheapest",
  );
  assert.equal(parse("Get to college with less walking").order, "Less walking");
  assert.equal(
    parse("Find a route with fewer transfers").order,
    "Fewer transfers",
  );
  assert.equal(
    parse("Find a route from Indiranagar to MSRIT under ₹60.").budget,
    "59.99",
  );
  const now = Date.parse("2026-12-14T04:00:00+05:30");
  assert.equal(ist(nextClass(["", "09:00"], now)), "2026-12-14T09:00");
  const totals = spending(
    [
      { day: "2026-12-13", paise: 50 },
      { day: "2026-12-14", paise: 100 },
    ],
    "2026-12-14",
  );
  assert.deepEqual(
    [totals.total, totals.previous, totals.months["2026-12"]],
    [100, 50, 150],
  );
  assert.ok(distance([13, 77.5], [13, 77.501]) < 110);
  const rows = [1, 2, 1].map((user, i) => ({
    user,
    at: now - i * 60000,
    kind: "Delayed",
    delay: 10,
  }));
  assert.equal(evidence(rows, now).delay, 10);
  assert.equal(evidence(rows, now).score, undefined);
});

import { connect, street } from "../src/client/streets.ts";
import {
  compare,
  route,
  reliability,
  type Route,
  type Leg,
} from "../src/shared/core.ts";

test("guest planner uses compressed GTFS in both directions, supports reverse searches and identifies bus services", async (t) => {
  const previous = globalThis.fetch;
  const scope = globalThis as any;
  t.after(() => {
    globalThis.fetch = previous;
    delete scope.self;
  });
  let result: any;
  scope.self = {
    postMessage: (m: any) => {
      result = m;
    },
  };
  globalThis.fetch = async (url) => new Response(readFileSync("public" + url));
  await import("../src/client/transit.worker.ts");
  async function call(k: string, b: any) {
    await scope.self.onmessage({ data: { k, b } });
    assert.equal(result.error, undefined);
    return result.value;
  }
  const [home] = await call("search", { q: "Indiranagar" });
  const campus = campuses[0];
  const day = ist(
    Date.parse(
      JSON.parse(readFileSync("public/transit/manifest.json", "utf8")).verified,
    ) + 86400000,
  ).slice(0, 10);
  const time = Date.parse(day + "T09:00:00+05:30");
  for (const [a, c] of [
    [home, campus],
    [campus, home],
  ]) {
    const results: Route[] = await call("plan", {
      a,
      c,
      time,
      when: "Arrive by",
      modes: ["Metro", "Bus", "Walk"],
    });
    assert.ok(results.length);
    assert.ok(results.every((r) => r.end <= time));
    const bus = results.flatMap((r) => r.legs).find((l) => l.mode === "Bus");
    if (bus) {
      assert.ok(bus.tracking?.route);
      const found = await call("service", {
        service: [bus.line, bus.head, bus.from],
      });
      if (found) assert.equal(found.ref.from, bus.tracking.from);
    }
  }
});
test("OSRM response geometry, auto timing, fare exclusions and connection checks", async (t) => {
  const previous = globalThis.fetch;
  t.after(() => {
    globalThis.fetch = previous;
  });
  globalThis.fetch = async (url) => {
    assert.match(String(url), /routed-car/);
    return Response.json({
      code: "Ok",
      routes: [
        {
          duration: 100,
          distance: 500,
          geometry: {
            coordinates: [
              [77.5, 13],
              [77.51, 13],
            ],
          },
          legs: [{ steps: [] }],
        },
      ],
    });
  };
  const leg = await street(
    { name: "A", p: [13, 77.5] },
    { name: "B", p: [13, 77.51] },
    "Auto",
  );
  assert.deepEqual(leg.path[0], [13, 77.5]);
  const direct = connect(undefined, 0, leg, 500000, true);
  assert.equal(direct.start, 400000);
  assert.equal(direct.fare, undefined);
  assert.equal(compare([direct], "60", ["Auto"], "").length, 0);
  for (const mode of ["Metro", "Bus"]) {
    const ride = { ...leg, mode, start: 150000, end: 250000 };
    const walk = { ...leg, mode: "Walk" };
    const base = route(
      [walk, ride, { ...walk, start: 250000, end: 350000 }],
      30,
      0,
      "test",
    );
    assert.equal(connect(base, 0, leg, 0, false).legs[0].mode, "Auto");
    assert.equal(connect(base, 2, leg, 0, false).end, 350000);
    assert.throws(() => connect(base, 0, leg, 100000, false), /miss/);
  }
});
test("statistical holdout and delay risk only with sufficient independent evidence", () => {
  const now = Date.now();
  const events = Array.from({ length: 10 }, (_, i) => ({
    user: i % 3,
    at: now - (10 - i) * 600000,
  }));
  const community = evidence([
    ...events,
    ...[1, 2].map((user) => ({ user, at: now, delay: 10, kind: "Delayed" })),
  ]);
  assert.equal(community.mae, 0);
  assert.equal(community.wait, 5);
  const bus: Leg = {
    line: "A",
    mode: "Bus",
    start: now,
    end: now + 300000,
    community,
    from: "A",
    to: "B",
    head: "B",
    path: [],
    meters: 0,
  };
  const r = route(
    [bus, { ...bus, start: now + 360000, end: now + 600000 }],
    0,
    now,
    "test",
  );
  assert.equal(reliability(r), 49);
  assert.equal(
    reliability({ ...r, legs: [{ ...bus, community: undefined }] }),
    undefined,
  );
});

import { eveningTrip, nearbyAlert, savings } from "../src/shared/core.ts";
test("evening reminders, transfer and destination alerts reject inaccurate fixes", () => {
  const at = Date.parse("2026-12-17T19:30:00+05:30");
  assert.equal(eveningTrip(at, "19:30"), true);
  assert.equal(eveningTrip(at, "20:00"), false);
  const legs = [{ mode: "Bus" }, { mode: "Walk" }, { mode: "Metro" }] as Leg[];
  assert.equal(nearbyAlert(legs, 0, 260, 100), undefined);
  assert.equal(nearbyAlert(legs, 0, 320, 40), undefined);
  assert.equal(nearbyAlert(legs, 0, 260, 30), "Get off for your transfer");
  assert.equal(nearbyAlert(legs, 1, 200, 20), "Prepare to transfer");
  assert.equal(nearbyAlert(legs, 2, 200, 20), "Approaching destination");
});
test("monthly savings counts metro card charges on every ride", () => {
  assert.equal(savings(5000, 2, 50000, 22, 2, false)?.saved, 60000);
  assert.equal(savings(5000, 2, 2000, 22, 2, true)?.saved, 22000);
  assert.equal(savings(0, 0, 2000, 22, 2, true), undefined);
  assert.equal(savings(5000, 2, 2000, 32, 2, true), undefined);
});
