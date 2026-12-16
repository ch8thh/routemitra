import { transit } from "./transit.ts";
export const browserPlanner = import.meta.env.VITE_PLANNER === "browser";
import { useState, useEffect } from "react";
import { ist, type Route, type Point } from "../shared/core.ts";
export async function api(k: string, b: unknown = {}) {
  if (browserPlanner && (k === "search" || k === "plan")) return transit(k, b);
  const res = await fetch("/api/" + k, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(b),
    signal: AbortSignal.timeout(k === "observations" ? 3000 : 18000),
  });
  if (!res.ok)
    throw Error(
      (await res.json().catch(() => null))?.message ||
        "Service busy. Try again later.",
    );
  return res.json();
}
export const time = (ms: number) => ist(ms).replace("T", " ") + " IST";
export function Choice({ label, value, items, set }: any) {
  return (
    <label>
      {label}
      <select value={value} onChange={(e) => set(e.target.value)}>
        {items.map((s: string) => (
          <option key={s}>{s}</option>
        ))}
      </select>
    </label>
  );
}
export function Tips({ campus, r, user, mod }: any) {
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
    (r?.legs.some((l: any) =>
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
    <section>
      <h2>{campus} community tips</h2>
      <p>Rider advice · unverified</p>
      {user && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await write("tip", { campus, topic, body, id });
            I(undefined);
            B("");
          }}
        >
          <label>
            Campus, line or stop
            <input value={topic} onChange={(e) => T(e.target.value)} />
          </label>
          <textarea
            aria-label="Advice"
            placeholder="Where should students wait?"
            value={body}
            onChange={(e) => B(e.target.value)}
          />
          <button>{id ? "Save edit" : "Post tip"}</button>
        </form>
      )}
      {!list.length && (
        <p>{unavailable ? "Community tips unavailable." : "No tips yet."}</p>
      )}
      {[...list]
        .sort((a, b) => relevance(b) - relevance(a))
        .map((t) => (
          <article key={t.id}>
            <b>{t.topic}</b> · {time(t.at)}
            <p>{t.body}</p>
            {t.votes} votes{" "}
            {user && (
              <div className="row">
                <button
                  onClick={() => write("vote", { id: t.id, undo: t.voted })}
                >
                  {t.voted ? "Undo vote" : "Upvote"}
                </button>
                <button
                  onClick={async () => {
                    await write("flag", { id: t.id });
                    alert("Reported");
                  }}
                >
                  Report
                </button>
                {!!t.mine && (
                  <>
                    <button
                      onClick={() => {
                        I(t.id);
                        T(t.topic);
                        B(t.body);
                      }}
                    >
                      Edit
                    </button>
                    <button onClick={() => write("delete", { id: t.id })}>
                      Delete
                    </button>
                  </>
                )}
                {mod && (
                  <button
                    onClick={() =>
                      write("moderate", { id: t.id, hidden: !t.hidden })
                    }
                  >
                    {t.flags} reports · {t.hidden ? "Restore" : "Hide"}
                  </button>
                )}
              </div>
            )}
          </article>
        ))}
    </section>
  );
}
export function Spending({ rows, seed, refresh }: any) {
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
  const projected = (total(kind) / count) * +days * +rides;
  return (
    <section>
      <h2>Spending · ₹{total().toFixed(2)}</h2>
      <input
        aria-label="Month"
        type="month"
        value={month}
        onChange={(e) => M(e.target.value)}
      />
      <p>
        {["Bus", "Metro", "Auto", "Walk", "Mixed"]
          .map((m) => m + " ₹" + total(m).toFixed(2))
          .join(" · ")}
      </p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          await api("expense", {
            id,
            day,
            mode,
            paise: Math.round(+price * 100),
          });
          I(undefined);
          P("");
          M(day.slice(0, 7));
          refresh();
        }}
      >
        <input
          aria-label="Date paid"
          required
          type="date"
          value={day}
          onChange={(e) => D(e.target.value)}
        />
        <div className="row">
          <Choice
            label="Mode"
            items={["Mixed", "Bus", "Metro", "Auto", "Walk"]}
            value={mode}
            set={S}
          />
          <label>
            Actual ₹ paid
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
        <button>{id ? "Update expense" : "Confirm expense"}</button>
      </form>
      {entries.map((e: any) => (
        <div className="row" key={e.id}>
          {e.day} {e.mode} ₹{e.paise / 100}
          <button
            onClick={() => {
              D(e.day);
              S(e.mode);
              P(String(e.paise / 100));
              I(e.id);
            }}
          >
            Edit
          </button>
          <button
            onClick={async () => {
              await api("remove", e);
              refresh();
            }}
          >
            Delete
          </button>
        </div>
      ))}
      <h3>Monthly pass comparison</h3>
      <p>
        Current prices and student eligibility unverified. Enter your eligible
        monthly cost. Each single-mode entry counts as one ride.
      </p>
      <Choice label="Compare" items={["Bus", "Metro"]} value={kind} set={K} />
      {[
        ["Your pass or card ₹", pass, A],
        ["Days", days, N],
        ["Trips per day", rides, R],
      ].map(([label, value, set]: any) => (
        <label key={label}>
          {label}
          <input
            type="number"
            min="1"
            value={value}
            onChange={(e) => set(e.target.value)}
          />
        </label>
      ))}
      {count && +pass > 0 && +days > 0 && +rides > 0 ? (
        <p>
          Per trip plan ₹{projected.toFixed(2)} total · pass difference ₹
          {(projected - +pass).toFixed(2)} saved
        </p>
      ) : (
        <p>Log rides and enter a price to compare.</p>
      )}
    </section>
  );
}
export function Shared({ token }: { token: string }) {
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
      <h1>Shared trip</h1>
      {data ? (
        <>
          <h2>{data.status}</h2>
          {time(data.at)}
          <p>
            {data.location
              ? data.location +
                " · " +
                time(data.located) +
                (Date.now() - data.located > 90000
                  ? " · updates interrupted"
                  : "")
              : "No location shared"}
          </p>
          Expires {time(data.expires)}
        </>
      ) : data === null ? (
        "Expired, revoked or unavailable"
      ) : (
        "Checking…"
      )}
    </section>
  );
}
export function Trip({
  trip,
  r,
  refresh,
}: {
  trip: any;
  r?: Route;
  refresh: () => void;
}) {
  const [step, S] = useState(0),
    [gps, G] = useState(false),
    [publish, P] = useState(false),
    [link, L] = useState(""),
    [notice, N] = useState("");
  const leg = r?.legs[step],
    target = leg?.path.at(-1);
  async function act(k: string) {
    const res = await api(k, { id: trip.id });
    if (k === "share") P(false);
    if (k === "share") L(location.origin + "/#" + res.token);
    if (k === "revoke") {
      L("");
      P(false);
    }
    refresh();
  }
  useEffect(() => {
    if (!gps) return;
    N("");
    function deny() {
      G(false);
      P(false);
      N("Location unavailable. Advance manually.");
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
          target &&
          Math.hypot(p[0] - target[0], p[1] - target[1]) * 111000 < 350
        )
          N("Within about 350 m. Prepare for " + (leg?.to || "the next step"));
        if (publish && Date.now() - last > 15000) {
          last = Date.now();
          void api("locate", { id: trip.id, p })
            .then(() => refresh())
            .catch(() => {
              P(false);
              N("Sharing interrupted");
            });
        }
      },
      deny,
      { enableHighAccuracy: true },
    );
    return () => navigator.geolocation.clearWatch(watch);
  }, [gps, publish, step, trip.id, target]);
  return (
    <section>
      <h2>{trip.status}</h2>
      {!leg && (
        <p>
          Route steps unavailable after reload. Return to Plan to restart
          navigation.
        </p>
      )}
      {leg && (
        <>
          <strong>
            {leg.mode} · {leg.line} → {leg.to || "end of step"}
          </strong>
          <p>
            Next connection ·{" "}
            {r?.legs.slice(step + 1).find((l) => l.mode !== "Walk")?.from ||
              "None"}
          </p>
          <button disabled={!step} onClick={() => S(step - 1)}>
            Previous
          </button>
          <button disabled={!r?.legs[step + 1]} onClick={() => S(step + 1)}>
            Next step
          </button>
          <button
            onClick={() => {
              G(!gps);
              P(false);
            }}
          >
            {gps ? "Stop GPS" : "Near-stop alerts"}
          </button>
        </>
      )}
      <p role="alert">{notice}</p>
      <p>
        Anyone with the link sees status and check-in time for two hours. Exact
        coordinates only if enabled. Keep this view open for updates.
      </p>
      <div className="row">
        <button onClick={() => act("share")}>Create private link</button>
        <button onClick={() => act("check")}>Check in</button>
      </div>
      {trip.expires > Date.now() && (
        <>
          {link && (
            <input
              aria-label="Copy private link"
              readOnly
              value={link}
              onFocus={(e) => e.target.select()}
            />
          )}
          <button disabled={!gps} onClick={() => P(!publish)}>
            {publish ? "Stop GPS updates" : "Share GPS too"}
          </button>
          <button onClick={() => act("revoke")}>Revoke link</button>
          <p>
            {trip.located ? "Last sent " + time(trip.located) : "No GPS sent"}
          </p>
        </>
      )}
      <button onClick={() => act("arrive")}>Mark arrived & revoke</button>
      <button onClick={() => act("end")}>End trip</button>
    </section>
  );
}
