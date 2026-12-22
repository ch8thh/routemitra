import { test } from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import worker from "../worker/index.ts";
import {
  autoFare,
  campuses,
  DELAY_TTL_MS,
  parse,
  evidence,
  spending,
  nextClass,
  ist,
  distance,
  matchAlertsToRoute,
  matchCampuses,
  routeKeyOf,
  summarizeFeedback,
} from "../src/shared/core.ts";
test("incremental migration preserves legacy reports in both schemas", () => {
  for (const files of [
    [
      "migrations/001.sql",
      "migrations/002.sql",
      "migrations/003.sql",
      "migrations/004.sql",
    ],
    [
      "worker/migrations/0001_schema.sql",
      "worker/migrations/0002_commute.sql",
      "worker/migrations/0003_feedback.sql",
      "worker/migrations/0004_alerts.sql",
    ],
  ]) {
    const db = new DatabaseSync(":memory:");
    db.exec(readFileSync(files[0], "utf8"));
    db.exec("insert into arrivals values(1,'legacy',123)");
    db.exec(readFileSync(files[1], "utf8"));
    db.exec(readFileSync(files[2], "utf8"));
    db.exec(readFileSync(files[3], "utf8"));
    assert.equal(
      db.prepare("select kind from arrivals").get()?.kind,
      "Arrived",
    );
    assert.equal(
      db.prepare("select count(*) as n from feedback").get()?.n,
      0,
    );
    assert.equal(db.prepare("select count(*) as n from alerts").get()?.n, 0);
    db.close();
  }
});
test("Worker with SQLite D1 adapter verifies session, reports, moderation, verification, sharing and trip expenses", async () => {
  const db = new DatabaseSync(":memory:");
  for (const file of [
    "0001_schema",
    "0002_commute",
    "0003_feedback",
    "0004_alerts",
  ])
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
  assert.equal(direct.estimatedFare?.fare, 36);
  assert.equal(compare([direct], "60", ["Auto"], "").length, 0);
  // Official Bengaluru RTA meter fare (Aug 2025): ₹36 first 2 km, ₹18/km after, 1.5× night (22:00–05:00 IST).
  const dayIst = Date.parse("2026-12-22T14:00:00+05:30");
  const nightIst = Date.parse("2026-12-22T22:30:00+05:30");
  assert.deepEqual(autoFare(1200, dayIst), { fare: 36, night: false });
  assert.deepEqual(autoFare(2000, dayIst), { fare: 36, night: false });
  assert.deepEqual(autoFare(4500, dayIst), { fare: 81, night: false });
  assert.deepEqual(autoFare(4500, nightIst), { fare: 122, night: true });
  assert.deepEqual(autoFare(2000, Date.parse("2026-12-22T05:00:00+05:30")), {
    fare: 36,
    night: false,
  });
  assert.equal(autoFare(0, dayIst), undefined);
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

test("post-journey route feedback enforces profile, arrived trip ownership, uniqueness, rate limits and public privacy", async () => {
  const db = new DatabaseSync(":memory:");
  for (const file of [
    "0001_schema",
    "0002_commute",
    "0003_feedback",
    "0004_alerts",
  ])
    db.exec(readFileSync("worker/migrations/" + file + ".sql", "utf8"));
  const limit = { limit: async () => ({ success: true }) };
  const env = {
    GENERAL: limit,
    AUTH: limit,
    WRITE: limit,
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
    assert.equal(res.status, status, k + " " + JSON.stringify(data));
    return data;
  }
  const legs = [
    { mode: "Bus", line: "500D", from: "Indiranagar", to: "Majestic" },
    { mode: "Metro", line: "Green Line", from: "Majestic", to: "Yeshwanthpur" },
  ];
  const basePayload = {
    campus: "MSRIT",
    legs,
    affected: [0],
    rating: 5,
    verdict: "Recommend",
    tags: ["On time"],
    note: "Smooth morning ride",
    authorName: "Spoofed",
    authorYear: 5,
  };
  // Guest cannot submit feedback.
  await post("feedback", { ...basePayload, journey: 1 }, 401);

  // Register user 1 (no profile yet).
  await post("register", {
    email: "alice@example.org",
    password: "test-pass-1234",
  });
  const aliceCookie = cookie;
  const activeTrip = await post("start");
  // Missing profile rejected even with arrived trip.
  await post("arrive", activeTrip);
  await post("feedback", { ...basePayload, journey: activeTrip.id }, 400);

  // Save profile with publish=false — feedback MUST still work and expose name + year only!
  await post("profile", {
    name: "Asha",
    branch: "ISE",
    year: 3,
    publish: false,
    review: false,
    modes: ["Bus", "Metro", "Walk"],
    classes: Array(7).fill(""),
    buffer: 15,
    evening: "20:00",
  });

  // Invalid / nonexistent / ended trips rejected.
  await post("feedback", { ...basePayload, journey: 999 }, 400);
  const ongoing = await post("start");
  await post("feedback", { ...basePayload, journey: ongoing.id }, 400);
  await post("end", ongoing);
  await post("feedback", { ...basePayload, journey: ongoing.id }, 400);

  // Pending arrived trip shows in me.
  assert.equal((await post("me")).pendingFeedback[0].id, activeTrip.id);

  // Valid arrived trip succeeds, ignoring spoofed author fields.
  const created = await post("feedback", {
    ...basePayload,
    journey: activeTrip.id,
  });
  assert.equal(created.summary.riders, 1);

  // Duplicate submission for same journey rejected with 409.
  await post("feedback", { ...basePayload, journey: activeTrip.id }, 409);

  // Rate limit: second trip within 60s rejected with 429.
  const trip2 = await post("start");
  await post("arrive", trip2);
  await post("feedback", { ...basePayload, journey: trip2.id }, 429);

  // Move timestamp back 61s and verify daily cap of 10.
  db.exec("update feedback set at=at-61000");
  await post("feedback", { ...basePayload, journey: trip2.id }, 200);
  for (let i = 0; i < 8; i++) {
    db.exec("update feedback set at=at-61000");
    const t = await post("start");
    await post("arrive", t);
    await post("feedback", { ...basePayload, journey: t.id }, 200);
  }
  db.exec("update feedback set at=at-61000");
  const trip11 = await post("start");
  await post("arrive", trip11);
  await post("feedback", { ...basePayload, journey: trip11.id }, 429);

  // User 2 cannot submit feedback referencing User 1's arrived trip.
  await post("register", {
    email: "bob@example.org",
    password: "test-pass-1234",
  });
  await post("profile", {
    name: "Bharath",
    branch: "ECE",
    year: 2,
    publish: false,
    review: false,
    modes: ["Bus", "Walk"],
    classes: Array(7).fill(""),
    buffer: 15,
    evening: "20:00",
  });
  await post("feedback", { ...basePayload, journey: activeTrip.id }, 400);

  // Guest reads public feedback and rankings without cookies.
  cookie = "";
  const list = await post("feedbacks", { campus: "MSRIT" });
  assert.equal(list.items.length, 10);
  assert.deepEqual(list.items[0].author, { name: "Asha", year: 3 });
  assert.equal(list.items[0].user, undefined);
  assert.equal(list.items[0].email, undefined);
  assert.equal(list.items[0].author.branch, undefined);
  // One account submitting 10 trips counts as 1 effective rider!
  assert.equal(list.summaries[0].riders, 1);
  assert.equal(list.summaries[0].reports, 10);
  assert.equal(list.summaries[0].status, "Early feedback");
  assert.ok(Math.abs(list.summaries[0].minutesDelta) <= 1.5);

  const key = routeKeyOf(legs);
  const rankings = await post("rankings", { campus: "MSRIT", routeKeys: [key] });
  assert.equal(rankings[key].riders, 1);

  // Verify Alice sees her own feedbackCount.
  cookie = aliceCookie;
  assert.equal((await post("me")).feedbackCount, 10);
  db.close();
});

test("Bayesian route feedback ranking handles sparse, dominant, negative, stale and conflicting reports", () => {
  const now = Date.parse("2026-12-22T12:00:00+05:30");
  const legA: Leg = {
    mode: "Bus",
    line: "276",
    from: "Majestic",
    to: "MSRIT",
    head: "Vidyaranyapura",
    start: now,
    end: now + 30 * 60000,
    path: [],
    meters: 5000,
  };
  const legB: Leg = {
    ...legA,
    line: "500D",
    end: now + 34 * 60000,
  };
  const routeA = route([legA], 25, now, "test");
  const routeB = route([legB], 25, now, "test");
  const keyA = routeKeyOf([legA]);
  const keyB = routeKeyOf([legB]);

  // 1. Single glowing review on slower route B must NOT flip a 4-min lead.
  routeB.feedback = summarizeFeedback(
    keyB,
    [{ user: 1, rating: 5, verdict: "Recommend", at: now }],
    now,
  );
  assert.equal(routeB.feedback.status, "Early feedback");
  assert.ok(Math.abs(routeB.feedback.minutesDelta) <= 1.5);
  assert.equal(
    compare([routeA, routeB], "", ["Bus"], "Recommended")[0].r,
    routeA,
  );
  assert.equal(
    compare([routeA, routeB], "", ["Bus"], "Recommended").some((x) =>
      x.labels.includes("Community pick"),
    ),
    false,
  );

  // 2. Five distinct students recommending route B flips ranking in Recommended order,
  // while Quickest preserves timetable duration.
  routeB.feedback = summarizeFeedback(
    keyB,
    [1, 2, 3, 4, 5].map((u) => ({
      user: u,
      rating: 5,
      verdict: "Recommend",
      at: now - 3600000,
    })),
    now,
  );
  assert.equal(routeB.feedback.status, "Preferred by students");
  const recommended = compare([routeA, routeB], "", ["Bus"], "Recommended");
  assert.equal(recommended[0].r, routeB);
  assert.match(recommended[0].labels, /Community pick/);
  assert.equal(recommended[1].labels, "Fastest · Cheapest");
  assert.equal(compare([routeA, routeB], "", ["Bus"], "Quickest")[0].r, routeA);

  // 3. Five distinct students avoiding route A penalizes it behind unrated route B.
  routeA.feedback = summarizeFeedback(
    keyA,
    [11, 12, 13, 14, 15].map((u) => ({
      user: u,
      rating: 1,
      verdict: "Avoid",
      at: now,
    })),
    now,
  );
  routeB.feedback = undefined;
  assert.equal(routeA.feedback.status, "Caution advised");
  assert.ok(routeA.feedback.minutesDelta > 5);
  assert.equal(
    compare([routeA, routeB], "", ["Bus"], "Recommended")[0].r,
    routeB,
  );

  // 4. Conflicting reports are damped and marked Mixed reports, never Community pick.
  const mixed = summarizeFeedback(
    keyB,
    [
      ...[1, 2, 3].map((u) => ({
        user: u,
        rating: 5,
        verdict: "Recommend" as const,
        at: now,
      })),
      ...[4, 5, 6].map((u) => ({
        user: u,
        rating: 1,
        verdict: "Avoid" as const,
        at: now,
      })),
    ],
    now,
  );
  assert.equal(mixed.conflicting, true);
  assert.equal(mixed.status, "Mixed reports");
  assert.equal(mixed.minutesDelta, 0);

  // 5. Reports older than 180 days are excluded.
  const stale = summarizeFeedback(
    keyB,
    [{ user: 1, rating: 5, verdict: "Recommend", at: now - 181 * 86400000 }],
    now,
  );
  assert.equal(stale.reports, 0);
  assert.equal(stale.status, "No feedback");
});

test("road alerts auto-expire after 25 min, match routes passing nearby (not Metro), and clear via rider confirmation", async () => {
  const db = new DatabaseSync(":memory:");
  for (const file of [
    "0001_schema",
    "0002_commute",
    "0003_feedback",
    "0004_alerts",
  ])
    db.exec(readFileSync("worker/migrations/" + file + ".sql", "utf8"));
  const limit = { limit: async () => ({ success: true }) };
  const env = {
    GENERAL: limit,
    AUTH: limit,
    WRITE: limit,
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
    assert.equal(res.status, status, k + " " + JSON.stringify(data));
    return data;
  }
  const belCircle: [number, number] = [13.0285, 77.5542];
  await post(
    "alert",
    { campus: "MSRIT", place: "BEL Circle", p: belCircle, kind: "Accident" },
    401,
  );
  await post("register", {
    email: "r1@example.org",
    password: "test-pass-1234",
  });
  const created = await post("alert", {
    campus: "MSRIT",
    place: "BEL Circle",
    p: belCircle,
    kind: "Accident",
    delay: 15,
    note: "Left lane blocked near signal",
  });
  assert.equal(created.stillCount, 1);
  assert.equal(created.expiresAt - created.createdAt, DELAY_TTL_MS);
  await post(
    "alert",
    { campus: "MSRIT", place: "BEL Circle", p: belCircle, kind: "Accident" },
    429,
  );

  const rider1Cookie = cookie;
  cookie = "";
  const list = await post("alerts", { campus: "MSRIT" });
  assert.equal(list.length, 1);
  assert.equal(list[0].user, undefined);
  assert.equal(list[0].email, undefined);

  const now = Date.now();
  const busRoute = route(
    [
      {
        mode: "Bus",
        line: "500D",
        from: "Yeshwanthpur",
        to: "MSRIT",
        head: "MSRIT",
        start: now,
        end: now + 600000,
        path: [
          [13.024, 77.549],
          [13.033, 77.56],
        ],
        meters: 1800,
      },
    ],
    15,
    now,
    "test",
  );
  const metroRoute = route(
    [
      {
        mode: "Metro",
        line: "Green Line",
        from: "Yeshwanthpur",
        to: "Sandal Soap Factory",
        head: "Silk Institute",
        start: now,
        end: now + 300000,
        path: [
          [13.024, 77.549],
          [13.033, 77.56],
        ],
        meters: 1500,
      },
    ],
    20,
    now,
    "test",
  );
  assert.equal(matchAlertsToRoute(busRoute, list, now).length, 1);
  assert.equal(matchAlertsToRoute(busRoute, list, now)[0].legs[0], "Bus 500D");
  assert.equal(matchAlertsToRoute(metroRoute, list, now).length, 0);
  assert.equal(
    matchAlertsToRoute(busRoute, list, now + DELAY_TTL_MS + 1000).length,
    0,
  );

  await post("register", {
    email: "r2@example.org",
    password: "test-pass-1234",
  });
  const c1 = await post("alertcheck", { id: created.id, vote: "cleared" });
  assert.equal(c1.status, "active");
  assert.equal(c1.clearedCount, 1);

  await post("register", {
    email: "r3@example.org",
    password: "test-pass-1234",
  });
  const c2 = await post("alertcheck", { id: created.id, vote: "cleared" });
  assert.equal(c2.status, "cleared");
  assert.equal((await post("alerts", { campus: "MSRIT" })).length, 0);

  cookie = rider1Cookie;
  await post("alertcheck", { id: created.id, vote: "still" }, 400);

  const freshDelays = [
    { user: 1, at: now - 20 * 60000, kind: "Delayed", delay: 12 },
    { user: 2, at: now - 5 * 60000, kind: "Delayed", delay: 12 },
  ];
  const staleDelays = [1, 2].map((u) => ({
    user: u,
    at: now - (DELAY_TTL_MS + 60000),
    kind: "Delayed",
    delay: 12,
  }));
  assert.equal(evidence(freshDelays, now).delay, 12);
  // Expiry tracks the 2nd-newest distinct rider (user 1 at -20 min -> +5 min left).
  assert.equal(
    evidence(freshDelays, now).delayExpires,
    now - 20 * 60000 + DELAY_TTL_MS,
  );
  assert.equal(evidence(staleDelays, now).delay, undefined);

  // Author cannot extend their own alert via alertcheck.
  db.exec("update alerts set createdAt=createdAt-61000");
  const ownAlert = await post("alert", {
    campus: "MSRIT",
    place: "Mathikere",
    p: [13.033, 77.564],
    kind: "Heavy traffic",
  });
  const selfExtend = await post("alertcheck", {
    id: ownAlert.id,
    vote: "still",
  });
  assert.equal(selfExtend.expiresAt, ownAlert.expiresAt);

  // Independent rider (rider2) voting 'still' DOES extend expiry!
  await post("register", {
    email: "r4@example.org",
    password: "test-pass-1234",
  });
  db.exec(`update alerts set expiresAt=${now + 60000} where id=${ownAlert.id}`);
  const extended = await post("alertcheck", {
    id: ownAlert.id,
    vote: "still",
  });
  assert.ok(extended.expiresAt > now + 20 * 60000);
  // Voting 'still' a second time does NOT further extend expiry.
  db.exec(`update alerts set expiresAt=${now + 60000} where id=${ownAlert.id}`);
  const repeat = await post("alertcheck", {
    id: ownAlert.id,
    vote: "still",
  });
  assert.equal(repeat.expiresAt, now + 60000);
  db.close();
});

test("Bengaluru college directory keeps MSRIT default with unique valid bounds", () => {
  assert.equal(campuses[0].name, "MSRIT");
  assert.ok(campuses.length >= 20);
  assert.equal(new Set(campuses.map((c) => c.name)).size, campuses.length);
  for (const c of campuses) {
    assert.ok(c.name.trim().length > 0);
    assert.ok(c.p[0] >= 12.7 && c.p[0] <= 13.3, c.name + " lat");
    assert.ok(c.p[1] >= 77.3 && c.p[1] <= 77.9, c.name + " lon");
  }
  assert.deepEqual(
    matchCampuses("ramaiah").map((c) => c.name),
    ["MSRIT"],
  );
  assert.deepEqual(
    matchCampuses("smvit").map((c) => c.name),
    ["Sir MVIT"],
  );
  assert.deepEqual(
    matchCampuses("rvce").map((c) => c.name),
    ["RVCE"],
  );
});
