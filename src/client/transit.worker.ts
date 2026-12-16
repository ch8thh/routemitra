import {
  campuses,
  route,
  type Point,
  type Place,
  type Leg,
  type Route,
} from "../shared/core.ts";
type Stop = Place & {
  stopId: string;
  kind: string;
  code: string;
  zone: string;
  platform?: string;
};
type Run = [number, number, string, number[], number];
type Pattern = {
  routeId: string;
  sequence: number[];
  path: number[];
  runs: Run[];
  line: string;
  head: string;
  kind: string;
  shape: number;
  fare: number;
  color?: string;
};
type Network = {
  patterns: Pattern[];
  calendars: [string, string, string][];
  transfers: Record<string, number>;
};
type Ride = {
  p: Pattern;
  run: Run;
  day: string;
  base: number;
  i: number;
  j: number;
};
type Label = { t: number; rides: Ride[] };
type Request = {
  a: Place;
  c: Place;
  time?: number;
  when: string;
  modes: string[];
  q: string;
};
const files = new Map<string, Promise<any>>();
function load(name: string) {
  if (!files.has(name)) {
    const task = fetch("/transit/" + name + ".bin")
      .then((r) => {
        if (!r.ok || !r.body)
          throw Error("Schedules unavailable. Reconnect and retry.");
        return new Response(
          r.body.pipeThrough(new DecompressionStream("gzip")),
        ).json();
      })
      .catch((e) => {
        files.delete(name);
        throw e;
      });
    if (files.size > 42)
      for (const k of files.keys())
        if (k !== "network" && k !== "stops") {
          files.delete(k);
          break;
        }
    files.set(name, task);
  }
  return files.get(name)!;
}
const dist = (a: Point, b: Point) =>
  Math.hypot((a[0] - b[0]) * 111200, (a[1] - b[1]) * 108400);
const meters = (a: Point, b: Point) => Math.ceil(dist(a, b) * 1.3);
const walk = (a: Point, b: Point) => Math.ceil(meters(a, b) / 1.2);
let stops: Stop[];
const stop = (i: number) => stops[i];
const point = (i: number) => stop(i).p;
function nearby(a: Point, max: number) {
  const hits: number[] = [];
  for (let i = 0; i < stops.length; i++)
    if (Math.abs(a[0] - point(i)[0]) < 0.02 && dist(a, point(i)) <= max)
      hits.push(i);
  return hits;
}
function search(input: string) {
  const q =
    input
      .toLowerCase()
      .replace(/\b(metro|station|bus stop)\b/g, "")
      .trim() || input.toLowerCase();
  const score = (s: Stop) =>
    (s.name.toLowerCase() === q ? 0 : 100) +
    (s.kind === "Metro" ? 0 : 25) +
    s.name.length;
  return [
    ...campuses.filter(
      (c) => c.name.toLowerCase().includes(q) || /ramaiah/.test(q),
    ),
    ...stops
      .filter((s) => s.name.toLowerCase().includes(q) || s.code === q)
      .sort((a, b) => score(a) - score(b))
      .slice(0, 12)
      .map((s) => ({
        p: s.p,
        name: s.name + (s.kind === "Metro" ? " Metro" : " · BMTC " + s.code),
      })),
  ];
}
const start = (r: Ride) => r.base + r.run[3][2 * r.i + 1];
const end = (r: Ride) => r.base + r.run[3][2 * r.j];
const board = (r: Ride) => r.p.path[r.i];
const exit = (r: Ride) => r.p.path[r.j];
const neighbors = new Map<number, number[]>();
function serviceDays(at: number, net: Network) {
  const day0 = Math.floor((at + 19800) / 86400) * 86400 - 19800;
  const days = [-1, 0, 1].map((d) => {
    const base = day0 + d * 86400,
      date = new Date((base + 19800) * 1000),
      day = date.toISOString().slice(0, 10).replaceAll("-", "");
    return {
      base,
      day,
      active: net.calendars.map(
        ([a, b, mask]) =>
          day >= a && day <= b && mask[date.getUTCDay()] === "1",
      ),
    };
  });

  return days;
}
// Resolve manually entered or saved names only when one route and stop match.
async function serviceAt([line, head, from]: string[]) {
  const net: Network = await load("network");
  const at = Math.floor(Date.now() / 1000);
  const days = serviceDays(at, net);
  const ids = new Set<string>();
  let best: Ride | undefined,
    match: { route: string; from: string } | undefined;
  const equals = (a: string, b: string) =>
    a.trim().toLowerCase() === b.trim().toLowerCase();
  for (const p of net.patterns) {
    if (p.kind !== "Bus" || !equals(p.line, line) || !equals(p.head, head))
      continue;
    for (let i = 0; i < p.path.length - 1; i++) {
      const a = stop(p.path[i]);
      if (!equals(a.name, from)) continue;
      match = { route: p.routeId, from: a.stopId };
      ids.add(JSON.stringify(match));
      for (const run of p.runs)
        for (const day of days) {
          if (!day.active[run[1]]) continue;
          const ride = {
            run,
            p,
            day: day.day,
            base: day.base + run[0],
            i,
            j: i + 1,
          };
          if (start(ride) >= at && (!best || start(ride) < start(best)))
            best = ride;
        }
    }
  }
  if (ids.size !== 1) return;
  if (!best) return { ref: match };
  const a = stop(board(best)),
    c = stop(exit(best));
  const r = await details({ a, c, when: "Now", modes: ["Bus"], q: "" }, [best]);
  return { ref: match, leg: r.legs[0] };
}
async function plan(req: Request) {
  const net: Network = await load("network");
  const reverse = req.when === "Arrive by",
    sign = reverse ? -1 : 1;
  const at = Math.floor((req.time ?? Date.now()) / 1000);
  const origin = reverse ? req.c : req.a,
    dest = reverse ? req.a : req.c;
  const days = serviceDays(at, net);
  if (!days.some((day) => day.active.some(Boolean)))
    throw Error(
      "No active schedule for this date. Choose a date within the published service calendar.",
    );
  const found: Label[] = [];
  const foot = req.modes.includes("Walk");
  const radius = foot ? 1250 : 1;
  let prev = new Map<number, Label>();
  for (const i of nearby(origin.p, radius))
    prev.set(i, { t: at + sign * walk(origin.p, point(i)), rides: [] });
  const better = (a: number, b?: Label) => !b || sign * (a - b.t) < 0;
  for (let round = 0; round < 4 && prev.size; round++) {
    const reached = new Map<number, Label>();
    for (const p of net.patterns) {
      if (!req.modes.includes(p.kind) || !p.path.some((i) => prev.has(i)))
        continue;
      const n = p.path.length;
      for (const run of p.runs)
        for (const d of days) {
          const base = d.base + run[0];
          if (
            !d.active[run[1]] ||
            base + run[3].at(-1)! < at - (reverse ? 21600 : 0) ||
            base > at + (reverse ? 0 : 21600)
          )
            continue;
          let boarded: Label | undefined,
            idx = 0;
          for (let k = 0; k < n; k++) {
            const j = reverse ? n - 1 - k : k,
              s = p.path[j];
            if (boarded) {
              const t = base + run[3][2 * j + (reverse ? 1 : 0)];
              if (sign * (t - at) > 21600) break;
              if (better(t, reached.get(s))) {
                const ride = {
                  run,
                  p,
                  base,
                  day: d.day,
                  i: reverse ? j : idx,
                  j: reverse ? idx : j,
                };
                reached.set(s, {
                  t,
                  rides: reverse
                    ? [ride, ...boarded.rides]
                    : [...boarded.rides, ride],
                });
              }
            } else {
              const l = prev.get(s);
              if (
                l &&
                sign * (base + run[3][2 * j + (reverse ? 0 : 1)] - l.t) >= 0
              ) {
                boarded = l;
                idx = j;
              }
            }
          }
        }
    }
    prev = new Map();
    for (const [s, l] of reached) {
      if (dist(point(s), dest.p) <= radius)
        found.push({ ...l, t: l.t + sign * walk(point(s), dest.p) });
      if (round === 3) continue;
      if (!neighbors.has(s)) neighbors.set(s, nearby(point(s), 350));
      for (const to of neighbors.get(s)!) {
        if (!foot && s !== to) continue;
        const key = (reverse ? [to, s] : [s, to]).join(",");
        const t =
          l.t +
          sign *
            Math.max(net.transfers[key] ?? 90, walk(point(s), point(to)) + 60);
        if (better(t, prev.get(to))) prev.set(to, { ...l, t });
      }
    }
  }
  const selected: Label[] = [],
    seen = new Set<string>();
  for (const l of found.sort((a, b) => sign * (a.t - b.t))) {
    const key = l.rides.map((r) => r.p.line).join("|");
    if (
      seen.has(key) ||
      selected.filter((x) => x.rides.length === l.rides.length).length >= 2
    )
      continue;
    seen.add(key);
    selected.push(l);
  }
  const results = await Promise.all(
    selected.map((x) => details(req, x.rides, reverse ? undefined : at)),
  );
  if (foot && meters(req.a.p, req.c.p) <= 2000) {
    const t = reverse ? at - walk(req.a.p, req.c.p) : at;
    results.push(
      route(
        [walking(req.a, req.c, t)],
        0,
        t * 1000,
        "Estimated walk · straight-line guide",
      ),
    );
  }
  return results;
}
function walking(a: Place, b: Place, t: number): Leg {
  const m = meters(a.p, b.p);
  return {
    mode: "Walk",
    from: a.name,
    to: b.name,
    line: m + " m",
    head: "",
    meters: m,
    path: [a.p, b.p],
    start: t * 1000,
    end: (t + walk(a.p, b.p)) * 1000,
    directions: [
      "Distance estimate only. Check crossings and pedestrian access.",
    ],
  };
}
function geometry(points: Point[], r: Ride) {
  const a = point(board(r)),
    b = point(exit(r));
  const nearest = (p: Point, min: number) =>
    points.reduce(
      (j, x, i) => (i >= min && dist(x, p) < dist(points[j], p) ? i : j),
      min,
    );
  if (points?.length) {
    const i = nearest(a, 0),
      j = nearest(b, i);
    if (j > i && dist(points[i], a) < 200 && dist(points[j], b) < 200)
      return [a, ...points.slice(i, j + 1), b];
  }
  return r.p.path.slice(r.i, r.j + 1).map(point);
}
async function details(
  req: Request,
  rides: Ride[],
  at?: number,
): Promise<Route> {
  const legs: Leg[] = [];
  let fare: number | undefined = 0,
    from = req.a,
    t = at ?? start(rides[0]) - walk(req.a.p, point(board(rides[0])));
  const parts = await Promise.all(
    rides.map(async ({ p }) => {
      const count = p.kind === "Metro" ? 1 : 128;
      return Promise.all([
        load(p.kind + "G" + (p.shape % count)).catch(() => ({})),
        load(p.kind + "F" + (p.fare % count)).catch(() => ({})),
      ]);
    }),
  );
  for (const [k, r] of rides.entries()) {
    const { p, run } = r,
      a = stop(board(r)),
      b = stop(exit(r)),
      [g, f] = parts[k];
    if (walk(from.p, a.p)) legs.push(walking(from, a, t));
    const path = geometry(g[p.shape], r);
    const metro = p.kind === "Metro";
    const next = p.runs
      .filter((x) => x[1] === run[1])
      .map((x) => x[0] + x[3][2 * r.i + 1] - run[0] - run[3][2 * r.i + 1])
      .filter((n) => n > 0);
    legs.push({
      headway: next.length ? Math.round(Math.min(...next) / 60) : undefined,
      mode: p.kind,
      agency: metro ? "BMRCL" : "BMTC",
      line: p.line,
      head: p.head,
      from: a.name,
      to: b.name,
      platform: a.platform,
      boarding: a.p,
      alighting: b.p,
      path,
      meters: Math.round(
        path.slice(1).reduce((m, x, i) => m + dist(x, path[i]), 0),
      ),
      start: start(r) * 1000,
      end: end(r) * 1000,
      trip: (metro ? "BMRCL:" : "BMTC:") + run[2],
      serviceDate: r.day,
      tracking: metro
        ? undefined
        : {
            route: p.routeId,
            from: a.stopId,
            to: b.stopId,
            board: p.sequence?.[r.i],
            exit: p.sequence?.[r.j],
          },
      color: p.color ? "#" + p.color : undefined,
      alerts: run[4] ? ["Frequency-based time estimate"] : undefined,
    });
    from = b;
    t = end(r);
    if (
      metro &&
      rides[k + 1]?.p.kind === "Metro" &&
      stop(board(rides[k + 1])).zone === b.zone
    )
      continue;
    let first = k;
    while (
      metro &&
      first > 0 &&
      rides[first - 1].p.kind === "Metro" &&
      stop(exit(rides[first - 1])).zone === stop(board(rides[first])).zone
    )
      first--;
    const price =
      f[p.fare]?.[
        metro
          ? stop(board(rides[first])).zone + "," + b.zone
          : board(r) * 100000 + exit(r)
      ];
    fare =
      typeof price === "number" && fare !== undefined
        ? fare + price
        : undefined;
  }
  if (walk(from.p, req.c.p)) legs.push(walking(from, req.c, t));
  return route(
    legs,
    fare,
    at === undefined ? legs[0].start : at * 1000,
    "Reclaim GTFS · scheduled · walking estimated",
  );
}
self.onmessage = async ({ data: { id, k, b } }) => {
  try {
    stops ??= await load("stops");
    const value =
      k === "search"
        ? search(b.q)
        : k === "service"
          ? await serviceAt(b.service)
          : await plan(b);
    self.postMessage({ id, value });
  } catch (e) {
    self.postMessage({
      id,
      error: e instanceof Error ? e.message : "Transit data unavailable",
    });
  }
};
