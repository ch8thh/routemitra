import codec from "@googlemaps/polyline-codec";
import { campuses, route, type Place, type Leg, type Point } from "../shared/core.ts";
import { otpPlan, stops } from "./otp.ts";
export const otp = process.env.PROVIDER === "otp";
export const live = process.env.PROVIDER === "google";
const demo: Place[] = [
  { name: "Indiranagar Metro", p: [12.978, 77.638] },
  { name: "Majestic", p: [12.976, 77.571] },
  { name: "Yeshwanthpur", p: [13.023, 77.55] },
  { name: "MG Road", p: [12.975, 77.607] },
  { name: "Jayanagar", p: [12.93, 77.58] },
];
const latLng = ([latitude, longitude]: Point) => ({ latitude, longitude });
const point = (l: { latitude: number; longitude: number }): Point => [
  l.latitude,
  l.longitude,
];
export function inside([a, b]: Point) {
  return a >= 12.7 && a <= 13.3 && b >= 77.3 && b <= 77.9;
}
async function googleCall(url: string, body: unknown, mask: string) {
  const res = await fetch("https://" + url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": process.env.GOOGLE_SERVER_KEY || "",
      "X-Goog-FieldMask": mask,
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(12500),
  });
  if (!res.ok)
    throw Error(
      res.status === 429
        ? "Quota reached. Try later."
        : "Google unavailable. Check API access and time.",
    );
  return res.json();
}
export async function search(q: string) {
  if (otp) return stops(q);
  const local = [...campuses, ...(live ? [] : demo)].filter(
    (x) =>
      x.name.toLowerCase().includes(q.toLowerCase()) ||
      (x === campuses[0] &&
        /^(?:m\.? s\.? )?ramaiah(?: institute of technology)?$/i.test(q)),
  );
  if (
    !live ||
    q.length < 3 ||
    local.some((x) => x.name.toLowerCase() === q.toLowerCase())
  )
    return local;
  const data = await googleCall(
    "places.googleapis.com/v1/places:searchText",
    {
      textQuery: q,
      locationRestriction: {
        rectangle: { low: latLng([12.7, 77.3]), high: latLng([13.3, 77.9]) },
      },
      pageSize: 6,
    },
    "places.id,places.displayName,places.formattedAddress,places.location,places.attributions",
  );
  return (data.places || []).map((v: any) => ({
    name: v.displayName.text + ", " + v.formattedAddress,
    id: v.id,
    p: point(v.location),
    credits: v.attributions,
  }));
}
export function normalize(v: any, time: number, arrival: boolean) {
  const steps = v.legs.flatMap((l: any) => l.steps);
  const seconds = (s: string) => parseFloat(s) * 1000;
  const anchor = steps.findIndex(
    (s: any) => s.transitDetails?.stopDetails?.departureTime,
  );
  let cursor =
    anchor < 0
      ? arrival
        ? time - seconds(v.duration)
        : time
      : Date.parse(steps[anchor].transitDetails.stopDetails.departureTime) -
        steps
          .slice(0, anchor)
          .reduce((a: number, s: any) => a + seconds(s.staticDuration), 0);
  const legs: Leg[] = steps.map((s: any) => {
    const t = s.transitDetails,
      d = t?.stopDetails,
      l = t?.transitLine,
      a = l?.agencies?.[0];
    const start = d ? Date.parse(d.departureTime) : cursor;
    if (start < cursor - 1000) throw Error("Overlapping steps");
    cursor = d ? Date.parse(d.arrivalTime) : start + seconds(s.staticDuration);
    if (
      !Number.isFinite(start + cursor) ||
      cursor < start ||
      (s.travelMode === "TRANSIT" && !d)
    )
      throw Error("Incomplete timing");
    return {
      mode: t
        ? l?.vehicle?.type?.includes("BUS")
          ? "Bus"
          : ["SUBWAY", "METRO_RAIL"].includes(l?.vehicle?.type) ||
              /metro|bmrcl/i.test(a?.name || "")
            ? "Metro"
            : "Other"
        : s.travelMode === "DRIVE"
          ? "Auto"
          : "Walk",
      line:
        l?.nameShort ||
        l?.name ||
        s.navigationInstruction?.instructions ||
        s.travelMode,
      agency: a?.name,
      url: a?.uri,
      from: d?.departureStop?.name,
      to: d?.arrivalStop?.name,
      head: t?.headsign,
      start,
      end: cursor,
      meters: s.distanceMeters || 0,
      path: s.polyline?.encodedPolyline
        ? codec.decode(s.polyline.encodedPolyline)
        : [point(s.startLocation.latLng), point(s.endLocation.latLng)],
    };
  });
  const f = v.travelAdvisory?.transitFare;
  return route(
    legs,
    f?.currencyCode === "INR"
      ? Number(f.units || 0) + (f.nanos || 0) / 1e9
      : undefined,
    arrival ? Infinity : time,
    "Google Maps · provider timetable / estimates",
  );
}
export async function plan(
  a: Place,
  b: Place,
  time: number,
  arrival: boolean,
  order: string,
  auto: boolean,
  modes?: string[],
) {
  if (a.p.join() === b.p.join()) throw Error("Outside valid trip range");
  if (!inside(a.p) || !inside(b.p))
    throw Error("Outside Bengaluru search area");
  if (otp) return otpPlan(a, b, time, arrival, auto, modes);
  if (!live)
    return [0, 1, 2].map((i) => {
      let clock = arrival ? time - [33, 43, 50][i] * 60000 : time;
      const legs: Leg[] = [];
      function add(
        mode: string,
        line: string,
        x: Point,
        y: Point,
        min: number,
        wait = 0,
        from = "",
        to = "",
      ) {
        clock += wait * 60000;
        legs.push({
          mode,
          line,
          from,
          to,
          head: to,
          start: clock,
          end: (clock += min * 60000),
          path: [x, y],
          meters: min * 65,
        });
      }
      const mix = (f: number): Point => [
        a.p[0] + (b.p[0] - a.p[0]) * f,
        a.p[1] + (b.p[1] - a.p[1]) * f,
      ];
      const m = mix(0.5);
      m[0] += (1 - i) * 0.012;
      add("Walk", "Walk to Demo A", a.p, mix(0.06), 4);
      add(
        i === 1 ? "Bus" : "Metro",
        i === 1 ? "Demo B" : "Demo M",
        mix(0.06),
        m,
        12,
        3,
        "Demo A",
        "Demo Junction",
      );
      add(
        "Bus",
        "Demo C",
        m,
        mix(0.94),
        [8, 18, 25][i],
        2,
        "Demo Junction",
        "Demo D",
      );
      add(
        i === 2 && auto ? "Auto" : "Walk",
        "Continue to destination",
        mix(0.94),
        b.p,
        4,
      );
      return route(
        legs,
        [45, 25, undefined][i],
        Infinity,
        "Synthetic demo · schematic lines",
      );
    });
  const waypoint = (p: Point) => ({ location: { latLng: latLng(p) } });
  const call = (p: Point, drive = false) =>
    googleCall(
      "routes.googleapis.com/directions/v2:computeRoutes",
      {
        origin: waypoint(p),
        destination: waypoint(b.p),
        travelMode: drive ? "DRIVE" : "TRANSIT",
        computeAlternativeRoutes: !drive,
        ...(drive
          ? {}
          : {
              [arrival ? "arrivalTime" : "departureTime"]: new Date(
                time,
              ).toISOString(),
              transitPreferences: {
                allowedTravelModes: ["BUS", "SUBWAY", "RAIL"],
                routingPreference:
                  order === "Less walking"
                    ? "LESS_WALKING"
                    : order === "Fewer transfers"
                      ? "FEWER_TRANSFERS"
                      : "TRANSIT_ROUTING_PREFERENCE_UNSPECIFIED",
              },
            }),
      },
      "routes.duration,routes.legs.steps,routes.travelAdvisory.transitFare",
    );
  const data = await call(a.p);
  const options = [];
  for (const v of data.routes || []) {
    try {
      options.push(normalize(v, time, arrival));
    } catch {
      continue;
    }
  }
  if (data.routes?.length && !options.length)
    throw Error("Incomplete transit details");
  if (auto && options.length) {
    const r = options[0],
      idx = r.legs.findLastIndex((l) => l.mode !== "Walk"),
      last = r.legs[idx];
    if (last && idx < r.legs.length - 1)
      try {
        const road = (await call(last.path.at(-1)!, true)).routes[0];
        const drive = normalize(road, last.end, false);
        if (!arrival || drive.end <= time)
          options.push(
            route(
              [...r.legs.slice(0, idx + 1), ...drive.legs],
              undefined,
              r.start,
              "Google Maps · driving proxy for auto, no pickup wait or booking",
            ),
          );
      } catch {
        /* Keep transit options when the optional road request fails. */
      }
  }
  return options.filter((r) => !arrival || r.end <= time);
}
