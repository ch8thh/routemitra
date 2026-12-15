import { useState } from "react";
import { Route as Logo, ArrowUpDown, RefreshCw } from "lucide-react";
import saved from "./saved-routes.json";
import { compare, ist, duration, type Route, type Place } from "./core.ts";
import { CityMap } from "./map.tsx";
const data = saved as unknown as {
  day: string;
  places: Place[];
  trips: { from: number; to: number; routes: Route[] }[];
};
const config = { saved: true };
const clock = (n: number) => ist(n).slice(11);
const minutes = (n: number) => Math.round(n / 60000) + " min";
export function Saved({ retry }: { retry: () => Promise<void> }) {
  const [pair, setPair] = useState(0),
    [index, select] = useState(0),
    [busy, setBusy] = useState(false);
  const { from, to, routes } = data.trips[pair];
  const options = compare(routes, "", ["Walk", "Bus", "Metro"], "Quickest");
  const r = options[index].r;
  function choose(i: number) {
    setPair(i);
    select(0);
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
          {options.map(({ r: v, labels }, i) => (
            <button
              key={i}
              className="option"
              aria-pressed={i === index}
              onClick={() => select(i)}
            >
              {options.length > 1 && <small>{labels}</small>}
              <div className="spread">
                <strong>{minutes(duration(v))}</strong>
                <b>{v.fare == null ? "Fare unavailable" : "₹" + v.fare}</b>
              </div>
              {v.legs
                .filter((l) => l.mode !== "Walk")
                .map((l) => l.line)
                .join(" → ")}
              <div>
                {clock(v.start)} – {clock(v.end)} · {v.changes} transfer
                {v.changes === 1 ? "" : "s"} · {v.walk} m walk
              </div>
            </button>
          ))}
          {options.length > 1 && (
            <p>
              Compared within this saved journey. Unknown fares are excluded
              from price comparisons.
            </p>
          )}
          <h2>Journey steps</h2>
          <ol>
            {r.legs.map((l, i) => {
              const wait = l.start - (r.legs[i - 1]?.end ?? r.start);
              return (
                <li key={i}>
                  {wait >= 60000 && <p>Wait {minutes(wait)}</p>}
                  <b>
                    {l.mode} · {l.line}
                  </b>
                  {l.head && " toward " + l.head}
                  <p>
                    {clock(l.start)} {l.from} → {clock(l.end)} {l.to}
                  </p>
                  {!!l.directions?.length && (
                    <details>
                      <summary>Walking directions</summary>
                      {l.directions.map((s, j) => (
                        <p key={j}>{s}</p>
                      ))}
                    </details>
                  )}
                </li>
              );
            })}
          </ol>
          <p>{r.source}</p>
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
