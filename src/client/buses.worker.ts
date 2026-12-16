import { matchArrivals, type Feed } from "../shared/arrivals.ts";
const cache = new Map<
  string,
  { data?: Feed; retry: number; failures: number }
>();
async function read(name: string) {
  const state = cache.get(name) ?? { retry: 0, failures: 0 };
  if (Date.now() < state.retry) return state.data;
  cache.set(name, state);
  state.retry = Date.now() + 45000;
  try {
    const res = await fetch(
      "https://maps.reclaim.city/bengaluru/rt/" + name + ".json",
      {
        credentials: "omit",
        referrerPolicy: "no-referrer",
        signal: AbortSignal.timeout(9000),
      },
    );
    if (!res.ok) {
      const header = res.headers.get("Retry-After");
      if (header) {
        const until = /^\d+$/.test(header)
          ? Date.now() + Number(header) * 1000
          : Date.parse(header);
        if (Number.isFinite(until)) state.retry = Math.max(state.retry, until);
      }
      throw Error();
    }
    const data = await res.json();
    if (!data?.header?.timestamp || !Array.isArray(data.entity)) throw Error();
    state.data = data;
    state.failures = 0;
  } catch {
    state.failures = Math.min(state.failures + 1, 4);
    state.retry = Math.max(
      state.retry,
      Date.now() + 45000 * 2 ** state.failures,
    );
  }
  return state.data;
}
self.onmessage = async ({ data }) => {
  try {
    const [times, vehicles] = await Promise.all([
      read("trip_updates"),
      read("vehicle_positions"),
    ]);
    self.postMessage({
      id: data.id,
      board: matchArrivals(data.legs, times, vehicles),
    });
  } catch {
    self.postMessage({ id: data.id, board: {} });
  }
};
