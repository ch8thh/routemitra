import { ist, type Leg, type Point } from "./core.ts";
type Trip = {
  tripId: string;
  startDate: string;
  routeId?: string;
  scheduleRelationship?: string;
};
type StopTime = {
  stopId?: string;
  stopSequence?: number;
  arrival?: { time?: string | number; delay?: number };
  scheduleRelationship?: string;
};
type Update = { trip: Trip; timestamp: string; stopTimeUpdate?: StopTime[] };
type Vehicle = {
  trip?: Trip;
  timestamp: string;
  position?: { latitude: number; longitude: number };
};
export type Feed = {
  header: { timestamp: string };
  entity: { tripUpdate?: Update; vehicle?: Vehicle }[];
};
export type Arrival = {
  at?: number;
  board?: number;
  exit?: number;
  gps?: Point;
  fix?: number;
  warning?: string;
  extra?: boolean;
};
export type Board = Record<string, Arrival>;
export const keyOf = (l: Leg) =>
  [l.trip, l.serviceDate, l.tracking?.board, l.tracking?.exit].join("|");
export const fresh = (at: number, now: number) =>
  Number.isFinite(at) && at <= now && now - at < 300000;
export const relevant = (l: Leg, now: number) =>
  !!l.tracking &&
  l.mode === "Bus" &&
  l.start <= now + 5400000 &&
  l.end >= now - 900000;
const valid = (feed: Feed | undefined, now: number) =>
  feed &&
  fresh(Number(feed.header?.timestamp) * 1000, now) &&
  Array.isArray(feed.entity)
    ? feed.entity
    : [];
function matches(t: Trip, l: Leg) {
  return (
    t?.startDate === l.serviceDate &&
    "BMTC:" + t.tripId === l.trip &&
    (!t.routeId || t.routeId === l.tracking?.route)
  );
}
function stop(rows: StopTime[], id: string, seq: number) {
  const hits = rows.filter(
    (s) =>
      (s.stopId === id || (!s.stopId && s.stopSequence === seq)) &&
      (s.stopSequence == null || s.stopSequence === seq),
  );
  return hits.length === 1 ? hits[0] : undefined;
}
function eta(row: StopTime | undefined, now: number) {
  if (!row || ["SKIPPED", "NO_DATA"].includes(row.scheduleRelationship || ""))
    return;
  const t = Number(row.arrival?.time) * 1000;
  return t > now && t <= now + 6 * 3600000 ? t : undefined;
}
export function matchArrivals(
  legs: Leg[],
  updates?: Feed,
  vehicles?: Feed,
  now = Date.now(),
): Board {
  const results: Board = {};
  const times = valid(updates, now).flatMap((e) =>
    e.tripUpdate?.trip && fresh(+e.tripUpdate.timestamp * 1000, now)
      ? [e.tripUpdate]
      : [],
  );
  const fixes = valid(vehicles, now).flatMap((e) =>
    e.vehicle?.trip && fresh(+e.vehicle.timestamp * 1000, now)
      ? [e.vehicle]
      : [],
  );
  for (const l of legs) {
    const track = l.tracking;
    if (!track || !relevant(l, now)) continue;
    const item: Arrival = (results[keyOf(l)] = {});
    const exact = times
      .filter(
        (u) => matches(u.trip, l) && u.trip.scheduleRelationship !== "NEW",
      )
      .sort((a, b) => +b.timestamp - +a.timestamp)[0];
    if (exact) {
      const rows = exact.stopTimeUpdate || [];
      const a = stop(rows, track.from, track.board),
        b = stop(rows, track.to, track.exit);
      item.at = +exact.timestamp * 1000;
      if (exact.trip.scheduleRelationship === "CANCELED")
        item.warning = "Trip cancelled";
      else if (
        a?.scheduleRelationship === "SKIPPED" ||
        b?.scheduleRelationship === "SKIPPED"
      )
        item.warning = "Stop skipped";
      if (item.warning) continue;
      item.board = eta(a, now);
      item.exit = eta(b, now);
      if (item.exit && item.board && item.exit <= item.board)
        item.exit = undefined;
    }
    let gps = fixes.find((v) => matches(v.trip!, l));
    // Additional BMTC services are separate trips. Require both stops in order.
    if (!exact && !gps && l.start >= now - 60000) {
      for (const u of times) {
        if (
          u.trip.scheduleRelationship !== "NEW" ||
          u.trip.startDate !== l.serviceDate ||
          u.trip.routeId !== track.route
        )
          continue;
        const rows = u.stopTimeUpdate || [];
        const i = rows.findIndex((s) => s.stopId === track.from),
          j = rows.findIndex((s) => s.stopId === track.to);
        if (i < 0 || j <= i) continue;
        const board = eta(rows[i], now),
          exit = eta(rows[j], now);
        if (
          !board ||
          !exit ||
          exit <= board ||
          Math.abs(board - l.start) > 900000 ||
          board >= (item.board ?? Infinity)
        )
          continue;
        Object.assign(item, {
          extra: true,
          board,
          exit,
          at: +u.timestamp * 1000,
        });
        gps = fixes.find(
          (v) =>
            v.trip?.tripId === u.trip.tripId &&
            v.trip.startDate === u.trip.startDate,
        );
      }
    }
    const pos = gps?.position;
    if (
      gps &&
      pos &&
      pos.latitude > 12.5 &&
      pos.latitude < 13.6 &&
      pos.longitude > 77 &&
      pos.longitude < 78.2
    ) {
      item.gps = [pos.latitude, pos.longitude];
      item.fix = +gps.timestamp * 1000;
    }
  }
  return results;
}
export const clock = (ms: number) => ist(ms).slice(11);
export function arrivalText(
  l: Leg,
  info?: Arrival,
  now = Date.now(),
  tr = (v: string) => v,
) {
  if (info?.warning) return l.line + " · " + tr(info.warning);
  const scheduled = l.realtime ? "Predicted" : "Scheduled";
  const prefix = info?.extra ? tr("Other ") + l.line : l.line;
  const t = info?.board ?? l.start;
  const delta = Math.ceil((t - now) / 60000);
  const until =
    info?.board && delta > 0 && delta <= 90
      ? tr(" (in ") + delta + tr(" min)")
      : "";
  const day = ist(t).slice(0, 10);
  const date =
    day === ist(now).slice(0, 10)
      ? ""
      : day === ist(now + 86400000).slice(0, 10)
        ? tr(" tomorrow")
        : tr(" on ") + day;
  return (
    prefix +
    " · " +
    (info?.board
      ? tr("Expected ") + clock(info.board)
      : tr(scheduled) + " " + clock(l.start)) +
    date +
    until +
    tr(" at ") +
    l.from
  );
}
