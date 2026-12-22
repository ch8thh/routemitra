import { tr } from "./language.tsx";
import { useEffect, useState } from "react";
import { api, Choice, time } from "./ui.tsx";
import {
  campuses,
  distance,
  nextClass,
  type Leg,
  type Route,
} from "../shared/core.ts";
export const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export function Settings({
  profile: p,
  mod,
  refresh,
  language,
  standalone,
}: any) {
  const [saved, set] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reviews, list] = useState<any[]>([]);
  const load = () =>
    api("reviews")
      .then(list)
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  const content = (
    <>
      {language}
      <form
        key={JSON.stringify(p ?? null)}
        onChange={() => {
          set(false);
          setError("");
        }}
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          const f = new FormData(e.currentTarget);
          const name = String(f.get("name") ?? "").trim();
          const branch = String(f.get("branch") ?? "").trim();
          const selectedModes = f.getAll("modes");
          if (!name || !branch)
            return setError(tr("Display name and branch are required."));
          if (!selectedModes.length)
            return setError(tr("Choose at least one preferred mode."));
          setBusy(true);
          setError("");
          set(false);
          try {
            await api("profile", {
              name,
              branch,
              year: Number(f.get("year")),
              graduation: Number(f.get("graduation")) || undefined,
              publish: f.has("publish"),
              review: f.has("review"),
              modes: selectedModes,
              budget: f.get("budget")
                ? Math.round(Number(f.get("budget")) * 100)
                : undefined,
              classes: days.map((d) => f.get(d)),
              buffer: Number(f.get("buffer")),
              evening: f.get("evening"),
            });
            await refresh();
            set(true);
          } catch (err) {
            setError(
              err instanceof Error
                ? err.message
                : tr("Could not save preferences. Please try again."),
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <p>
          {tr(
            "MSRIT · Name and academic year are required before submitting route feedback. Saved home stays private.",
          )}
        </p>
        <label>
          {tr("Display name")}
          <input name="name" maxLength={60} defaultValue={p?.name} required />
        </label>
        <label>
          {tr("Branch")}
          <input
            name="branch"
            maxLength={80}
            defaultValue={p?.branch}
            required
          />
        </label>
        <div className="row">
          <label>
            {tr("Academic year")}
            <input
              name="year"
              type="number"
              min="1"
              max="5"
              required
              defaultValue={p?.year}
            />
          </label>
          <label>
            {tr("Graduation year (optional)")}
            <input
              name="graduation"
              type="number"
              min="2000"
              max="2100"
              defaultValue={p?.graduation}
            />
          </label>
        </div>
        <label>
          <input type="checkbox" name="publish" defaultChecked={p?.publish} />{" "}
          {tr("Show my student profile on public tips")}
        </label>
        <label>
          <input type="checkbox" name="review" defaultChecked={p?.review} />{" "}
          {tr("Request senior review by a moderator (year 2+)")}
        </label>
        <h3>{tr("Preferred modes")}</h3>
        <div className="row">
          {["Bus", "Metro", "Walk", "Auto"].map((m) => (
            <label key={m}>
              <input
                name="modes"
                value={m}
                type="checkbox"
                defaultChecked={p ? p.modes.includes(m) : m !== "Auto"}
              />
              {tr(m)}
            </label>
          ))}
        </div>
        <label>
          {tr("Monthly budget ₹ (optional)")}
          <input
            name="budget"
            type="number"
            min="1"
            step=".01"
            defaultValue={p?.budget ? p.budget / 100 : ""}
          />
        </label>
        <h3>{tr("First class by day · IST")}</h3>
        <div className="row">
          {days.map((d, i) => (
            <label key={d}>
              {tr(d)}
              <input name={d} type="time" defaultValue={p?.classes[i]} />
            </label>
          ))}
        </div>
        <div className="row">
          <label>
            {tr("Buffer in minutes")}
            <input
              name="buffer"
              type="number"
              min="0"
              max="180"
              required
              defaultValue={p?.buffer ?? 15}
            />
          </label>
          <label>
            {tr("Evening reminder IST")}
            <input
              type="time"
              name="evening"
              required
              defaultValue={p?.evening ?? "20:00"}
            />
          </label>
        </div>
        {error && (
          <p className="error" role="alert">
            {tr(error)}
          </p>
        )}
        <button className="primary" disabled={busy}>
          {busy ? tr("Saving…") : tr("Save preferences")}
        </button>
        {saved && <p role="status">{tr("Preferences saved")}</p>}
      </form>
      {mod && (
        <>
          <button onClick={load}>{tr("Review senior requests")}</button>
          {reviews.map((v) => (
            <p key={v.id}>
              {v.id} · {v.name} · {v.branch} · {v.year}
              <button
                onClick={async () => {
                  if (
                    !v.verified &&
                    !confirm(
                      tr(
                        "Have you privately checked this account and current academic year?",
                      ),
                    )
                  )
                    return;
                  await api("verify", { ...v, approve: !v.verified });
                  await load();
                }}
              >
                {v.verified ? tr("Revoke verification") : tr("Verify senior")}
              </button>
            </p>
          ))}
        </>
      )}
    </>
  );
  if (standalone)
    return (
      <section className="profile-settings">
        <h2>{tr("Student settings")}</h2>
        {content}
      </section>
    );
  return (
    <details open={!p}>
      <summary>{tr("Student settings")}</summary>
      {content}
    </details>
  );
}
export function ClassPlan({ me }: any) {
  const [leave, set] = useState<number>();
  const [now, tick] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => tick(Date.now()), 60000);
    return () => clearInterval(id);
  }, []);
  const p = me.profile,
    at = nextClass(p?.classes ?? [], now);
  useEffect(() => {
    let current = true;
    set(undefined);
    if (at && me.pref) {
      const a = JSON.parse(me.pref.home),
        time = at - p.buffer * 60000;
      if (a.p && time > Date.now())
        api("plan", {
          a,
          c: campuses.find((x) => x.name === me.pref.campus) ?? campuses[0],
          time,
          when: "Arrive by",
          order: "Quickest",
          modes: p.modes,
          auto: false,
        })
          .then((routes: Route[]) => {
            const best = routes
              .filter(
                (r) =>
                  r.end <= time &&
                  r.legs.every((l) => p.modes.includes(l.mode)),
              )
              .sort((a, b) => b.start - a.start)[0];
            if (current) set(best?.start);
          })
          .catch(() => {});
    }
    return () => {
      current = false;
    };
  }, [at, me.pref?.home, JSON.stringify(p)]);
  return at ? (
    <p>
      {tr("Next class ·")} {time(at)}
      <br />
      {leave && leave > now ? (
        <>
          {tr("Leave by")} {time(leave)} {tr("· scheduled estimate with")}{" "}
          {p.buffer} {tr("min buffer")}
        </>
      ) : (
        tr("No upcoming departure found. Check your saved start and timetable.")
      )}
    </p>
  ) : (
    <p>
      {tr("Set class times in Profile for departure suggestions.")}
    </p>
  );
}
export function Reports({
  editing,
  reference,
  scheduled,
  service,
  change,
  leg,
  ev,
  update,
  user,
}: any) {
  const [kind, K] = useState("Arrived"),
    [delay, D] = useState(""),
    [notice, N] = useState(""),
    [nearby, L] = useState(false);
  const key = JSON.stringify(service);
  useEffect(() => {
    L(false);
    N("");
  }, [key, leg]);
  const [busy, B] = useState(false);
  return (
    <section id="reports" className={editing ? undefined : "community-card"}>
      {!editing && <h2>{tr("Report bus")}</h2>}
      <p className="section-note">
        {tr(
          "Use this for one specific bus number. Bus route = number on the front, Direction = destination board, Stop = where you board. For accidents or traffic at a junction like BEL Circle, use Road & area alerts above.",
        )}
      </p>
      <div className="report-fields">
        {service.map((s: string, i: number) => (
          <label key={i}>
            {tr(["Bus route", "Direction", "Stop"][i])}
            <input
              disabled={busy}
              maxLength={160}
              placeholder={tr(
                [
                  "e.g. 500D or 276",
                  "e.g. Yeshwanthpur or Majestic",
                  "e.g. BEL Circle",
                ][i],
              )}
              value={s}
              onChange={(e) =>
                change(
                  service.map((v: string, j: number) =>
                    i === j ? e.target.value : v,
                  ),
                )
              }
            />
          </label>
        ))}
      </div>
      {!editing &&
        (user ? (
          <>
            <Choice
              label={tr("Report type")}
              items={["Arrived", "Delayed", "Crowded", "Skipped stop"]}
              value={kind}
              set={K}
            />
            {kind === "Delayed" && (
              <label>
                {tr("Delay in minutes (optional)")}
                <input
                  type="number"
                  min="1"
                  max="180"
                  value={delay}
                  onChange={(e) => D(e.target.value)}
                />
              </label>
            )}
            <div className="row">
              <button
                className="primary"
                disabled={busy || !service.every((s: string) => s.trim())}
                onClick={async () => {
                  B(true);
                  N("");
                  try {
                    await api("report", {
                      service,
                      kind,
                      delay: kind === "Delayed" && delay ? +delay : undefined,
                      ref: reference,
                      tripId: leg?.trip,
                      nearby,
                    });
                    N(tr("Report sent"));
                    L(false);
                    await update();
                  } catch (err) {
                    N(
                      err instanceof Error
                        ? err.message
                        : tr("Could not send report. Please try again."),
                    );
                  } finally {
                    B(false);
                  }
                }}
              >
                {tr("Send report")}
              </button>
              {leg?.boarding && (
                <button
                  disabled={nearby || busy}
                  onClick={() => {
                    if (!navigator.geolocation)
                      return N(tr("Location unavailable"));
                    B(true);
                    navigator.geolocation.getCurrentPosition(
                      (pos) => {
                        B(false);
                        const ok =
                          pos.coords.accuracy <= 80 &&
                          distance(leg.boarding, [
                            pos.coords.latitude,
                            pos.coords.longitude,
                          ]) <= 200;
                        L(ok);
                        N(
                          ok
                            ? tr("Near stop confirmed on this device")
                            : tr("Unable to confirm this stop"),
                        );
                      },
                      () => {
                        B(false);
                        N(tr("Location unavailable"));
                      },
                      { timeout: 8000 },
                    );
                  }}
                >
                  {tr("Check proximity locally (optional)")}
                </button>
              )}
            </div>
            {notice && <p role="status">{tr(notice)}</p>}
          </>
        ) : (
          <small>{tr("Sign in from Profile to report a bus.")}</small>
        ))}
      {!editing && (scheduled || ev !== undefined) && (
        <div className="report-summary-box">
          {scheduled && <p>{scheduled}</p>}
          <ReportSummary data={ev} />
        </div>
      )}
    </section>
  );
}
export function ReportSummary({ data }: { data?: Leg["community"] }) {
  const recent = data?.reports?.filter((r) => Date.now() - r.at < 3600000);
  return (
    <>
      {data === null ? (
        <p>{tr("No reports available")}</p>
      ) : recent?.length ? (
        recent.map((r, i) => (
          <p key={i}>
            {tr(r.kind)} {r.delay ? r.delay + tr(" min") : ""} · {time(r.at)} ·{" "}
            {Math.floor((Date.now() - r.at) / 60000)} {tr("min ago")}
          </p>
        ))
      ) : (
        <p>{tr("No recent community updates")}</p>
      )}
      {data?.delay &&
        data.delayExpires != null &&
        data.delayExpires > Date.now() && (
          <p>
            {tr("Reported delay ·")} {data.delay} {tr("min ·")}{" "}
            {data.delayRiders} {tr("riders ·")} {tr("Expires in")}{" "}
            {Math.max(1, Math.ceil((data.delayExpires - Date.now()) / 60000))}{" "}
            {tr("min")}
          </p>
        )}
      {data?.wait != null ? (
        <p>
          {tr("Statistical wait ·")} {data.wait} {tr("min ·")}{" "}
          {tr(data.confidence)} · {data.support} {tr("gaps · MAE")} {data.mae}{" "}
          {tr("min ·")} {time(data.latest!)}
        </p>
      ) : (
        <small>{tr("Insufficient evidence")}</small>
      )}
    </>
  );
}
