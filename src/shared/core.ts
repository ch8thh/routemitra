export type Point = [number, number];
export type Place = { name: string; p: Point; id?: string };
export const campuses: Place[] = [
  { name: "MSRIT", p: [13.03092, 77.56523] },
  { name: "RVCE", p: [12.9239, 77.4997] },
  { name: "BMSCE", p: [12.9415, 77.5659] },
  { name: "PES University (RR Campus)", p: [12.9338, 77.5345] },
  { name: "PES University (EC Campus)", p: [12.8616, 77.6654] },
  { name: "DSCE", p: [12.9085, 77.5663] },
  { name: "IISc", p: [13.0211, 77.567] },
  { name: "IIIT Bangalore", p: [12.8447, 77.6631] },
  { name: "BMSIT", p: [13.1339, 77.568] },
  { name: "CMRIT", p: [12.9666, 77.7118] },
  { name: "NHCE", p: [12.9333, 77.6917] },
  { name: "NMIT", p: [13.1294, 77.5879] },
  { name: "Sir MVIT", p: [13.1497, 77.6073] },
  { name: "RNSIT", p: [12.9007, 77.5174] },
  { name: "BNMIT", p: [12.9219, 77.5676] },
  { name: "BIT", p: [12.9552, 77.5743] },
  { name: "MVJCE", p: [12.9837, 77.7523] },
  { name: "SJBIT", p: [12.8963, 77.497] },
  { name: "UVCE", p: [12.9753, 77.5867] },
  { name: "Christ University (Central)", p: [12.9342, 77.605] },
  { name: "St. Joseph's University", p: [12.9629, 77.5964] },
  { name: "Mount Carmel College", p: [12.9932, 77.5882] },
  { name: "IIM Bangalore", p: [12.8953, 77.6014] },
];
const campusAliases: Record<string, string[]> = {
  MSRIT: ["ramaiah", "msrit", "m s ramaiah", "rit"],
  RVCE: ["rvce", "rv college", "r v college"],
  BMSCE: ["bmsce", "bms college"],
  "PES University (RR Campus)": ["pes", "pesu", "pesit", "pes rr"],
  "PES University (EC Campus)": ["pes", "pesu", "pes ec", "pes electronic"],
  DSCE: ["dsce", "dayananda sagar", "dayanand sagar"],
  IISc: ["iisc", "indian institute of science", "tata institute"],
  "IIIT Bangalore": ["iiitb", "iiit-b", "iiit bangalore"],
  BMSIT: ["bmsit", "bms yelahanka"],
  CMRIT: ["cmrit", "cmr"],
  NHCE: ["nhce", "new horizon"],
  NMIT: ["nmit", "nitte"],
  "Sir MVIT": ["smvit", "mvit", "sir mvit", "visvesvaraya"],
  RNSIT: ["rnsit", "rns"],
  BNMIT: ["bnmit", "bnm"],
  BIT: ["bit", "bangalore institute of technology"],
  MVJCE: ["mvjce", "mvj"],
  SJBIT: ["sjbit", "sjb"],
  UVCE: ["uvce"],
  "Christ University (Central)": ["christ", "christ university"],
  "St. Joseph's University": ["sju", "st joseph", "joseph"],
  "Mount Carmel College": ["mcc", "mount carmel"],
  "IIM Bangalore": ["iimb", "iim", "iim bangalore"],
};
export function matchCampuses(query: string): Place[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  return campuses.filter((c) => {
    const name = c.name.toLowerCase();
    if (name.includes(q)) return true;
    return (campusAliases[c.name] ?? []).some(
      (alias) => alias.includes(q) || (q.length >= 3 && q.includes(alias)),
    );
  });
}
export type AutoEstimate = { fare: number; night: boolean };
export function autoFare(
  meters: number,
  at = Date.now(),
): AutoEstimate | undefined {
  if (!Number.isFinite(meters) || meters <= 0) return;
  const km = meters / 1000;
  const base = km <= 2 ? 36 : 36 + (km - 2) * 18;
  const hour = Number(ist(at).slice(11, 13));
  const night = hour >= 22 || hour < 5;
  return { fare: Math.round(base * (night ? 1.5 : 1)), night };
}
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
  estimatedFare?: AutoEstimate;
};
export const FEEDBACK_VERDICTS = ["Recommend", "Mixed", "Avoid"] as const;
export type FeedbackVerdict = (typeof FEEDBACK_VERDICTS)[number];
export const FEEDBACK_TAGS = [
  "On time",
  "Delayed",
  "Crowded",
  "Comfortable",
  "Easy transfer",
  "Hard transfer",
  "Good value",
  "Walk feels unsafe",
] as const;
export type FeedbackTag = (typeof FEEDBACK_TAGS)[number];
export type FeedbackLeg = {
  mode: string;
  line: string;
  from: string;
  to: string;
  head?: string;
  routeId?: string;
  stopId?: string;
  exitId?: string;
};
export type FeedbackRow = {
  user: number;
  rating: number;
  verdict: FeedbackVerdict;
  tags?: string[];
  at: number;
};
export type FeedbackStatus =
  | "No feedback"
  | "Early feedback"
  | "Mixed reports"
  | "Preferred by students"
  | "Steady feedback"
  | "Caution advised";
export type FeedbackSummary = {
  routeKey: string;
  reports: number;
  riders: number;
  effectiveRiders: number;
  rawRating: number;
  adjustedRating: number;
  recommend: number;
  mixed: number;
  avoid: number;
  conflicting: boolean;
  consensus: number;
  minutesDelta: number;
  status: FeedbackStatus;
  tags: { tag: string; count: number }[];
  latest?: number;
};
export type Route = {
  legs: Leg[];
  fare?: number;
  estimatedFare?: AutoEstimate;
  start: number;
  end: number;
  walk: number;
  changes: number;
  source: string;
  at: number;
  score?: number;
  feedback?: FeedbackSummary;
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
export function legToFeedback(l: Leg): FeedbackLeg {
  return {
    mode: ["Bus", "Metro", "Walk", "Auto"].includes(l.mode) ? l.mode : "Other",
    line: (l.line || l.mode).trim().slice(0, 80),
    from: (l.from || "Origin").trim().slice(0, 160),
    to: (l.to || "Destination").trim().slice(0, 160),
    ...(l.head ? { head: l.head.trim().slice(0, 160) } : {}),
    ...(l.tracking?.route ? { routeId: l.tracking.route.slice(0, 160) } : {}),
    ...(l.tracking?.from ? { stopId: l.tracking.from.slice(0, 160) } : {}),
    ...(l.tracking?.to ? { exitId: l.tracking.to.slice(0, 160) } : {}),
  };
}
const normPart = (s: string) => s.trim().toLowerCase().replace(/\s+/g, " ");
export function feedbackRouteLegs(legs: FeedbackLeg[]) {
  const rides = legs.filter((l) => l.mode !== "Walk");
  return rides.length ? rides : legs;
}
export function routeKeyOf(legs: Pick<FeedbackLeg, "mode" | "line" | "from" | "to">[]) {
  const active = feedbackRouteLegs(legs as FeedbackLeg[]);
  return active
    .map((l) =>
      [normPart(l.mode), normPart(l.line), normPart(l.from), normPart(l.to)].join(
        "|",
      ),
    )
    .join(">")
    .slice(0, 500);
}
export function routeLabelOf(legs: Pick<FeedbackLeg, "mode" | "line" | "from" | "to">[]) {
  const active = feedbackRouteLegs(legs as FeedbackLeg[]);
  if (!active.length) return "Route";
  const chain = active
    .map((l) => (l.mode === "Walk" ? "Walk" : l.mode === "Auto" ? "Auto" : l.line))
    .join(" → ");
  const start = active[0].from;
  const end = active.at(-1)!.to;
  return `${chain} · ${start} → ${end}`.slice(0, 240);
}
const verdictValue: Record<FeedbackVerdict, number> = {
  Recommend: 5,
  Mixed: 3,
  Avoid: 1,
};
export function summarizeFeedback(
  routeKey: string,
  rows: FeedbackRow[],
  now = Date.now(),
): FeedbackSummary {
  const windowMs = 180 * 86400000;
  const active = rows
    .filter((r) => r.at <= now && now - r.at <= windowMs)
    .sort((a, b) => b.at - a.at);
  if (!active.length)
    return {
      routeKey,
      reports: 0,
      riders: 0,
      effectiveRiders: 0,
      rawRating: 0,
      adjustedRating: 3,
      recommend: 0,
      mixed: 0,
      avoid: 0,
      conflicting: false,
      consensus: 1,
      minutesDelta: 0,
      status: "No feedback",
      tags: [],
    };
  // Cap each signed-in account to one effective vote (their latest report) so one rider cannot dominate.
  const latestByUser = new Map<number, FeedbackRow>();
  for (const row of active)
    if (!latestByUser.has(row.user)) latestByUser.set(row.user, row);
  const representatives = [...latestByUser.values()];
  const tagCounts = new Map<string, number>();
  let wSum = 0,
    rawSum = 0,
    qSum = 0,
    recommend = 0,
    mixed = 0,
    avoid = 0;
  const items = representatives.map((row) => {
    const ageDays = Math.max(0, (now - row.at) / 86400000);
    const weight = Math.max(0.25, Math.pow(0.5, ageDays / 60));
    const q = 0.7 * row.rating + 0.3 * (verdictValue[row.verdict] ?? 3);
    wSum += weight;
    rawSum += weight * row.rating;
    qSum += weight * q;
    if (row.verdict === "Recommend") recommend++;
    else if (row.verdict === "Avoid") avoid++;
    else mixed++;
    for (const tag of row.tags ?? [])
      tagCounts.set(tag, (tagCounts.get(tag) ?? 0) + 1);
    return { weight, q };
  });
  const riders = representatives.length;
  const rawRating = Math.round((rawSum / wSum) * 10) / 10;
  const qMean = qSum / wSum;
  // Bayesian shrinkage toward neutral (3.0) with 4 pseudo-riders dampens sparse samples.
  const priorWeight = 4;
  const adjustedRaw = (priorWeight * 3 + qSum) / (priorWeight + wSum);
  const adjustedRating = Math.round(adjustedRaw * 100) / 100;
  const variance =
    riders >= 2
      ? items.reduce((s, x) => s + x.weight * (x.q - qMean) ** 2, 0) / wSum
      : 0;
  const sd = Math.sqrt(variance);
  const consensus =
    riders >= 2
      ? Math.round(Math.max(0.25, Math.min(1, 1 - sd / 2)) * 100) / 100
      : 1;
  const polarized = recommend + avoid;
  const conflicting =
    riders >= 2 &&
    (sd >= 1.15 ||
      (recommend > 0 &&
        avoid > 0 &&
        Math.min(recommend, avoid) / polarized >= 0.3));
  // Effective minutes delta added to timetable duration (negative = preferred, positive = penalized).
  const cap = riders < 2 ? 1.5 : riders < 3 ? 4 : 12;
  const rawDelta = (3 - adjustedRaw) * 10 * consensus;
  const minutesDelta = Math.max(
    -cap,
    Math.min(cap, Math.round(rawDelta * 10) / 10),
  );
  const status: FeedbackStatus =
    riders < 3
      ? "Early feedback"
      : conflicting
        ? "Mixed reports"
        : wSum >= 2.25 && adjustedRaw >= 3.55
          ? "Preferred by students"
          : wSum >= 2.25 && adjustedRaw <= 2.45
            ? "Caution advised"
            : "Steady feedback";
  const tags = [...tagCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 4)
    .map(([tag, count]) => ({ tag, count }));
  return {
    routeKey,
    reports: active.length,
    riders,
    effectiveRiders: Math.round(wSum * 100) / 100,
    rawRating,
    adjustedRating,
    recommend,
    mixed,
    avoid,
    conflicting,
    consensus,
    minutesDelta,
    status,
    tags,
    latest: active[0].at,
  };
}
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
    best = first((r) => -(r.score ?? NaN)),
    picked = list
      .filter((r) => r.feedback?.status === "Preferred by students")
      .sort(by((r) => -(r.feedback?.adjustedRating ?? 0)))[0];
  return list
    .sort(
      by((r) =>
        order === "Recommended"
          ? duration(r) + (r.feedback?.minutesDelta ?? 0) * minute
          : order === "Cheapest"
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
        r === picked && "Community pick",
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
export const DELAY_TTL_MS = 25 * 60000;
export const ALERT_MAX_TTL_MS = 2 * 3600000;
export const ALERT_KINDS = [
  "Accident",
  "Heavy traffic",
  "Roadblock",
  "Waterlogging",
  "Other",
] as const;
export type AlertKind = (typeof ALERT_KINDS)[number];
export type RoadAlert = {
  id: number;
  campus: string;
  place: string;
  lat: number;
  lon: number;
  kind: AlertKind;
  delay?: number;
  note?: string;
  author?: { name: string; year: number };
  createdAt: number;
  lastConfirmedAt: number;
  expiresAt: number;
  stillCount: number;
  clearedCount: number;
  myVote?: "still" | "cleared";
};
export type MatchedAlert = {
  alert: RoadAlert;
  legs: string[];
};
const minute = 60000;
export function pointToSegmentMeters(p: Point, a: Point, b: Point) {
  const cosLat = Math.cos((p[0] * Math.PI) / 180);
  const kx = 111320 * cosLat;
  const ky = 110540;
  const ax = (a[1] - p[1]) * kx,
    ay = (a[0] - p[0]) * ky;
  const bx = (b[1] - p[1]) * kx,
    by = (b[0] - p[0]) * ky;
  const dx = bx - ax,
    dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 <= 1e-6) return Math.hypot(ax, ay);
  const t = Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
  return Math.hypot(ax + t * dx, ay + t * dy);
}
export function alertMatchesLeg(
  alert: Pick<RoadAlert, "place" | "lat" | "lon">,
  leg: Leg,
  maxMeters = 500,
) {
  // Road incidents affect surface legs (Bus, Auto, Walk), not grade-separated Metro.
  if (leg.mode === "Metro") return false;
  const target: Point = [alert.lat, alert.lon];
  if (leg.boarding && distance(target, leg.boarding) <= maxMeters) return true;
  if (leg.alighting && distance(target, leg.alighting) <= maxMeters) return true;
  if (leg.path.length) {
    for (let i = 0; i < leg.path.length; i++) {
      if (distance(target, leg.path[i]) <= maxMeters) return true;
      if (
        i > 0 &&
        pointToSegmentMeters(target, leg.path[i - 1], leg.path[i]) <= maxMeters
      )
        return true;
    }
    return false;
  }
  const needle = alert.place.trim().toLowerCase();
  if (needle.length < 3 || leg.boarding || leg.alighting) return false;
  return [leg.from, leg.to, leg.head].some((s) =>
    s?.toLowerCase().includes(needle),
  );
}
export function matchAlertsToRoute(
  r: Route,
  alerts: RoadAlert[],
  now = Date.now(),
): MatchedAlert[] {
  const result: MatchedAlert[] = [];
  for (const alert of alerts) {
    if (alert.expiresAt <= now) continue;
    const hitLegs = [
      ...new Set(
        r.legs
          .filter((l) => alertMatchesLeg(alert, l))
          .map((l) =>
            l.mode === "Bus"
              ? `Bus ${l.line}`
              : l.mode === "Auto"
                ? "Auto"
                : l.mode === "Walk"
                  ? "Walk"
                  : "Other",
          ),
      ),
    ];
    if (hitLegs.length) result.push({ alert, legs: hitLegs });
  }
  return result;
}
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
  const recentDelays = recent.filter(
    (e) => now - e.at < DELAY_TTL_MS && e.kind === "Delayed" && e.delay,
  );
  const byRider = new Map<number, { delay: number; at: number }>();
  for (const e of recentDelays.slice().reverse())
    byRider.set(e.user, { delay: e.delay!, at: e.at });
  const ridersDelay = [...byRider.values()];
  const delays = ridersDelay.map((x) => x.delay).sort((a, b) => a - b);
  const delay =
    delays.length >= 2
      ? Math.round(
          (delays[Math.floor(delays.length / 2)] +
            delays[Math.floor((delays.length - 1) / 2)]) /
            2,
        )
      : undefined;
  // Corroborated delay expires once fewer than 2 distinct riders remain in the 25-min window.
  const newestTimes = ridersDelay.map((x) => x.at).sort((a, b) => b - a);
  const delayExpires =
    delay != null && newestTimes.length >= 2
      ? newestTimes[1] + DELAY_TTL_MS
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
    delayExpires,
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
