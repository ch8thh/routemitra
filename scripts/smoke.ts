// Deliberately separate from offline tests. Prints counts only.
import { live, plan, search } from "../src/server/provider.ts";
import { campuses } from "../src/shared/core.ts";
if (!live || !process.env.GOOGLE_SERVER_KEY)
  throw Error("Configure Google before running billed smoke tests");
const [east] = await search("Indiranagar Metro Station Bengaluru");
const [west] = await search("Kempegowda Bus Station Majestic Bengaluru");
const [south] = await search("Jayanagar Metro Station Bengaluru");
if (!east || !west || !south) throw Error("Missing Places coverage");
for (const [a, b] of [
  [east, campuses[0]],
  [campuses[0], west],
  [south, east],
]) {
  const routes = await plan(a, b, Date.now() + 60000, false, "Quickest", true);
  const legs = routes.flatMap((r) => r.legs);
  console.log({
    options: routes.length,
    bus: legs.filter((l) => l.mode === "Bus").length,
    metro: legs.filter((l) => l.mode === "Metro").length,
    knownPrices: routes.filter((r) => r.fare != null).length,
  });
}
