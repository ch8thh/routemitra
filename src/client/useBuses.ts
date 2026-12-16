import { useEffect, useState } from "react";
import { relevant, type Board } from "../shared/arrivals.ts";
import type { Leg, Route } from "../shared/core.ts";
export function useBuses(routes?: Route[], active?: Route, usual?: Leg) {
  const [board, set] = useState<Board>({});
  useEffect(() => {
    const legs = [...(routes || []), ...(active ? [active] : [])]
      .flatMap((r) => r.legs)
      .filter((l) => l.tracking);
    if (usual) legs.push(usual);
    if (!legs.length) {
      set({});
      return;
    }
    const worker = new Worker(new URL("./buses.worker.ts", import.meta.url), {
      type: "module",
    });
    let latest = 0;
    let previous = "";
    const refresh = () => {
      if (document.hidden) {
        latest++;
        previous = "";
        set({});
        return;
      }
      const now = Date.now();
      const targets = legs
        .filter((l) => relevant(l, now))
        .map(({ path: _path, directions: _directions, ...rest }) => rest);
      if (targets.length) worker.postMessage({ id: ++latest, legs: targets });
      else if (previous) {
        previous = "";
        set({});
      }
    };
    worker.onmessage = ({ data }) => {
      if (latest !== data.id) return;
      const next = Math.floor(Date.now() / 60000) + JSON.stringify(data.board);
      if (previous !== next) {
        previous = next;
        set(data.board);
      }
    };
    worker.onerror = () => set({});
    refresh();
    const timer = setInterval(refresh, 15000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
      worker.terminate();
    };
  }, [routes, active, usual?.trip, usual?.start]);
  return board;
}
