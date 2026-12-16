import { Reader } from "protobufjs/minimal.js";
import type { Point } from "../src/shared/core.ts";
// Parse only GTFS-RT vehicle fields. Dynamic protobuf schema compilation is disabled on Workers.
function fields(
  bytes: Uint8Array,
  read: (field: number, r: Reader) => boolean,
) {
  const r = Reader.create(bytes);
  while (r.pos < r.len) {
    const tag = r.uint32();
    if (!read(tag >>> 3, r)) r.skipType(tag & 7);
  }
}
export function decodeVehicles(bytes: Uint8Array) {
  const data: {
    vehicle: {
      trip: { tripId: string; startDate: string };
      timestamp: number;
      position: { latitude: number; longitude: number };
    };
  }[] = [];
  fields(bytes, (f, r) => {
    if (f !== 2) return false;
    fields(r.bytes(), (e, s) => {
      if (e !== 4) return false;
      const trip = { tripId: "", startDate: "" },
        position = { latitude: 0, longitude: 0 };
      let timestamp = 0;
      fields(s.bytes(), (v, t) => {
        if (v === 5) timestamp = Number(t.uint64());
        else if (v === 1)
          fields(t.bytes(), (a, u) => {
            if (a === 1) trip.tripId = u.string();
            else if (a === 3) trip.startDate = u.string();
            else return false;
            return true;
          });
        else if (v === 2)
          fields(t.bytes(), (a, u) => {
            if (a === 1) position.latitude = u.float();
            else if (a === 2) position.longitude = u.float();
            else return false;
            return true;
          });
        else return false;
        return true;
      });
      data.push({ vehicle: { trip, position, timestamp } });
      return true;
    });
    return true;
  });
  return data;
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
        {
          signal: AbortSignal.timeout(10000),
          cf: { cacheEverything: true, cacheTtl: 150 },
        } as RequestInit,
      );
      if (!res.ok) {
        const after = res.headers.get("retry-after");
        if (after) {
          const until = /^\d+$/.test(after)
            ? Date.now() + Number(after) * 1000
            : Date.parse(after);
          if (Number.isFinite(until)) retry = Math.max(retry, until);
        }
        throw Error();
      }
      const feed = decodeVehicles(new Uint8Array(await res.arrayBuffer()));
      failures = 0;
      fixes = feed.flatMap(({ vehicle: v }) =>
        v?.trip?.tripId &&
        v.position &&
        v.timestamp &&
        v.position.latitude > 12.5 &&
        v.position.latitude < 13.6 &&
        v.position.longitude > 77 &&
        v.position.longitude < 78.2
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
