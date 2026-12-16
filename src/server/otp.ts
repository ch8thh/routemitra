import { DatabaseSync } from "node:sqlite";
import { homedir } from "node:os";
import codec from "@googlemaps/polyline-codec";
import protobuf from "protobufjs";
// GTFS-Realtime 2.0 field numbers. Decode only the public trip and GPS fields.
const messages = protobuf
  .parse(
    `
syntax="proto3";
message Feed { repeated Entity entity = 2; }
message Entity { Vehicle vehicle = 4; }
message Vehicle { Trip trip = 1; Position position = 2; uint64 timestamp = 5; }
message Position { float latitude = 1; float longitude = 2; }
message Trip { string trip_id = 1; string start_date = 3; }
`,
  )
  .root.lookupType("Feed");
export function decodeVehicles(bytes: Uint8Array) {
  return messages.toObject(messages.decode(bytes), {
    longs: Number,
    arrays: true,
  }).entity as {
    vehicle?: {
      trip?: { tripId: string; startDate: string };
      position?: { latitude: number; longitude: number };
      timestamp: number;
    };
  }[];
}
import { campuses, route, type Leg, type Place, type Point } from "../shared/core.ts";

let index: DatabaseSync;
function db() {
  return (index ??= new DatabaseSync(
    (process.env.ROUTEMITRA_DATA || homedir() + "/Work/routemitra-data") +
      "/transit.db",
    { readOnly: true },
  ));
}
export function stops(input: string): Place[] {
  const q =
    input
      .toLowerCase()
      .replace(/\b(metro|station|bus stop)\b/g, "")
      .trim() || input.toLowerCase();
  const local = campuses.filter(
    (c) => c.name.toLowerCase().includes(q) || /ramaiah/i.test(q),
  );
  const hits = db()
    .prepare(
      `SELECT * FROM stops WHERE instr(lower(name),?)>0 AND lat BETWEEN 12.7 AND 13.3 AND lon BETWEEN 77.3 AND 77.9 ORDER BY lower(name)=? DESC,kind DESC,length(name),id LIMIT 10`,
    )
    .all(q, q);
  return [
    ...local,
    ...hits.map((x: any) => ({
      name:
        x.name +
        (x.kind === "BMRCL" ? " Metro" : " · BMTC " + (x.code || x.id)),
      p: [x.lat, x.lon] as Point,
    })),
  ];
}
const cached = new Map<string, { at: number; places: Place[] }>();
let next = 0;
export async function address(q: string) {
  const key = q.trim().toLowerCase(),
    item = cached.get(key);
  if (item && Date.now() - item.at < 86400000) return item.places;
  if (Date.now() < next) throw Error("Address search busy. Retry in a moment.");
  next = Date.now() + 1100;
  const url = new URL(
    process.env.NOMINATIM_URL || "https://nominatim.openstreetmap.org/search",
  );
  url.search = new URLSearchParams({
    q,
    format: "jsonv2",
    countrycodes: "in",
    viewbox: "77.3,13.3,77.9,12.7",
    bounded: "1",
    limit: "6",
  }).toString();
  const res = await fetch(url, {
    headers: {
      "User-Agent": "RouteMitra/1.0 (+https://github.com/ch8thh/routemitra)",
    },
    signal: AbortSignal.timeout(18000),
  });
  if (!res.ok)
    throw Error("Address search unavailable. Select a stop or map pin.");
  const places = (await res.json()).map((x: any) => ({
    name: x.display_name,
    p: [+x.lat, +x.lon],
  }));
  if (cached.size >= 250) cached.delete(cached.keys().next().value!);
  cached.set(key, { at: Date.now(), places });
  return places;
}

const query = `query Trip($from:InputCoordinates!,$to:InputCoordinates!,$date:String!,$time:String!,$arrival:Boolean!,$modes:[TransportMode]){
plan(from:$from,to:$to,date:$date,time:$time,arriveBy:$arrival,numItineraries:5,transportModes:$modes){
itineraries { legs {
mode startTime endTime distance headsign realTime serviceDate alerts{alertHeaderText}
agency{name} route{gtfsId shortName longName color} trip{gtfsId}
from{name lat lon stop{gtfsId platformCode}} to{name lat lon stop{gtfsId}}
legGeometry{points} steps{relativeDirection streetName distance}
} } } }`;
const zone = (stop: string) =>
  stop.startsWith("BMRCL:") ? raw(stop).split(":")[0] : raw(stop);
const raw = (s: string) => s.slice(s.indexOf(":") + 1);
function cost(legs: any[]) {
  let total = 0;
  for (let i = 0; i < legs.length; i++) {
    const leg = legs[i];
    if (leg.mode === "WALK") continue;
    if (!leg.route || !leg.from.stop || !leg.to.stop) return;
    const metro = leg.route.gtfsId.startsWith("BMRCL:");
    let end = leg;
    if (metro) {
      while (i + 1 < legs.length) {
        const j = i + (legs[i + 1].mode === "WALK" ? 2 : 1);
        if (
          !legs[j]?.route?.gtfsId.startsWith("BMRCL:") ||
          zone(end.to.stop.gtfsId) !== zone(legs[j].from.stop.gtfsId)
        )
          break;
        end = legs[j];
        i = j;
      }
    }
    const row = db()
      .prepare(
        "SELECT min(price) lo,max(price) hi FROM fares WHERE route=? AND a=? AND b=?",
      )
      .get(
        metro ? "BMRCL:" : leg.route.gtfsId,
        zone(leg.from.stop.gtfsId),
        zone(end.to.stop.gtfsId),
      );
    if (row?.lo == null || row.lo !== row.hi) return;
    total += Number(row.lo);
  }
  return total;
}
export function convert(l: any): Leg {
  const mode =
    l.mode === "WALK"
      ? "Walk"
      : l.mode === "CAR"
        ? "Auto"
        : l.mode === "BUS"
          ? "Bus"
          : "Metro";
  const path: Point[] = l.legGeometry?.points
    ? codec.decode(l.legGeometry.points)
    : [];
  return {
    mode,
    path,
    start: Number(l.startTime),
    end: Number(l.endTime),
    meters: Math.round(l.distance),
    line:
      (mode === "Metro" ? l.route?.longName : l.route?.shortName) ||
      l.route?.longName ||
      Math.round(l.distance) + " m",
    from: l.from.name,
    to: l.to.name,
    head: l.headsign,
    agency: l.agency?.name,
    color: l.route?.color ? "#" + l.route.color : undefined,
    platform: l.from.stop?.platformCode,
    trip: l.trip?.gtfsId,
    serviceDate: l.serviceDate,
    realtime: !!l.realTime,
    alerts: l.alerts?.slice(0, 5).map((a: {alertHeaderText: string}) => a.alertHeaderText?.slice(0, 400)).filter(Boolean),
    boarding: [l.from.lat, l.from.lon],
    alighting: [l.to.lat, l.to.lon],
    directions: l.steps?.map(
      (s: any) =>
        s.relativeDirection.replaceAll("_", " ").toLowerCase() +
        " · " +
        s.streetName +
        " · " +
        Math.round(s.distance) +
        " m",
    ),
  };
}
export async function otpPlan(
  a: Place,
  b: Place,
  time: number,
  arrival: boolean,
  auto: boolean,
  modes = ["Bus", "Metro", "Walk"],
) {
  const fetchLegs = async (
    p: Point,
    at: number,
    by: boolean,
    kinds: string[],
  ) => {
    const local = new Date(at + 19800000).toISOString();
    const variables = {
      from: { lat: p[0], lon: p[1] },
      to: { lat: b.p[0], lon: b.p[1] },
      date: local.slice(0, 10),
      time: local.slice(11, 19),
      arrival: by,
      modes: kinds.map((mode) => ({ mode })),
    };
    const res = await fetch(
      process.env.OTP_URL || "http://127.0.0.1:8080/otp/gtfs/v1",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query, variables }),
        signal: AbortSignal.timeout(30000),
      },
    ).catch(() => {
      throw Error("Routing server unavailable. Start OpenTripPlanner.");
    });
    if (!res.ok) throw Error("Routing server unavailable");
    const data = await res.json();
    if (data.errors) {
      console.warn(data.errors[0].message.slice(0, 160));
      throw Error("Routing request failed. Check OTP configuration.");
    }
    return data.data.plan.itineraries.map((v: any) => v.legs) as any[][];
  };
  const groups = await fetchLegs(a.p, time, arrival, [
    "WALK",
    ...(modes.includes("Bus") ? ["BUS"] : []),
    ...(modes.includes("Metro") ? ["SUBWAY"] : []),
  ]);
  const meta = db()
    .prepare("select id,version from feeds")
    .all()
    .map((x) => x.id + " " + x.version)
    .join(" · ");
  const routes = groups
    .filter((g) => g.length)
    .map((g) =>
      route(
        g.map(convert),
        cost(g),
        arrival ? Infinity : time,
        "Reclaim GTFS · " + meta + " · scheduled / estimated",
      ),
    )
    .filter((r) => (arrival ? r.end <= time + 1000 : r.start >= time - 1000));
  if (auto && routes.length) {
    const r = routes[0],
      last = r.legs.findLastIndex((l) => !!l.trip);
    if (last >= 0 && last < r.legs.length - 1)
      try {
        const stop = r.legs[last];
        const [road] = await fetchLegs(stop.alighting!, stop.end, false, [
          "CAR",
        ]);
        if (
          road?.length &&
          road.every((l) => l.mode === "CAR") &&
          (!arrival || road.at(-1).endTime <= time)
        )
          routes.push(
            route(
              [...r.legs.slice(0, last + 1), ...road.map(convert)],
              undefined,
              r.start,
              r.source + " · auto driving proxy, pickup wait excluded",
            ),
          );
      } catch {
        /* Road coverage is optional. */
      }
  }
  return routes;
}

type Fix = { p: Point; at: number; trip: string; date: string };
let fixes: Fix[] = [],
  failures = 0,
  retry = 0;
export async function positions(ids: string[]) {
  if (!ids.length) return [];
  if (Date.now() > retry) {
    retry = Date.now() + 180000;
    try {
      const res = await fetch(
        "https://maps.reclaim.city/bengaluru/rt/vehicle_positions.pb",
        { signal: AbortSignal.timeout(10000) },
      );
      if (!res.ok) {
        const after = res.headers.get("retry-after");
        if (after) {
          const until = /^\d+$/.test(after) ? Date.now() + Number(after) * 1000 : Date.parse(after);
          if (Number.isFinite(until)) retry = Math.max(retry, until);
        }
        throw Error();
      }
      const feed = decodeVehicles(new Uint8Array(await res.arrayBuffer()));
      failures = 0;
      fixes = feed.flatMap(({ vehicle: v }) =>
        v?.trip?.tripId && v.position && v.timestamp &&
          v.position.latitude > 12.5 && v.position.latitude < 13.6 &&
          v.position.longitude > 77 && v.position.longitude < 78.2
          ? [
              {
                p: [v.position.latitude, v.position.longitude] as Point,
                at: Number(v.timestamp) * 1000,
                trip: "BMTC:" + v.trip.tripId,
                date: v.trip.startDate || "",
              },
            ]
          : [],
      );
    } catch {
      failures = Math.min(4, failures + 1);
      retry = Math.max(retry, Date.now() + 90000 * 2 ** failures);
    }
  }
  return fixes.filter(
    (f) =>
      ids.includes(f.trip) &&
      Date.now() - f.at >= 0 &&
      Date.now() - f.at < 300000,
  );
}
