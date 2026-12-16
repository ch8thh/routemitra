import {
  keyOf,
  arrivalText,
  clock as busClock,
  type Board,
} from "../shared/arrivals.ts";
import { useId, type ReactNode } from "react";
import {
  Bus,
  TrainFront,
  Footprints,
  Car,
  ChevronDown,
  ChevronRight,
  Map as MapIcon,
  MapPin,
  Clock3,
} from "lucide-react";
import { duration, ist, type Route, type Leg } from "../shared/core.ts";
import { time } from "./ui.tsx";

const minutes = (ms: number) =>
  ms > 0 && ms < 30000 ? "<1 min" : Math.round(ms / 60000) + " min";
const icon = (mode: string) =>
  mode === "Walk"
    ? Footprints
    : mode === "Auto"
      ? Car
      : mode === "Metro"
        ? TrainFront
        : Bus;
export const routeColor = (leg: Leg) =>
  leg.color ||
  (leg.mode === "Walk"
    ? "#415879"
    : leg.mode === "Auto"
      ? "#bb5200"
      : leg.mode === "Metro"
        ? "#753aca"
        : "#105de0");

// Google supplies individual turns, while OTP usually supplies one walking leg.
function segments(legs: Leg[]) {
  const result: Leg[] = [];
  for (const l of legs) {
    const prev = result.at(-1);
    const street = l.mode === "Walk" || l.mode === "Auto";
    const directions = l.directions?.length
      ? l.directions
      : street && !/^\d+ m$/.test(l.line)
        ? [l.line]
        : [];
    if (street && prev?.mode === l.mode && l.start === prev.end) {
      prev.end = l.end;
      prev.meters += l.meters;
      prev.to = l.to;
      prev.directions?.push(...directions);
    } else result.push({ ...l, directions: [...directions] });
  }
  return result;
}
function Timeline({
  arrivals,
  route,
  from,
  to,
  google,
}: {
  arrivals?: Board;
  route: Route;
  from: string;
  to: string;
  google?: boolean;
}) {
  const steps = segments(route.legs);
  const clock = (t: number) =>
    ist(t).slice(11) +
    (ist(t).slice(0, 10) !== ist(route.start).slice(0, 10) ? " +1" : "");
  return (
    <>
      <div className="spread journey-tools">
        <small>{ist(route.start).slice(0, 10)} · IST</small>
        <button
          onClick={() =>
            document.querySelector("aside")?.scrollIntoView({ block: "center" })
          }
        >
          <MapIcon />
          View map
        </button>
      </div>
      <ol className="timeline">
        <li>
          <time>{clock(route.start)}</time>
          <i />
          <div>
            <b>Start at {from}</b>
          </div>
        </li>
        {steps.map((l, i) => {
          const wait = l.start - (steps[i - 1]?.end ?? route.start);
          const Icon = icon(l.mode);
          const ride = l.mode !== "Walk" && l.mode !== "Auto";
          const transfer =
            ride && steps.slice(0, i).some((x) => x.mode !== "Walk");
          const target = steps[i + 1]?.from || to;
          const report = l.community;
          const live = arrivals?.[keyOf(l)];
          const service = l.mode === "Bus" ? "bus " + l.line : l.line;
          return (
            <li
              key={i}
              style={{ "--line": routeColor(l) } as React.CSSProperties}
              className={l.mode === "Walk" ? "walking" : ""}
            >
              {wait > 30000 && (
                <div className="waiting">
                  <Clock3 />
                  Wait {minutes(wait)}
                  {l.from && ride ? " at " + l.from : ""}
                </div>
              )}
              <time>{clock(l.start)}</time>
              <i>
                <Icon />
              </i>
              <div>
                <b>
                  {ride ? (
                    <>
                      {transfer ? "Change to " : "Board "}
                      {service}
                      {l.from ? " at " + l.from : ""}
                    </>
                  ) : l.mode === "Walk" ? (
                    "Walk to " + target
                  ) : (
                    "Take an auto to " + target
                  )}
                </b>
                {l.alerts?.map((alert, i) => (
                  <p key={i}>
                    <strong>Reclaim service notice</strong> · {alert}
                  </p>
                ))}
                {live?.at && (live.board || live.exit || live.warning) && (
                  <p className="prediction">
                    {live.warning ||
                      (live.extra ? "Additional bus · " : "") +
                        "Reclaim prediction" +
                        (live.board ? " · Board " + busClock(live.board) : "") +
                        (live.exit
                          ? " · Get off " + busClock(live.exit)
                          : "")}{" "}
                    · Updated {busClock(live.at)}
                  </p>
                )}
                {l.head && <p>Toward {l.head}</p>}
                <p>
                  {minutes(l.end - l.start)}
                  {l.meters > 0 ? " · " + l.meters + " m" : ""}
                  {l.trip &&
                    (l.realtime ? " · Reclaim prediction" : " · Scheduled")}
                </p>
                {l.mode === "Metro" && (
                  <p>
                    {l.platform
                      ? "Platform " + l.platform
                      : "Platform unavailable · check station signs"}
                  </p>
                )}
                {!!l.directions?.length && (
                  <details>
                    <summary>
                      <ChevronRight />
                      {l.mode === "Walk"
                        ? "Walking directions"
                        : "Driving directions"}
                    </summary>
                    {l.directions.map((s, j) => (
                      <p key={j}>{s}</p>
                    ))}
                  </details>
                )}
                {ride && (
                  <>
                    <p className="alight">
                      <b>
                        {clock(l.end)} · Get off
                        {l.to ? " at " + l.to : " at the end of this ride"}
                      </b>
                    </p>
                    {l.agency && (
                      <small>
                        <a
                          href={
                            l.url?.startsWith("https://") ? l.url : undefined
                          }
                        >
                          {l.agency}
                        </a>
                      </small>
                    )}
                    {l.mode === "Bus" && report?.latest && (
                      <p>
                        Community · {time(report.latest)} ·{" "}
                        {minutes(Date.now() - report.latest)} ago ·{" "}
                        {report.count} events
                        {Date.now() - report.latest > 3600000 ? " · stale" : ""}
                        {report.wait != null
                          ? " · typical wait " +
                            report.wait +
                            " min · test error " +
                            report.mae +
                            " min"
                          : " · insufficient evidence"}
                      </p>
                    )}
                  </>
                )}
              </div>
            </li>
          );
        })}
        <li>
          <time>{clock(route.end)}</time>
          <i>
            <MapPin />
          </i>
          <div>
            <b>Arrive at {to}</b>
          </div>
        </li>
      </ol>
      <p className="journey-source">
        {route.source} · {time(route.at)}
        {route.fare != null ? " · Whole-trip fare estimate" : ""}
      </p>
      {google && (
        <p>
          Walking directions may omit sidewalks or pedestrian paths. Check
          conditions before crossing.
        </p>
      )}
    </>
  );
}

type Props = {
  arrivals?: Board;
  options: { r: Route; labels: string }[];
  selected: number;
  open: boolean;
  onSelect: (index: number, open: boolean) => void;
  from: string;
  to: string;
  google?: boolean;
  children?: ReactNode;
};
export function JourneyOptions({
  arrivals,
  options,
  selected,
  open,
  onSelect,
  from,
  to,
  google,
  children,
}: Props) {
  const id = useId();
  return (
    <div className="journeys">
      {options.map(({ r, labels }, i) => {
        const active = i === selected,
          expanded = active && open;
        return (
          <div className="journey" key={i} data-selected={active}>
            <button
              className="option"
              aria-expanded={expanded}
              aria-controls={id + i}
              onClick={(event) => {
                const btn = event.currentTarget;
                onSelect(i, !expanded);
                if (!expanded)
                  requestAnimationFrame(() =>
                    btn.scrollIntoView({ block: "start" }),
                  );
              }}
            >
              {labels && options.length > 1 && <small>{labels}</small>}
              <span className="summary-title">
                <strong>{minutes(duration(r))}</strong>
                <b>
                  {r.fare == null
                    ? "Fare unavailable"
                    : "₹" + Number(r.fare.toFixed(2))}
                </b>
                <ChevronDown />
              </span>
              <span className="chain">
                {segments(r.legs).map((l, j) => {
                  const Icon = icon(l.mode);
                  return (
                    <span key={j}>
                      {j > 0 && <ChevronRight className="separator" />}
                      <Icon aria-label={l.mode} color={routeColor(l)} />
                      {l.mode === "Walk"
                        ? l.meters + " m"
                        : l.mode === "Auto"
                          ? "Auto"
                          : l.line}
                    </span>
                  );
                })}
              </span>
              {r.legs.map((leg, n) => {
                if (!["Bus", "Metro"].includes(leg.mode) || !leg.trip)
                  return null;
                const live = arrivals?.[keyOf(leg)];
                return (
                  <span key={n} className="arrival">
                    <span
                      className={
                        live?.board || live?.warning ? "prediction" : ""
                      }
                    >
                      {arrivalText(leg, live)}
                    </span>
                    {live?.board && (
                      <small>
                        {live.extra ? leg.line + " · " : ""}Scheduled{" "}
                        {busClock(leg.start)} · Updated {busClock(live.at!)}
                      </small>
                    )}
                  </span>
                );
              })}
              <span className="metrics">
                {ist(r.start).slice(11)} – {ist(r.end).slice(11)}
                {ist(r.start).slice(0, 10) !== ist(r.end).slice(0, 10)
                  ? " +1"
                  : ""}{" "}
                ·{" "}
                {r.changes === 0
                  ? "No transfers"
                  : r.changes + " transfer" + (r.changes === 1 ? "" : "s")}{" "}
                · {r.walk} m walk
                {r.score != null ? " · " + r.score + "/100" : ""}
              </span>
            </button>
            <div id={id + i} hidden={!expanded}>
              {expanded && (
                <article className="journey-body">
                  <Timeline
                    arrivals={arrivals}
                    route={r}
                    from={from}
                    to={to}
                    google={google}
                  />
                  {children}
                </article>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
