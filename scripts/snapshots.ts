import { writeFileSync } from "node:fs";
import { otpPlan, stops } from "../src/server/otp.ts";
import { campuses, ist, type Route } from "../src/shared/core.ts";
const places = [
  campuses[0],
  ...["Majestic", "Indiranagar", "Jayanagar", "Yeshwanthpur", "MG Road"].map(
    (s) => stops(s)[0],
  ),
];
const day = process.argv[2] || ist(Date.now() + 86400000).slice(0, 10);
const trips: { from: number; to: number; routes: Route[] }[] = [];
for (const [a, b] of [
  [1, 0],
  [2, 0],
  [3, 0],
  [4, 0],
  [5, 0],
  [3, 2],
  [1, 5],
]) {
  for (const [from, to] of [
    [a, b],
    [b, a],
  ]) {
    const at = Date.parse(
      day + (from === a ? "T08:00" : "T17:00") + ":00+05:30",
    );
    const choices = await otpPlan(
      places[from],
      places[to],
      at,
      false,
      false,
      a === 3 && b === 2 ? ["Metro"] : undefined,
    );
    const routes: Route[] = [],
      seen = new Set<string>();
    for (const r of choices) {
      if (
        r.legs.some((l) => l.realtime) ||
        !r.legs.some((l) => l.trip) ||
        r.end - at > 3 * 3600000
      )
        continue;
      const lines = r.legs
        .filter((l) => l.trip)
        .map((l) => l.line)
        .join(" / ");
      if (seen.has(lines)) continue;
      seen.add(lines);
      for (const l of r.legs) {
        delete l.trip;
        delete l.serviceDate;
        delete l.realtime;
      }
      routes.push(r);
      if (routes.length === 3) break;
    }
    if (!routes.length)
      throw Error("No scheduled transit for " + from + " to " + to);
    trips.push({ from, to, routes });
    console.log(from, to, routes.length);
  }
}
writeFileSync(
  "data/saved-routes.json",
  JSON.stringify({ day, places, trips }) + "\n",
);
