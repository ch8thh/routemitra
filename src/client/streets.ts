import {
  autoFare,
  route,
  type Place,
  type Leg,
  type Route,
  type Point,
} from "../shared/core.ts";
let last = 0;
// A single explicit request per click. Never send coordinates during background planning.
export async function street(a: Place, b: Place, mode: "Walk" | "Auto") {
  if (Date.now() - last < 1100)
    throw Error("Wait a moment before requesting another road route.");
  last = Date.now();
  const coords = [a, b].map((x) => x.p.slice().reverse().join(",")).join(";");
  const profile = mode === "Walk" ? "foot" : "car";
  const response = await fetch(
    "https://routing.openstreetmap.de/routed-" +
      profile +
      "/route/v1/driving/" +
      coords +
      "?steps=true&geometries=geojson&overview=full&radiuses=80;80",
    { credentials: "omit", signal: AbortSignal.timeout(10000) },
  );
  const data = await response.json();
  const r = data.routes?.[0];
  if (
    !response.ok ||
    data.code !== "Ok" ||
    !r?.geometry?.coordinates?.length ||
    !(r.duration > 0) ||
    !(r.distance > 0)
  )
    throw Error("Street route unavailable.");
  const path: Point[] = r.geometry.coordinates.map(([lng, lat]: Point) => [
    lat,
    lng,
  ]);
  const directions: string[] = r.legs[0].steps
    .filter((s: any) => s.distance > 0)
    .map((s: any) =>
      [
        s.maneuver.type,
        s.maneuver.modifier,
        s.name,
        Math.round(s.distance) + " m",
      ]
        .filter(Boolean)
        .join(" · "),
    );
  return {
    mode,
    from: a.name,
    to: b.name,
    line: Math.round(r.distance) + " m",
    head: "",
    meters: Math.round(r.distance),
    path,
    directions,
    start: 0,
    end: Math.ceil(r.duration) * 1000,
  };
}
export function connect(
  base: Route | undefined,
  index: number,
  road: Leg,
  at: number,
  reverse: boolean,
) {
  const legs = base?.legs.slice() ?? [];
  const prev = legs[index - 1],
    next = legs[index + 1];
  const duration = road.end - road.start;
  const start = prev?.end ?? (reverse ? (next?.start ?? at) - duration : at);
  const end = start + duration;
  if ((next && end > next.start) || (reverse && end > at))
    throw Error("This connection would miss the scheduled time.");
  legs.splice(index, 1, {
    ...road,
    start,
    end,
    ...(road.mode === "Auto" ? { estimatedFare: autoFare(road.meters, start) } : {}),
  });
  const built = route(
    legs,
    road.mode === "Walk" ? base?.fare : undefined,
    base && index ? base.start : start,
    road.mode === "Walk"
      ? "OSRM · walking estimate"
      : "OSRM · auto time (car proxy) & meter fare estimate",
  );
  const autoLegs = legs.filter((l) => l.mode === "Auto");
  if (autoLegs.length) {
    const ests = autoLegs
      .map((l) => l.estimatedFare ?? autoFare(l.meters, l.start))
      .filter((x): x is NonNullable<typeof x> => !!x);
    if (ests.length)
      built.estimatedFare = {
        fare: ests.reduce((s, x) => s + x.fare, 0),
        night: ests.some((x) => x.night),
      };
  }
  return built;
}
