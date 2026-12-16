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
  headway?: number;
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
        order === "Cheapest"
          ? (r.fare ?? Infinity)
          : order === "Most Reliable"
            ? -(r.score ?? -1)
            : order === "Less walking"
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
    +(t[3] || 0) < 60 &&
    (!t[4] || (hour >= 1 && hour <= 12)) &&
    (t[4] || hour > 12 || t[3])
      ? day +
        "T" +
        String(
          t[4] ? (hour % 12) + (/pm/i.test(t[4]) ? 12 : 0) : hour,
        ).padStart(2, "0") +
        ":" +
        (t[3] || "00")
      : !t && /tomorrow|\d{4}-\d\d-/i.test(q)
        ? day + "T" + ist().slice(11)
        : "";
  return {
    modes: /\b(bus only|only bus|by bus)\b/i.test(q)
      ? ["Bus", "Walk"]
      : /\b(metro only|only metro|by metro)\b/i.test(q)
        ? ["Metro", "Walk"]
        : /\bauto\b/i.test(q)
          ? ["Bus", "Metro", "Walk", "Auto"]
          : undefined,
    from: q.match(/\bfrom (.+?)(?= to | before | by |$)/i)?.[1],
    to: /get (?:me )?home\b/i.test(q)
      ? "home"
      : q.match(
          /\bto (.+?)(?= (?:cheaply|from|before|by|at|after|for|under|within|tomorrow|today|depart|leaving|via|with|bus only|metro only|\d{4}-)|$|[.?!])/i,
        )?.[1],
    when: t
      ? /before|by/i.test(t[1])
        ? "Arrive by"
        : "Depart at"
      : clock
        ? "Depart at"
        : "Now",
    clock,
    budget: money
      ? (+money[2] - (/under|below/i.test(money[1]) ? 0.01 : 0)).toFixed(2)
      : "",
    order: /cheap/i.test(q)
      ? "Cheapest"
      : /reliable/i.test(q)
        ? "Most Reliable"
        : /less walk/i.test(q)
          ? "Less walking"
          : /fewer transfer/i.test(q)
            ? "Fewer transfers"
            : "Quickest",
  };
}
type Observation = {
  user: number;
  at: number;
  kind?: string;
  delay?: number;
  nearby?: number;
};
const minute = 60000;
export function evidence(rows: Observation[], now = Date.now(), target = now) {
  const recent = rows
    .filter((e) => e.at <= now && now - e.at < 28 * 86400000)
    .sort((a, b) => b.at - a.at);
  const reports = recent
    .filter((e) => now - e.at < 3600000)
    .slice(0, 8)
    .map(({ at, kind, delay, nearby }) => ({
      at,
      kind: kind ?? "Arrived",
      delay,
      nearby,
    }));
  const delays = [
    ...new Map(
      recent
        .filter(
          (e) => now - e.at < 30 * minute && e.kind === "Delayed" && e.delay,
        )
        .reverse()
        .map((e) => [e.user, e.delay!]),
    ).values(),
  ].sort((a, b) => a - b);
  const delay =
    delays.length >= 2
      ? Math.round(
          (delays[Math.floor(delays.length / 2)] +
            delays[Math.floor((delays.length - 1) / 2)]) /
            2,
        )
      : undefined;
  const events: Observation[] = [];
  for (const e of recent
    .filter((e) => !e.kind || e.kind === "Arrived")
    .reverse())
    if (!events.length || e.at - events.at(-1)!.at > 2 * minute) events.push(e);
  const gaps = events
    .slice(1)
    .map((e, i) => ({ ...e, gap: (e.at - events[i].at) / minute }))
    .filter((e) => e.gap <= 60);
  const latest = events.at(-1)?.at;
  const common = {
    reports,
    delay,
    delayRiders: delays.length,
    latest,
    count: events.length,
    updated: recent[0]?.at,
  };
  const date = (at: number) => new Date(at + 19800000);
  const similar = gaps.filter((e) => {
    const d = Math.abs(date(e.at).getUTCHours() - date(target).getUTCHours());
    return d <= 2 || d >= 22;
  });
  const sameDay = similar.filter(
    (e) => date(e.at).getUTCDay() === date(target).getUTCDay(),
  );
  const sample = [sameDay, similar, gaps].find(
    (group) =>
      group.length >= 6 &&
      new Set(group.map((e) => e.user)).size >= 3 &&
      now - group.at(-1)!.at < 86400000,
  );
  if (!sample || !latest)
    return {
      ...common,
      confidence: "Insufficient evidence",
      wait: undefined,
      score: undefined,
      mae: undefined,
      support: 0,
    };
  const train = sample.slice(0, -2);
  const mean = train.reduce((sum, e) => sum + e.gap, 0) / train.length;
  const mae =
    sample.slice(-2).reduce((sum, e) => sum + Math.abs(e.gap - mean), 0) / 2;
  const score = Math.round(100 / (1 + mae / mean));
  return {
    ...common,
    latest: sample.at(-1)!.at,
    support: sample.length,
    confidence:
      sample.length >= 12 && score >= 80 && now - sample.at(-1)!.at < 3600000
        ? "Higher confidence"
        : "Limited confidence",
    wait: Math.round(mean / 2),
    mae: Math.round(mae * 10) / 10,
    score,
  };
}
export function reliability(r: Route) {
  const rides = r.legs.filter((l) => l.mode !== "Walk");
  if (!rides.length || rides.some((l) => l.community?.score == null)) return;
  return Math.min(
    ...rides.map((l, i) => {
      const delay = l.community!.delay;
      const next = rides[i + 1];
      const slack = next
        ? (next.start -
            l.end -
            r.legs
              .slice(r.legs.indexOf(l) + 1, r.legs.indexOf(next))
              .reduce((s, w) => s + w.end - w.start, 0)) /
          minute
        : Infinity;
      return delay &&
        Math.abs(l.start - Date.now()) < 30 * minute &&
        delay > slack
        ? Math.min(49, l.community!.score!)
        : l.community!.score!;
    }),
  );
}
export function distance(a: Point, b: Point) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b[0] - a[0]) * rad) / 2) ** 2 +
    Math.cos(a[0] * rad) *
      Math.cos(b[0] * rad) *
      Math.sin(((b[1] - a[1]) * rad) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
}
export function nextClass(classes: string[], now = Date.now()) {
  for (let i = 0; i <= 7; i++) {
    const day = ist(now + i * 86400000).slice(0, 10);
    const clock = classes[new Date(day).getUTCDay()];
    const at = Date.parse(day + "T" + clock + ":00+05:30");
    if (clock && at > now) return at;
  }
}
export function spending(
  rows: { day: string; paise: number }[],
  today = ist().slice(0, 10),
) {
  const day = 86400000,
    monday = Date.parse(today) - ((new Date(today).getUTCDay() + 6) % 7) * day;
  const daily = Array<number>(7).fill(0),
    months: Record<string, number> = {};
  let previous: number | undefined;
  for (const row of rows) {
    const m = row.day.slice(0, 7);
    months[m] = (months[m] || 0) + row.paise;
    const i = (Date.parse(row.day) - monday) / day;
    if (i >= 0 && i < 7) daily[i] += row.paise;
    if (i >= -7 && i < 0) previous = (previous ?? 0) + row.paise;
  }
  return { daily, previous, months, total: daily.reduce((a, b) => a + b, 0) };
}

export function savings(
  totalPaise: number,
  count: number,
  pricePaise: number,
  days: number,
  rides: number,
  metro: boolean,
) {
  if (
    !Number.isInteger(days) ||
    days < 1 ||
    days > 31 ||
    !Number.isInteger(rides) ||
    rides < 1 ||
    rides > 50 ||
    !Number.isSafeInteger(pricePaise) ||
    pricePaise <= 0 ||
    pricePaise > 10000000 ||
    !count
  )
    return;
  const projected = Math.round((totalPaise * days * rides) / count);
  const alternative = pricePaise * (metro ? days * rides : 1);
  return { projected, alternative, saved: projected - alternative };
}
export function eveningTrip(at: number, threshold: string) {
  const clock = ist(at).slice(11);
  return clock >= threshold || clock < "05:00";
}
export function nearbyAlert(
  legs: Leg[],
  index: number,
  distance: number,
  accuracy: number,
) {
  if (
    !Number.isFinite(distance + accuracy) ||
    accuracy > 80 ||
    distance + accuracy > 350
  )
    return;
  if (index === legs.length - 1) return "Approaching destination";
  if (legs[index].mode === "Walk") return "Prepare to transfer";
  return legs.slice(index + 1).some((l) => l.mode !== "Walk")
    ? "Get off for your transfer"
    : "Prepare to get off";
}
