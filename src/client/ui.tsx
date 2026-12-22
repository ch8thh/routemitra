import { tr, Language, useLanguage } from "./language.tsx";
import { transit } from "./transit.ts";
export const browserPlanner = import.meta.env.VITE_PLANNER === "browser";
import { useRef, useState, useEffect } from "react";
import {
  distance,
  savings,
  nearbyAlert,
  spending,
  type Leg,
  ist,
  type Route,
  type Point,
} from "../shared/core.ts";
export async function api(k: string, b: unknown = {}) {
  if (browserPlanner && (k === "search" || k === "plan" || k === "service"))
    return transit(k, b);
  const res = await fetch("/api/" + k, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(b),
    signal: AbortSignal.timeout(
      k === "observations" || k === "rankings" || k === "alerts" ? 3000 : 18000,
    ),
  });
  if (!res.ok)
    throw Error(
      (await res.json().catch(() => null))?.message ||
        tr("Service busy. Try again later."),
    );
  return res.json();
}
export const time = (ms: number) => ist(ms).replace("T", " ") + " IST";
export function Choice({ label, value, items, set }: any) {
  return (
    <label>
      {tr(label)}
      <select value={value} onChange={(e) => set(e.target.value)}>
        {items.map((s: string) => (
          <option key={s} value={s}>
            {tr(s)}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Tips({ campus, r, user, mod }: any) {
  const [filter, F] = useState(""),
    [sort, O] = useState("Recommended"),
    [context, C] = useState("");
  const topics: [string, string][] = (r?.legs ?? []).flatMap((l: Leg) =>
    l.tracking
      ? [
          ["route:" + l.tracking.route, l.line],
          ["stop:" + l.tracking.from, l.from],
          ["stop:" + l.tracking.to, l.to],
        ]
      : [],
  );
  const [list, set] = useState<any[]>([]),
    [topic, T] = useState("Campus"),
    [body, B] = useState(""),
    [id, I] = useState<number>();
  const [unavailable, outage] = useState(false);
  async function refresh() {
    try {
      set(await api("tips", { campus }));
      outage(false);
    } catch {
      set([]);
      outage(true);
    }
  }
  useEffect(() => {
    void refresh();
  }, [campus]);
  async function write(k: string, b: any) {
    await api(k, b);
    await refresh();
  }
  const relevance = (t: any) =>
    (topics.some(([key]) => key === t.context) ||
    r?.legs.some((l: any) =>
      [l.line, l.from, l.to].some(
        (s) => s?.toLowerCase() === t.topic.toLowerCase(),
      ),
    )
      ? 100
      : t.topic === "Campus"
        ? 20
        : 0) +
    t.votes +
    (t.at - Date.now()) / 86400000;
  return (
    <section className="tips-section">
      <h2>
        {campus} {tr("community tips")}
      </h2>
      <p className="section-note">
        {tr("Advice is unverified. Badges describe the author only.")}
      </p>
      {user && (
        <details className="tip-compose" open={id != null}>
          <summary>{id ? tr("Edit tip") : tr("Post a tip")}</summary>
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await write("tip", { campus, topic, body, id, context });
              I(undefined);
              B("");
            }}
          >
            <label>
              {tr("Campus, gate, transfer, line or stop")}
              <input
                value={topic}
                onChange={(e) => {
                  T(e.target.value);
                  C("");
                }}
              />
            </label>
            {topics.length > 0 && (
              <div className="row tag-picker">
                {topics.map(([key, name], i) => (
                  <button
                    type="button"
                    aria-pressed={context === key}
                    key={i}
                    onClick={() => {
                      T(name);
                      C(key);
                    }}
                  >
                    {name}
                  </button>
                ))}
              </div>
            )}
            <textarea
              aria-label={tr("Advice")}
              placeholder={tr("Where should students wait?")}
              value={body}
              onChange={(e) => B(e.target.value)}
            />
            <button className="primary">
              {id ? tr("Save edit") : tr("Post tip")}
            </button>
          </form>
        </details>
      )}
      {list.length > 0 && (
        <div className="row community-filters">
          <label>
            {tr("Filter tips")}
            <input
              type="search"
              value={filter}
              onChange={(e) => F(e.target.value)}
            />
          </label>
          <Choice
            label={tr("Sort tips")}
            value={sort}
            set={O}
            items={["Recommended", "Newest", "Most votes"]}
          />
        </div>
      )}
      {!list.length && (
        <div className="empty-state">
          <p>
            {unavailable
              ? tr("Community tips unavailable.")
              : tr("No tips yet.")}
          </p>
        </div>
      )}
      {[...list]
        .filter((t) =>
          (t.topic + " " + t.body).toLowerCase().includes(filter.toLowerCase()),
        )
        .sort((a, b) =>
          sort === "Newest"
            ? b.at - a.at
            : sort === "Most votes"
              ? b.votes - a.votes
              : relevance(b) - relevance(a),
        )
        .map((t) => (
          <article key={t.id}>
            <Author data={t.author} />
            <b>{t.topic}</b> · {time(t.at)}
            <p>{t.body}</p>
            {t.votes} {tr("votes")}{" "}
            {user && (
              <div className="row">
                <button
                  onClick={() => write("vote", { id: t.id, undo: t.voted })}
                >
                  {t.voted ? tr("Undo vote") : tr("Upvote")}
                </button>
                <button
                  onClick={async () => {
                    await write("flag", { id: t.id });
                    alert(tr("Reported"));
                  }}
                >
                  {tr("Report")}
                </button>
                {!!t.mine && (
                  <>
                    <button
                      onClick={() => {
                        I(t.id);
                        C(t.context ?? "");
                        T(t.topic);
                        B(t.body);
                      }}
                    >
                      {tr("Edit")}
                    </button>
                    <button onClick={() => write("delete", { id: t.id })}>
                      {tr("Delete")}
                    </button>
                  </>
                )}
                {mod && (
                  <button
                    onClick={() =>
                      write("moderate", { id: t.id, hidden: !t.hidden })
                    }
                  >
                    {t.flags} {tr("reports ·")}{" "}
                    {t.hidden ? tr("Restore") : tr("Hide")}
                  </button>
                )}
              </div>
            )}
          </article>
        ))}
    </section>
  );
}
function Author({ data }: { data?: string }) {
  const a = data && JSON.parse(data);
  return (
    <p>
      {a && (
        <>
          {a.name} {tr("· MSRIT ·")} {a.branch} {tr("· Year")} {a.year}{" "}
          {a.graduation} ·{" "}
        </>
      )}
      {a?.verified
        ? tr("Verified senior")
        : a?.year >= 2
          ? tr("Self-declared senior")
          : tr("Community")}
    </p>
  );
}
export function Spending({
  rows,
  seed,
  refresh,
  budget,
  journey,
  clearJourney,
}: any) {
  const week = spending(rows);
  const [linked, link] = useState(journey);
  const rupees = (n: number) => "₹" + (n / 100).toFixed(2);
  const [day, D] = useState(ist().slice(0, 10)),
    [month, M] = useState(day.slice(0, 7)),
    [price, P] = useState(String(seed ?? "")),
    [mode, S] = useState("Mixed"),
    [id, I] = useState<number>(),
    [pass, A] = useState(""),
    [days, N] = useState("22"),
    [rides, R] = useState("2"),
    [kind, K] = useState("Bus");
  const entries = rows.filter((e: any) => e.day.startsWith(month));
  const total = (m?: string) =>
    entries.reduce(
      (s: number, e: any) => s + (!m || e.mode === m ? e.paise : 0),
      0,
    ) / 100;
  const count = entries.filter((e: any) => e.mode === kind).length;
  const plan = savings(
    Math.round(total(kind) * 100),
    count,
    Math.round(+pass * 100),
    +days,
    +rides,
    kind === "Metro",
  );
  return (
    <section id="expenses">
      <h2>
        {tr("This week ·")} {rupees(week.total)}
      </h2>
      {week.previous != null && (
        <p>
          {tr("Previous week ·")} {rupees(week.previous)} · Δ{" "}
          {rupees(week.total - week.previous)}
        </p>
      )}
      <div className="week">
        {week.daily.map((v, i) => (
          <div key={i}>
            <small>{rupees(v)}</small>
            <i style={{ height: (80 * v) / Math.max(1, ...week.daily) }} />
            {tr(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"][i])}
          </div>
        ))}
      </div>
      <h2>
        {tr("Spending · ₹")}
        {total().toFixed(2)}
      </h2>
      {budget > 0 ? (
        <>
          <progress
            aria-label={tr("Monthly budget")}
            max={budget}
            value={total() * 100}
          />
          <p>
            {total() * 100 >= budget
              ? tr("Budget reached")
              : total() * 100 >= budget * 0.8
                ? tr("Approaching budget")
                : tr("Remaining budget")}{" "}
            · {rupees(Math.abs(budget - total() * 100))}{" "}
            {total() * 100 > budget ? tr("over") : ""} / {rupees(budget)}
          </p>
        </>
      ) : (
        <p>{tr("Set a monthly budget in Profile.")}</p>
      )}
      <details>
        <summary>{tr("Monthly history")}</summary>
        {Object.keys(week.months)
          .sort()
          .reverse()
          .map((m) => (
            <button key={m} onClick={() => M(m)}>
              {m} · {rupees(week.months[m])}
            </button>
          ))}
      </details>
      {!entries.length && <p>{tr("No expenses logged this month.")}</p>}
      <input
        aria-label={tr("Month")}
        type="month"
        value={month}
        onChange={(e) => M(e.target.value)}
      />
      <p>
        {["Bus", "Metro", "Auto", "Walk", "Mixed"]
          .map((m) => tr(m) + " ₹" + total(m).toFixed(2))
          .join(" · ")}
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          await api("expense", {
            journey: linked,
            id,
            day,
            mode,
            paise: Math.round(+price * 100),
          });
          link(undefined);
          clearJourney();
          I(undefined);
          P("");
          M(day.slice(0, 7));
          refresh();
        }}
      >
        {linked && (
          <p>
            {tr(
              "Completed trip · Confirm or edit the actual fare before saving.",
            )}
            <button
              type="button"
              onClick={() => {
                link(undefined);
                clearJourney();
                P("");
              }}
            >
              {tr("Skip")}
            </button>
          </p>
        )}
        <input
          aria-label={tr("Date paid")}
          required
          type="date"
          value={day}
          onChange={(e) => D(e.target.value)}
        />
        <div className="row">
          <Choice
            label={tr("Mode")}
            items={["Mixed", "Bus", "Metro", "Auto", "Walk"]}
            value={mode}
            set={S}
          />
          <label>
            {tr("Actual ₹ paid")}
            <input
              required
              type="number"
              min="0"
              step=".01"
              value={price}
              onChange={(e) => P(e.target.value)}
            />
          </label>
        </div>
        <button>{id ? tr("Update expense") : tr("Confirm expense")}</button>
      </form>
      {entries.map((e: any) => (
        <div className="row" key={e.id}>
          {e.day} {tr(e.mode)} ₹{e.paise / 100}
          <button
            onClick={() => {
              link(undefined);
              clearJourney();
              D(e.day);
              S(e.mode);
              P(String(e.paise / 100));
              I(e.id);
            }}
          >
            {tr("Edit")}
          </button>
          <button
            onClick={async () => {
              await api("remove", e);
              refresh();
            }}
          >
            {tr("Delete")}
          </button>
        </div>
      ))}
      <h3>{tr("Monthly pass comparison")}</h3>
      <p>
        {tr(
          "Current prices and student eligibility unverified. Enter your eligible monthly bus pass cost or discounted metro fare per ride. Metro cards are pay per trip. Each single-mode entry counts as one ride.",
        )}
      </p>
      <Choice
        label={tr("Compare")}
        items={["Bus", "Metro"]}
        value={kind}
        set={(v: string) => {
          K(v);
          A("");
        }}
      />
      {[
        [
          kind === "Metro"
            ? tr("Discounted metro fare per ride ₹")
            : tr("Your pass or card ₹"),
          pass,
          A,
        ],
        [tr("Days"), days, N],
        [tr("Trips per day"), rides, R],
      ].map(([label, value, set]: any) => (
        <label key={tr(label)}>
          {tr(label)}
          <input
            type="number"
            min={set === A ? ".01" : "1"}
            step={set === A ? ".01" : "1"}
            max={set === A ? 100000 : set === N ? 31 : 50}
            value={value}
            onChange={(e) => set(e.target.value)}
          />
        </label>
      ))}
      {plan ? (
        <p>
          {tr("Average ride ₹")}
          {(total(kind) / count).toFixed(2)} {tr("· projected ₹")}
          {(plan.projected / 100).toFixed(2)} ·{" "}
          {plan.saved > 0 ? (
            <>
              {tr("Consider this option · ₹")}
              {(plan.saved / 100).toFixed(2)} {tr("saved")}
            </>
          ) : (
            tr("No projected savings")
          )}
        </p>
      ) : (
        <p>{tr("Log rides and enter a price to compare.")}</p>
      )}
    </section>
  );
}
export function Shared({ token }: { token: string }) {
  useLanguage();
  const [data, set] = useState<any>();
  useEffect(() => {
    const poll = () =>
      api("shared", { token })
        .then(set)
        .catch(() => set(null));
    void poll();
    const t = setInterval(poll, 15000);
    return () => clearInterval(t);
  }, [token]);
  return (
    <section>
      <Language />
      <h1>{tr("Shared trip")}</h1>
      {data ? (
        <>
          <h2>{tr(data.status)}</h2>
          {tr("Last status update ·")} {time(data.at)}
          {data.eta && (
            <p>
              {tr("Estimated arrival ·")} {time(data.eta)}
            </p>
          )}
          <p>
            {data.location
              ? data.location +
                " · " +
                time(data.located) +
                (Date.now() - data.located > 90000
                  ? tr(" · updates interrupted")
                  : "")
              : tr("No location shared")}
          </p>
          {tr("Expires")} {time(data.expires)}
        </>
      ) : data === null ? (
        tr("Expired, revoked or unavailable")
      ) : (
        tr("Checking…")
      )}
    </section>
  );
}
export function Trip({
  trip,
  owner,
  report,
  complete,
  r,
  refresh,
}: {
  trip: any;
  owner: number;
  report: (l: Leg) => void;
  complete: (id: number, arrived: boolean) => void;
  r?: Route;
  refresh: () => void;
}) {
  const key = "rm-trip-" + owner;
  function read() {
    try {
      const saved = JSON.parse(localStorage.getItem(key) || "null");
      return saved?.id === trip.id ? saved : undefined;
    } catch {
      return;
    }
  }
  const alerted = useRef(new Set<number>(read()?.alerted ?? []));
  function persist(step: number) {
    try {
      const data = read();
      if (data)
        localStorage.setItem(
          key,
          JSON.stringify({ ...data, step, alerted: [...alerted.current] }),
        );
    } catch {}
  }
  const [step, S] = useState<number>(() => read()?.step ?? 0),
    [gps, G] = useState(false),
    [publish, P] = useState<string | false>(false),
    [link, L] = useState(""),
    [notice, N] = useState("");
  const leg = r?.legs[step],
    target = leg?.alighting ?? leg?.path.at(-1);
  const [meters, setMeters] = useState<number>();
  useEffect(() => {
    persist(step);
    setMeters(undefined);
    N("");
  }, [step]);
  useEffect(() => {
    if (!trip.expires) return;
    const t = setTimeout(
      () => {
        P(false);
        L("");
        refresh();
      },
      Math.max(0, trip.expires - Date.now()),
    );
    return () => clearTimeout(t);
  }, [trip.expires]);
  function stopPublishing() {
    if (publish) void api("unlocate", { id: trip.id });
    P(false);
  }
  async function act(k: string) {
    const res = await api(k, { id: trip.id });
    if (k === "share") P(false);
    if (k === "share") L(location.origin + "/#" + res.token);
    if (k === "revoke") {
      L("");
      P(false);
    }
    if (k === "end" || k === "arrive") {
      G(false);
      P(false);
      if (k === "arrive" && r) {
        try {
          const storeKey = "rm-arrived-" + owner;
          const prev = JSON.parse(localStorage.getItem(storeKey) || "{}");
          prev[trip.id] = {
            id: trip.id,
            route: r,
            at: Date.now(),
          };
          const trimmed = Object.fromEntries(
            Object.entries(prev).slice(-10),
          );
          localStorage.setItem(storeKey, JSON.stringify(trimmed));
        } catch {}
      }
      try {
        localStorage.removeItem(key);
      } catch {}
    }
    await refresh();
    if (k === "arrive" || k === "end") complete(trip.id, k === "arrive");
  }
  useEffect(() => {
    if (!gps) return;
    let active = true;
    function deny() {
      G(false);
      stopPublishing();
      N(tr("Location unavailable. Advance manually."));
    }
    if (!navigator.geolocation) {
      deny();
      return;
    }
    let last = 0;
    const watch = navigator.geolocation.watchPosition(
      (pos) => {
        const p: Point = [pos.coords.latitude, pos.coords.longitude];
        if (
          !active ||
          Date.now() - pos.timestamp > 30000 ||
          pos.coords.accuracy > 80
        )
          return;
        if (target) {
          const d = distance(p, target);
          setMeters(Math.round(d));
          const alert = nearbyAlert(r!.legs, step, d, pos.coords.accuracy);
          if (alert && !alerted.current.has(step)) {
            alerted.current.add(step);
            persist(step);
            N(tr("Within about 350 m. ") + tr(alert) + " · " + leg?.to);
          }
        }
        if (publish && trip.expires > Date.now() && Date.now() - last > 15000) {
          last = Date.now();
          void api("locate", { id: trip.id, p, key: publish })
            .then(() => refresh())
            .catch(() => {
              P(false);
              N(tr("Sharing interrupted"));
            });
        }
      },
      deny,
      { enableHighAccuracy: true },
    );
    return () => {
      active = false;
      navigator.geolocation.clearWatch(watch);
    };
  }, [gps, publish, step, trip.id, trip.expires, target]);
  return (
    <section>
      <h2>{tr(trip.status)}</h2>
      {!leg && (
        <p>
          {tr(
            "Route steps unavailable on this device. Return to Plan to restart navigation.",
          )}
        </p>
      )}
      {leg && (
        <>
          <p>
            {step + 1} / {r?.legs.length} · {leg.from} · {leg.head}
          </p>
          <strong>
            {tr(leg.mode)} · {leg.line} → {leg.to || tr("end of step")}
          </strong>
          <p>
            {tr("Next connection ·")}{" "}
            {r?.legs.slice(step + 1).find((l) => l.mode !== "Walk")?.from ||
              tr("None")}
          </p>
          {meters != null && gps && (
            <p>
              {meters} {tr("m")}
            </p>
          )}
          {leg.mode === "Bus" && (
            <button onClick={() => report(leg)}>{tr("Report bus")}</button>
          )}
          <div className="step-controls">
            <button disabled={!step} onClick={() => S(step - 1)}>
              {tr("Previous")}
            </button>
            <button
              className="primary"
              disabled={!r?.legs[step + 1]}
              onClick={() => S(step + 1)}
            >
              {tr("Next step")}
            </button>
          </div>
          <ol>
            {r?.legs.slice(step + 1).map((l, i) => (
              <li key={i}>
                {tr(l.mode)} · {l.line} → {l.to}
              </li>
            ))}
          </ol>
          <button
            onClick={() => {
              G(!gps);
              stopPublishing();
            }}
          >
            {gps ? tr("Stop GPS") : tr("Near-stop alerts")}
          </button>
        </>
      )}
      <p role="alert">{tr(notice)}</p>
      <h2 id="share">{tr("Share trip")}</h2>
      <p>
        {tr(
          "Alerts require this tab to stay active. Suspended browsers may stop GPS. RouteMitra cannot provide emergency help.",
        )}
      </p>
      <p>
        {tr(
          "Anyone with the link sees status and check-in time for two hours. Exact coordinates only if enabled. Keep this view open for updates.",
        )}
      </p>
      <div className="row">
        <button className="primary" onClick={() => act("share")}>
          {tr("Create private link")}
        </button>
        <button onClick={() => act("check")}>{tr("Check in")}</button>
      </div>
      {trip.expires > Date.now() && (
        <>
          {link && (
            <input
              aria-label={tr("Copy private link")}
              readOnly
              value={link}
              onFocus={(e) => e.target.select()}
            />
          )}
          {link && (
            <>
              {navigator.clipboard && (
                <button
                  onClick={async () => {
                    await navigator.clipboard.writeText(link);
                    N(tr("Link copied"));
                  }}
                >
                  {tr("Copy link")}
                </button>
              )}
              {typeof navigator.share === "function" && (
                <button
                  onClick={() =>
                    navigator
                      .share({ url: link })
                      .catch(() => N(tr("Share cancelled")))
                  }
                >
                  {tr("Share via apps")}
                </button>
              )}
            </>
          )}
          <button
            disabled={!gps}
            onClick={async () => {
              if (publish) stopPublishing();
              else P((await api("publish", { id: trip.id })).key);
            }}
          >
            {publish ? tr("Stop GPS updates") : tr("Share GPS too")}
          </button>
          <button onClick={() => act("revoke")}>{tr("Revoke link")}</button>
          <p>
            {trip.located
              ? tr("Last sent ") + time(trip.located)
              : tr("No GPS sent")}
          </p>
        </>
      )}
      <button onClick={() => act("arrive")}>
        {tr("Mark arrived & revoke")}
      </button>
      <button onClick={() => act("end")}>{tr("End trip")}</button>
    </section>
  );
}
