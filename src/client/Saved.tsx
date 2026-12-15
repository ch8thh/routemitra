import { JourneyOptions } from "./Journey.tsx";
import { useState } from "react";
import { Route as Logo, ArrowUpDown, RefreshCw } from "lucide-react";
import saved from "../../data/saved-routes.json";
import { compare, type Route, type Place } from "../shared/core.ts";
import { CityMap } from "./map.tsx";
const data = saved as unknown as {
  day: string;
  places: Place[];
  trips: { from: number; to: number; routes: Route[] }[];
};
const config = { saved: true };
export function Saved({ retry }: { retry: () => Promise<void> }) {
  const [pair, setPair] = useState(0),
    [index, select] = useState(0),
    [open, expand] = useState(false),
    [busy, setBusy] = useState(false);
  const { from, to, routes } = data.trips[pair];
  const options = compare(routes, "", ["Walk", "Bus", "Metro"], "Quickest");
  const r = options[index].r;
  function choose(i: number) {
    setPair(i);
    select(0);
    expand(false);
  }
  return (
    <>
      <header>
        <strong>
          <Logo />
          RouteMitra
        </strong>
        <button
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await retry();
            } finally {
              setBusy(false);
            }
          }}
        >
          <RefreshCw />
          {busy ? "Checking…" : "Check full planner"}
        </button>
      </header>
      <main>
        <section className="panel">
          <small className="flag">Saved schedules · {data.day} · IST</small>
          <h1>Popular journeys</h1>
          <p>
            Full planner unavailable. Browse saved routes and estimated fares.
            Times are for the date shown. Live tracking and accounts require a
            connection to RouteMitra.
          </p>
          <label>
            Journey
            <select value={pair} onChange={(e) => choose(+e.target.value)}>
              {data.trips.map((t, i) => (
                <option value={i} key={i}>
                  {data.places[t.from].name} → {data.places[t.to].name}
                </option>
              ))}
            </select>
          </label>
          <div className="spread">
            <button
              onClick={() =>
                choose(
                  data.trips.findIndex((t) => t.from === to && t.to === from),
                )
              }
            >
              <ArrowUpDown />
              Swap
            </button>
            <button
              onClick={() =>
                document
                  .querySelector("aside")
                  ?.scrollIntoView({ block: "center" })
              }
            >
              View map
            </button>
          </div>
          <JourneyOptions
            options={options}
            selected={index}
            open={open}
            onSelect={(i, expanded) => {
              select(i);
              expand(expanded);
            }}
            from={data.places[from].name}
            to={data.places[to].name}
          />
          {options.length > 1 && (
            <p>
              Compared within this saved journey. Unknown fares are excluded
              from price comparisons.
            </p>
          )}
          <footer>
            <a href="https://github.com/reclaimchennai/India_GTFS">
              Reclaim · Vonter · India Metro (ODbL)
            </a>{" "}
            ·{" "}
            <a href="https://www.openstreetmap.org/copyright">
              © OpenStreetMap contributors
            </a>
          </footer>
        </section>
        <CityMap
          a={data.places[from]}
          b={data.places[to]}
          r={r}
          config={config}
          picking=""
          pick={() => {}}
        />
      </main>
    </>
  );
}
