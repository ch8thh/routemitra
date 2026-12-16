export type Point = [number, number];
export type Place = { name: string; p: Point; id?: string };
export const campuses: Place[] = [{ name: "MSRIT", p: [13.03092, 77.56523] }];
export type Leg = {
  mode: string;
  line: string;
  from: string;
  to: string;
  head: string;
  start: number;
  end: number;
  path: Point[];
  boarding?: Point;
  alighting?: Point;
  directions?: string[];
  trip?: string;
  serviceDate?: string;
  tracking?: {
    route: string;
    from: string;
    to: string;
    board: number;
    exit: number;
  };
  color?: string;
  platform?: string;
  realtime?: boolean;
  alerts?: string[];
  meters: number;
  community?: ReturnType<typeof evidence>;
  agency?: string;
  url?: string;
};
export type Route = {
  legs: Leg[];
  fare?: number;
  start: number;
  end: number;
  walk: number;
  changes: number;
  source: string;
  at: number;
  score?: number;
};
export function route(
  legs: Leg[],
  fare: number | undefined,
  requested: number,
  source: string,
): Route {
  if (!legs.length) throw Error("Missing steps");
  return {
    legs,
    fare,
    start: Math.min(requested, legs[0].start),
    end: legs.at(-1)!.end,
    walk: legs.reduce((a, l) => a + (l.mode === "Walk" ? l.meters : 0), 0),
    changes: Math.max(
      0,
      legs.filter(
        (l, i) =>
          l.mode !== "Walk" &&
          (l.mode !== "Auto" || legs[i - 1]?.mode !== "Auto"),
      ).length - 1,
    ),
    source,
    at: Date.now(),
  };
}
export const duration = (r: Route) => r.end - r.start;
export function compare(
  routes: Route[],
  budget: string,
  modes: string[],
  order: string,
) {
  const list = routes.filter(
    (r) =>
      (!budget || (r.fare != null && r.fare <= +budget)) &&
      r.legs.every((l) => modes.includes(l.mode)),
  );
  const by = (fn: (r: Route) => number) => (a: Route, b: Route) =>
    fn(a) - fn(b) ||
    duration(a) - duration(b) ||
    JSON.stringify(a.legs).localeCompare(JSON.stringify(b.legs));
  const first = (fn: (r: Route) => number) =>
    list.filter((r) => Number.isFinite(fn(r))).sort(by(fn))[0];
  const fast = first(duration),
    cheap = first((r) => r.fare ?? Infinity),
    best = first((r) => -(r.score ?? NaN));
  return list
    .sort(
      by((r) =>
        order === "Less walking"
          ? r.walk
          : order === "Fewer transfers"
            ? r.changes
            : duration(r),
      ),
    )
    .map((r) => ({
      r,
      labels: [
        r === fast && "Fastest",
        r === cheap && "Cheapest",
        r === best && "Most Reliable",
      ]
        .filter(Boolean)
        .join(" · "),
    }));
}
export const ist = (ms = Date.now()) =>
  new Date(ms + 19800000).toISOString().slice(0, 16);
export function parse(q: string) {
  const t = q.match(
    /\b(before|by|at|after|leaving|depart(?: at)?)\s*(\d{1,2})(?::(\d\d))?\s*(am|pm)?/i,
  );
  const money = q.match(
    /(under|below|max|within|budget)\s*₹?\s*(\d+(?:\.\d{1,2})?)/i,
  );
  let day =
    q.match(/\d{4}-\d\d-\d\d/)?.[0] ||
    ist(Date.now() + (/tomorrow/i.test(q) ? 86400000 : 0)).slice(0, 10);
  const hour = t ? +t[2] : 0;
  const clock =
    t &&
    hour < 24 &&
    (!t[4] || (hour >= 1 && hour <= 12)) &&
    (t[4] || hour > 12 || t[3])
      ? day +
        "T" +
        String(
          t[4] ? (hour % 12) + (/pm/i.test(t[4]) ? 12 : 0) : hour,
        ).padStart(2, "0") +
        ":" +
        (t[3] || "00")
      : "";
  return {
    from: q.match(/\bfrom (.+?)(?= to | before | by |$)/i)?.[1],
    to: q.match(
      /\bto (.+?)(?= (?:from|before|by|at|after|for|under|within|tomorrow|today|depart|leaving|via|with|\d{4}-)|$|[.?!])/i,
    )?.[1],
    when: t ? (/before|by/i.test(t[1]) ? "Arrive by" : "Depart at") : "Now",
    clock,
    budget: money
      ? (+money[2] - (/under|below/i.test(money[1]) ? 0.01 : 0)).toFixed(2)
      : "",
    order: /less walk/i.test(q)
      ? "Less walking"
      : /fewer transfer/i.test(q)
        ? "Fewer transfers"
        : "Quickest",
  };
}
export function evidence(
  rows: { at: number; user: number }[],
  now = Date.now(),
) {
  const events = rows
    .filter((e) => now - e.at < 7 * 86400000)
    .sort((a, b) => a.at - b.at)
    .filter((e, i, a) => !i || e.at - a[i - 1].at > 120000);
  const gaps = events
    .slice(1)
    .map((e, i) => (e.at - events[i].at) / 60000)
    .filter((g) => g <= 60);
  const count = events.length,
    latest = events.at(-1)?.at;
  if (
    new Set(events.map((e) => e.user)).size < 3 ||
    gaps.length < 6 ||
    !latest ||
    now - latest > 86400000
  )
    return { count, latest };
  const train = gaps.slice(0, -2),
    mean = train.reduce((a, b) => a + b) / train.length;
  const mae = gaps.slice(-2).reduce((s, g) => s + Math.abs(g - mean), 0) / 2;
  return {
    count,
    latest,
    wait: Math.round(mean / 2),
    mae: Math.round(mae),
    score: Math.round(100 / (1 + mae / mean)),
  };
}
