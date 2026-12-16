import { tr } from "./language.tsx";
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
import { ReportSummary } from "./Commute.tsx";
import { time } from "./ui.tsx";

const minutes = (ms: number) =>
  ms > 0 && ms < 30000 ? tr("<1 min") : Math.round(ms / 60000) + tr(" min");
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
        <small>
          {ist(route.start).slice(0, 10)} {tr("· IST")}
        </small>
        <button
          onClick={() => {
            const toggle =
              document.querySelector<HTMLButtonElement>(".map-size");
            if (toggle?.offsetWidth) {
              if (toggle.getAttribute("aria-expanded") === "false")
                toggle.click();
              toggle.focus();
            } else {
              document.querySelector<HTMLElement>(".map")?.focus();
            }
          }}
        >
          <MapIcon />
          {tr("View map")}
        </button>
      </div>
      <ol className="timeline">
        <li>
          <time>{clock(route.start)}</time>
          <i />
          <div>
            <b>
              {tr("Start at")} {from}
            </b>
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
          const service = l.mode === "Bus" ? tr("bus ") + l.line : l.line;
          return (
            <li
              key={i}
              style={{ "--line": routeColor(l) } as React.CSSProperties}
              className={l.mode === "Walk" ? "walking" : ""}
            >
              {wait > 30000 && (
                <div className="waiting">
                  <Clock3 />
                  {tr("Wait")} {minutes(wait)}
                  {l.from && ride ? tr(" at ") + l.from : ""}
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
                      {transfer ? tr("Change to ") : tr("Board ")}
                      {service}
                      {l.from ? tr(" at ") + l.from : ""}
                    </>
                  ) : l.mode === "Walk" ? (
                    tr("Walk to ") + target
                  ) : (
                    tr("Take an auto to ") + target
                  )}
                </b>
                {l.alerts?.map((alert, i) => (
                  <p key={i}>
                    <strong>{tr("Reclaim service notice")}</strong> ·{" "}
                    {tr(alert)}
                  </p>
                ))}
                {live?.at && (live.board || live.exit || live.warning) && (
                  <p className="prediction">
                    {(live.warning && tr(live.warning)) ||
                      (live.extra ? tr("Additional bus · ") : "") +
                        tr("Reclaim prediction") +
                        (live.board
                          ? tr(" · Board ") + busClock(live.board)
                          : "") +
                        (live.exit
                          ? tr(" · Get off ") + busClock(live.exit)
                          : "")}{" "}
                    {tr("· Updated")} {busClock(live.at)}
                  </p>
                )}
                {l.mode === "Walk" &&
                  (!l.directions?.length ||
                    l.directions[0].startsWith("Distance estimate")) && (
                    <p>{tr("Estimated walk · verify crossings and access.")}</p>
                  )}
                {l.head && (
                  <p>
                    {tr("Toward")} {l.head}
                  </p>
                )}
                <p>
                  {minutes(l.end - l.start)}
                  {l.meters > 0 ? " · " + l.meters + " m" : ""}
                  {l.trip &&
                    (l.realtime
                      ? tr(" · Reclaim prediction")
                      : tr(" · Scheduled"))}
                </p>
                {l.mode === "Metro" && (
                  <p>
                    {l.platform
                      ? tr("Platform ") + l.platform
                      : tr("Platform unavailable · check station signs")}
                  </p>
                )}
                {!!l.directions?.length && (
                  <details>
                    <summary>
                      <ChevronRight />
                      {l.mode === "Walk"
                        ? tr("Walking directions")
                        : tr("Driving directions")}
                    </summary>
                    {l.directions.map((s, j) => (
                      <p key={j}>
                        {s
                          .split(" · ")
                          .map((part, k) => (k < 2 ? tr(part) : part))
                          .join(" · ")}
                      </p>
                    ))}
                  </details>
                )}
                {ride && (
                  <>
                    <p className="alight">
                      <b>
                        {clock(l.end)} {tr("· Get off")}
                        {l.to
                          ? tr(" at ") + l.to
                          : tr(" at the end of this ride")}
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
                    {l.mode === "Bus" && (
                      <>
                        {l.headway && (
                          <p>
                            {tr("Scheduled gap ·")} {l.headway} {tr("min")}
                          </p>
                        )}
                        <ReportSummary data={report} />
                      </>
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
            <b>
              {tr("Arrive at")} {to}
            </b>
          </div>
        </li>
      </ol>
      <p className="journey-source">
        {tr(route.source)} · {time(route.at)}
        {route.fare != null ? tr(" · Whole-trip fare estimate") : ""}
      </p>
      {google && (
        <p>
          {tr(
            "Walking directions may omit sidewalks or pedestrian paths. Check conditions before crossing.",
          )}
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
              {labels && (
                <small>{labels.split(" · ").map(tr).join(" · ")}</small>
              )}
              <span className="summary-title">
                <strong>{minutes(duration(r))}</strong>
                <b>
                  {r.fare == null
                    ? tr("Fare unavailable")
                    : "₹" + Number(r.fare.toFixed(2))}
                </b>
                <ChevronDown />
              </span>
              <span
                className="rating"
                data-grade={
                  r.score == null
                    ? "unknown"
                    : r.score >= 80
                      ? "high"
                      : r.score >= 50
                        ? "medium"
                        : "low"
                }
              >
                {r.score == null
                  ? tr("Reliability unknown")
                  : r.score >= 80
                    ? tr("High regularity")
                    : r.score >= 50
                      ? tr("Moderate regularity")
                      : tr("Low reliability")}
              </span>
              <span className="chain">
                {segments(r.legs).map((l, j) => {
                  const Icon = icon(l.mode);
                  return (
                    <span key={j}>
                      {j > 0 && <ChevronRight className="separator" />}
                      <Icon aria-label={tr(l.mode)} color={routeColor(l)} />
                      {l.mode === "Walk"
                        ? l.meters + " m"
                        : l.mode === "Auto"
                          ? tr("Auto")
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
                      {arrivalText(leg, live, Date.now(), tr)}
                    </span>
                    {live?.board && (
                      <small>
                        {live.extra ? leg.line + " · " : ""}
                        {tr("Scheduled")} {busClock(leg.start)}{" "}
                        {tr("· Updated")} {busClock(live.at!)}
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
                  ? tr("No transfers")
                  : r.changes +
                    " " +
                    tr(r.changes === 1 ? "transfer" : "transfers")}{" "}
                · {r.walk} {tr("m walk")}
                {r.score != null ? " · " + r.score + "/100" : ""}
              </span>
            </button>
            <div id={id + i} hidden={!expanded}>
              {expanded && (
                <article className="journey-body">
                  {labels && (
                    <p>
                      {labels.includes("Fastest") && (
                        <>{tr("Shortest total time including waits.")} </>
                      )}
                      {labels.includes("Cheapest") && (
                        <>{tr("Lowest known fare.")} </>
                      )}
                      {labels.includes("Most Reliable") && (
                        <>{tr("Highest minimum ride score.")} </>
                      )}
                    </p>
                  )}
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
