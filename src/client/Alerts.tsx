import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Check, MapPin, X } from "lucide-react";
import { tr } from "./language.tsx";
import { api, browserPlanner, time } from "./ui.tsx";
import {
  ALERT_KINDS,
  type AlertKind,
  type MatchedAlert,
  type Place,
  type RoadAlert,
} from "../shared/core.ts";

function formatMatchedLeg(label: string) {
  if (label.startsWith("Bus ")) return tr("bus ") + label.slice(4);
  return tr(label);
}

export function minutesLeft(expiresAt: number, now = Date.now()) {
  return Math.max(0, Math.ceil((expiresAt - now) / 60000));
}

export function alertTone(kind: AlertKind) {
  return kind === "Accident" || kind === "Roadblock"
    ? "low"
    : kind === "Heavy traffic" || kind === "Waterlogging"
      ? "medium"
      : "neutral";
}

function AlertPlacePicker({
  place,
  setPlace,
  otp,
  onPin,
  suggestions,
}: {
  place?: Place;
  setPlace: (p?: Place) => void;
  otp?: boolean;
  onPin: () => void;
  suggestions: Place[];
}) {
  const rev = useRef(0);
  const [items, setItems] = useState<Place[]>([]);
  const [status, setStatus] = useState("");
  useEffect(() => {
    rev.current++;
    setItems([]);
    setStatus("");
    if (!place?.name?.trim() || place.p) return;
    const seq = rev.current;
    const query = place.name.trim();
    let active = true;
    setStatus(tr("Searching…"));
    const timer = setTimeout(async () => {
      try {
        const hits = await api("search", { q: query });
        if (!active || seq !== rev.current) return;
        if (hits.length) {
          setItems(hits.slice(0, 6));
          setStatus("");
          return;
        }
        if ((otp || browserPlanner) && query.length >= 3) {
          setStatus(tr("Searching places on OpenStreetMap…"));
          try {
            const places = await api("address", { q: query });
            if (!active || seq !== rev.current) return;
            setItems(places.slice(0, 6));
            setStatus(
              places.length
                ? "© OpenStreetMap contributors"
                : tr("No matches. Try a map pin."),
            );
          } catch {
            if (active && seq === rev.current)
              setStatus(
                tr("Place search unavailable. Select a stop or use a pin."),
              );
          }
          return;
        }
        setStatus(tr("No matches. Try a map pin."));
      } catch {
        if (active && seq === rev.current)
          setStatus(tr("Search unavailable. Try a map pin."));
      }
    }, 650);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [place, otp]);

  return (
    <div className="alert-picker">
      <div className="row alert-place-row">
        <label>
          {tr("Location or junction")}
          <input
            maxLength={120}
            value={place?.name || ""}
            placeholder={tr("e.g. BEL Circle, Mathikere, Hebbal")}
            onChange={(e) =>
              setPlace(
                e.target.value
                  ? ({ name: e.target.value } as Place)
                  : undefined,
              )
            }
          />
        </label>
        <button
          type="button"
          className="pin-btn"
          aria-label={tr("Pin alert location")}
          onClick={onPin}
        >
          <MapPin size={18} aria-hidden="true" />
          {tr("Pin")}
        </button>
      </div>
      {place?.p && (
        <small className="picked-ok">
          <Check size={14} aria-hidden="true" />
          {tr("Location pinned")} · {place.name}
        </small>
      )}
      {status && <small role="status">{status}</small>}
      {(otp || browserPlanner) &&
        place?.name &&
        place.name.trim().length >= 3 &&
        !place.p &&
        (items.length > 0 || status.includes("unavailable")) &&
        status !== "© OpenStreetMap contributors" && (
          <button
            type="button"
            className="place-search-btn"
            onClick={async () => {
              const seq = ++rev.current;
              setStatus(tr("Searching places on OpenStreetMap…"));
              try {
                const hits = await api("address", { q: place.name });
                if (seq !== rev.current) return;
                setItems(hits.slice(0, 6));
                setStatus(
                  hits.length
                    ? "© OpenStreetMap contributors"
                    : tr("No place found. Try a map pin."),
                );
              } catch {
                if (seq === rev.current)
                  setStatus(
                    tr("Place search unavailable. Select a stop or use a pin."),
                  );
              }
            }}
          >
            {tr("More places on OpenStreetMap")}
          </button>
        )}
      {!place?.p && suggestions.length > 0 && !items.length && (
        <div className="row tag-picker">
          {suggestions.map((s, i) => (
            <button type="button" key={i} onClick={() => setPlace(s)}>
              {s.name}
            </button>
          ))}
        </div>
      )}
      {items.map((v, i) => (
        <button
          type="button"
          className="match"
          key={i}
          onClick={() => {
            setPlace(v);
            setItems([]);
          }}
        >
          {v.name}
        </button>
      ))}
    </div>
  );
}

export function RoadAlerts({
  campus,
  alerts,
  user,
  otp,
  place,
  setPlace,
  onPin,
  suggestions,
  onChanged,
  onVote,
  onProfile: _onProfile,
  now,
}: {
  campus: string;
  alerts: RoadAlert[];
  user?: number;
  otp?: boolean;
  place?: Place;
  setPlace: (p?: Place) => void;
  onPin: () => void;
  suggestions: Place[];
  onChanged: () => Promise<void> | void;
  onVote: (id: number, vote: "still" | "cleared") => Promise<void>;
  onProfile: () => void;
  now: number;
}) {
  const [kind, setKind] = useState<AlertKind>("Heavy traffic");
  const [delay, setDelay] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [voting, setVoting] = useState<number>();

  const active = alerts.filter((a) => a.expiresAt > now);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !user) return;
    if (!place?.p || !place.name?.trim())
      return setError(
        tr("Pick a stop from suggestions or pin the location on the map."),
      );
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api("alert", {
        campus,
        place: place.name.trim().slice(0, 120),
        p: place.p,
        kind,
        delay: delay ? Number(delay) : undefined,
        note: note.trim() || undefined,
      });
      setPlace(undefined);
      setDelay("");
      setNote("");
      setNotice(
        tr(
          "Alert posted. Riders whose route passes nearby will see it for the next 25 minutes.",
        ),
      );
      await onChanged();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tr("Could not post alert. Please try again."),
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="community-card" id="road-alerts">
      <h2>{tr("Road & area alerts")}</h2>
      <p className="section-note">
        {tr(
          "Report an accident, traffic jam, roadblock, or waterlogging at a junction like BEL Circle. Alerts auto-expire after 25 min unless confirmed.",
        )}
      </p>
      {user ? (
        <form onSubmit={submit}>
          <AlertPlacePicker
            place={place}
            setPlace={(p) => {
              setError("");
              setNotice("");
              setPlace(p);
            }}
            otp={otp}
            onPin={onPin}
            suggestions={suggestions}
          />
          <div className="rating-group">
            <span className="field-label">{tr("What is happening?")}</span>
            <div className="row tag-picker">
              {ALERT_KINDS.map((k) => (
                <button
                  type="button"
                  key={k}
                  aria-pressed={kind === k}
                  onClick={() => setKind(k)}
                >
                  {tr(k)}
                </button>
              ))}
            </div>
          </div>
          <label>
            {tr("Estimated delay in minutes (optional)")}
            <input
              type="number"
              min="1"
              max="180"
              placeholder="e.g. 15"
              value={delay}
              onChange={(e) => setDelay(e.target.value)}
            />
          </label>
          <label>
            {tr("Short note (optional)")}
            <textarea
              maxLength={240}
              placeholder={tr("e.g. Left lane blocked near signal")}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </label>
          <p className="disclosure">
            {tr(
              "Auto-expires after 25 min unless riders confirm it is still there. Email and account ID are never shown. Name and year appear only if set in Profile.",
            )}
          </p>
          {error && (
            <p className="error" role="alert">
              {tr(error)}
            </p>
          )}
          {notice && (
            <p className="feedback-success" role="status">
              {notice}
            </p>
          )}
          <button type="submit" className="primary" disabled={busy}>
            {busy ? tr("Posting…") : tr("Post area alert")}
          </button>
        </form>
      ) : (
        <small>
          {tr("Sign in from Profile to report a road or area alert.")}
        </small>
      )}

      <div className="alerts-list">
        <h3>{tr("Active alerts now")}</h3>
        {!active.length ? (
          <div className="empty-state">
            <p>{tr("No active road alerts.")}</p>
            <small>
              {tr(
                "Reported delays and incidents automatically clear after 25 minutes.",
              )}
            </small>
          </div>
        ) : (
          active.map((a) => (
            <article
              className="alert-item"
              data-tone={alertTone(a.kind)}
              key={a.id}
            >
              <div className="spread">
                <strong>
                  <AlertTriangle size={16} aria-hidden="true" />
                  {tr(a.kind)} · {a.place}
                </strong>
                <span className="alert-expiry">
                  {tr("Expires in")} {minutesLeft(a.expiresAt, now)} {tr("min")}
                </span>
              </div>
              <small>
                {a.delay ? `~${a.delay} ${tr("min delay")} · ` : ""}
                {time(a.createdAt)}
                {a.author
                  ? ` · ${a.author.name} · ${tr("Year")} ${a.author.year}`
                  : ""}
              </small>
              {a.note && <p>{a.note}</p>}
              <small>
                {a.stillCount} {tr("confirmed")} · {a.clearedCount}{" "}
                {tr("cleared")} · {tr("Self-reported")}
              </small>
              {user && (
                <div className="row">
                  <button
                    type="button"
                    aria-pressed={a.myVote === "still"}
                    disabled={voting === a.id || a.myVote === "still"}
                    onClick={async () => {
                      setVoting(a.id);
                      try {
                        await onVote(a.id, "still");
                      } finally {
                        setVoting(undefined);
                      }
                    }}
                  >
                    {tr("Still there")}
                  </button>
                  <button
                    type="button"
                    aria-pressed={a.myVote === "cleared"}
                    disabled={voting === a.id || a.myVote === "cleared"}
                    onClick={async () => {
                      setVoting(a.id);
                      try {
                        await onVote(a.id, "cleared");
                      } finally {
                        setVoting(undefined);
                      }
                    }}
                  >
                    {tr("Cleared")}
                  </button>
                </div>
              )}
            </article>
          ))
        )}
      </div>
    </section>
  );
}

export function RouteAlertsBadge({
  matches,
  now,
}: {
  matches: MatchedAlert[];
  now: number;
}) {
  if (!matches.length) return null;
  const top = matches[0].alert;
  const tone = alertTone(top.kind);
  return (
    <span className="alert-pill" data-tone={tone}>
      <AlertTriangle size={14} aria-hidden="true" />
      <span>
        {tr(top.kind)} · {top.place}
        {top.delay ? ` · ~${top.delay} ${tr("min")}` : ""} ·{" "}
        {minutesLeft(top.expiresAt, now)} {tr("min left")}
        {matches.length > 1 ? ` (+${matches.length - 1})` : ""}
      </span>
    </span>
  );
}

export function RouteAlertsList({
  matches,
  now,
  onCheck,
}: {
  matches: MatchedAlert[];
  now: number;
  onCheck?: (match: MatchedAlert) => void;
}) {
  if (!matches.length) return null;
  return (
    <div className="route-alerts">
      {matches.map((m) => (
        <div
          className="alert-item"
          data-tone={alertTone(m.alert.kind)}
          key={m.alert.id}
        >
          <div className="spread">
            <strong>
              <AlertTriangle size={16} aria-hidden="true" />
              {tr(m.alert.kind)} · {m.alert.place}
            </strong>
            <span className="alert-expiry">
              {tr("Expires in")} {minutesLeft(m.alert.expiresAt, now)}{" "}
              {tr("min")}
            </span>
          </div>
          <small>
            {tr("Affects")} {m.legs.map(formatMatchedLeg).join(", ")}
            {m.alert.delay ? ` · ~${m.alert.delay} ${tr("min delay")}` : ""} ·{" "}
            {m.alert.stillCount} {tr("confirmed")} · {m.alert.clearedCount}{" "}
            {tr("cleared")}
          </small>
          {m.alert.note && <p>{m.alert.note}</p>}
          {onCheck && (
            <button type="button" onClick={() => onCheck(m)}>
              {tr("Confirm or clear")}
            </button>
          )}
        </div>
      ))}
    </div>
  );
}

export function AlertCheckPopup({
  match,
  user,
  now,
  onVote,
  onDismiss,
  onProfile,
}: {
  match: MatchedAlert;
  user?: number;
  now: number;
  onVote: (id: number, vote: "still" | "cleared") => Promise<void>;
  onDismiss: () => void;
  onProfile: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const dialogRef = useRef<HTMLDivElement>(null);
  const { alert, legs } = match;
  const ageMin = Math.max(0, Math.floor((now - alert.createdAt) / 60000));

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const dialog = dialogRef.current;
    dialog?.querySelector<HTMLButtonElement>("button")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onDismiss();
        return;
      }
      if (e.key === "Tab" && dialog) {
        const focusable = [
          ...dialog.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"),
        ];
        if (!focusable.length) return;
        const first = focusable[0],
          last = focusable.at(-1)!;
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previous?.focus();
    };
  }, [alert.id]);

  async function vote(choice: "still" | "cleared") {
    setBusy(true);
    setError("");
    try {
      await onVote(alert.id, choice);
      onDismiss();
    } catch (e) {
      setError(e instanceof Error ? e.message : tr("Please try again."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" role="presentation">
      <div
        ref={dialogRef}
        className="alert-popup"
        role="dialog"
        aria-modal="true"
        aria-labelledby="alert-popup-title"
      >
        <div className="spread">
          <h2 id="alert-popup-title">
            <AlertTriangle size={20} aria-hidden="true" />
            {tr("Is this still happening?")}
          </h2>
          <button
            type="button"
            className="icon-close"
            aria-label={tr("Close")}
            onClick={onDismiss}
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>
        <p className="popup-place">
          <strong>
            {tr(alert.kind)} · {alert.place}
          </strong>
          {alert.delay ? ` · ~${alert.delay} ${tr("min delay")}` : ""}
        </p>
        <p>
          {tr("Your route passes through here via")}{" "}
          <strong>{legs.map(formatMatchedLeg).join(", ")}</strong>.{" "}
          {tr("Reported")} {ageMin} {tr("min ago")} · {tr("expires in")}{" "}
          {minutesLeft(alert.expiresAt, now)} {tr("min")}.
        </p>
        {alert.note && <p className="popup-note">{alert.note}</p>}
        <small>
          {alert.stillCount} {tr("confirmed")} · {alert.clearedCount}{" "}
          {tr("cleared")} ·{" "}
          {tr(
            "Self-reported alert. Clears automatically after 25 min without confirmation.",
          )}
        </small>
        {error && (
          <p className="error" role="alert">
            {tr(error)}
          </p>
        )}
        {user ? (
          <div className="row popup-actions">
            <button
              type="button"
              className="primary"
              disabled={busy || alert.myVote === "still"}
              onClick={() => void vote("still")}
            >
              {tr("Yes, still there")}
            </button>
            <button
              type="button"
              disabled={busy || alert.myVote === "cleared"}
              onClick={() => void vote("cleared")}
            >
              {tr("No, cleared")}
            </button>
            <button type="button" disabled={busy} onClick={onDismiss}>
              {tr("Not sure")}
            </button>
          </div>
        ) : (
          <div className="row popup-actions">
            <button type="button" className="primary" onClick={onProfile}>
              {tr("Go to Profile")}
            </button>
            <button type="button" onClick={onDismiss}>
              {tr("Close")}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
