import { useEffect, useState } from "react";
import { Star, MessageSquareText, AlertCircle, CheckCircle2 } from "lucide-react";
import { tr } from "./language.tsx";
import { api, Choice, time } from "./ui.tsx";
import {
  FEEDBACK_TAGS,
  FEEDBACK_VERDICTS,
  legToFeedback,
  routeLabelOf,
  type FeedbackLeg,
  type FeedbackSummary,
  type FeedbackVerdict,
  type Route,
} from "../shared/core.ts";

export type ArrivedSnapshot = {
  id: number;
  route?: Route;
  at: number;
  campus?: string;
};

export type PublicFeedbackItem = {
  id: number;
  campus: string;
  routeKey: string;
  routeLabel: string;
  legs: FeedbackLeg[];
  affected: number[];
  rating: number;
  verdict: FeedbackVerdict;
  tags: string[];
  note?: string;
  author: { name: string; year: number };
  at: number;
  mine?: boolean;
};

export type RouteSummaryItem = FeedbackSummary & {
  routeLabel: string;
  legs: FeedbackLeg[];
};

const statusTone = (status: FeedbackSummary["status"]) =>
  status === "Preferred by students"
    ? "positive"
    : status === "Caution advised"
      ? "negative"
      : status === "Mixed reports"
        ? "mixed"
        : "neutral";

export function formatRankDelta(delta: number) {
  if (!delta) return tr("0 min rank effect");
  const sign = delta < 0 ? "" : "+";
  return `${sign}${delta} ${tr("min rank")}`;
}

export function FeedbackBadge({ summary }: { summary?: FeedbackSummary }) {
  if (!summary || !summary.reports) return null;
  const tone = statusTone(summary.status);
  return (
    <span className="feedback-pill" data-tone={tone}>
      <Star size={14} aria-hidden="true" />
      <span>
        {summary.adjustedRating.toFixed(1)}/5 · {summary.riders}{" "}
        {tr(summary.riders === 1 ? "rider" : "riders")} · {tr(summary.status)}
        {summary.minutesDelta !== 0
          ? ` · ${formatRankDelta(summary.minutesDelta)}`
          : ""}
      </span>
    </span>
  );
}

export function FeedbackSummaryBlock({
  summary,
  onViewAll,
  compact,
}: {
  summary?: FeedbackSummary;
  onViewAll?: () => void;
  compact?: boolean;
}) {
  if (!summary || !summary.reports) {
    return (
      <div className="feedback-box empty">
        <p>
          <strong>{tr("Student route feedback")}</strong> ·{" "}
          {tr("No route feedback yet")}
        </p>
        <small>
          {tr(
            "Timetable duration and fare are unchanged until students share post-journey feedback.",
          )}
        </small>
      </div>
    );
  }
  const total = Math.max(1, summary.recommend + summary.mixed + summary.avoid);
  const tone = statusTone(summary.status);
  return (
    <div className="feedback-box" data-tone={tone}>
      <div className="spread feedback-head">
        <strong>{tr("Student route feedback")}</strong>
        <span className="feedback-status" data-tone={tone}>
          {tr(summary.status)}
        </span>
      </div>
      <div className="feedback-stats">
        <span>
          <b>{summary.adjustedRating.toFixed(2)}</b>/5 {tr("adjusted")}
        </span>
        <span>
          {summary.rawRating.toFixed(1)}/5 {tr("raw avg")}
        </span>
        <span>
          {summary.riders} {tr(summary.riders === 1 ? "rider" : "riders")} (
          {summary.reports} {tr(summary.reports === 1 ? "report" : "reports")})
        </span>
        <span>{formatRankDelta(summary.minutesDelta)}</span>
      </div>
      <div
        className="verdict-bar"
        aria-label={`${summary.recommend} ${tr("Recommend")}, ${summary.mixed} ${tr("Mixed")}, ${summary.avoid} ${tr("Avoid")}`}
      >
        <i
          className="rec"
          style={{ width: (summary.recommend * 100) / total + "%" }}
        />
        <i
          className="mix"
          style={{ width: (summary.mixed * 100) / total + "%" }}
        />
        <i
          className="avd"
          style={{ width: (summary.avoid * 100) / total + "%" }}
        />
      </div>
      <small className="verdict-counts">
        {tr("Recommend")} {summary.recommend} · {tr("Mixed")} {summary.mixed} ·{" "}
        {tr("Avoid")} {summary.avoid}
        {summary.conflicting ? " · " + tr("Conflicting reports damped") : ""}
      </small>
      {!!summary.tags.length && (
        <div className="tag-row">
          {summary.tags.map((t) => (
            <span className="tag-chip" key={t.tag}>
              {tr(t.tag)} ({t.count})
            </span>
          ))}
        </div>
      )}
      {!compact && (
        <small>
          {tr(
            "Self-reported after arrived trips. One account counts once in ranking.",
          )}
          {summary.latest ? " · " + time(summary.latest) : ""}
        </small>
      )}
      {onViewAll && (
        <button type="button" onClick={onViewAll}>
          <MessageSquareText size={16} aria-hidden="true" />
          {tr("View route feedback")}
        </button>
      )}
    </div>
  );
}

export function FeedbackForm({
  journey,
  campus,
  profile,
  onProfile,
  onSubmitted,
  onSkip,
}: {
  journey: ArrivedSnapshot;
  campus: string;
  profile?: { name?: string; year?: number; branch?: string };
  onProfile: () => void;
  onSubmitted: (routeKey: string) => Promise<void> | void;
  onSkip?: () => void;
}) {
  const initialLegs: FeedbackLeg[] = journey.route?.legs?.length
    ? journey.route.legs.map(legToFeedback)
    : [];
  const [manualMode, setManualMode] = useState("Bus");
  const [manualLine, setManualLine] = useState("");
  const [manualFrom, setManualFrom] = useState("");
  const [manualTo, setManualTo] = useState(campus);
  const [affected, setAffected] = useState<number[]>([]);
  const [rating, setRating] = useState(4);
  const [verdict, setVerdict] = useState<FeedbackVerdict>("Recommend");
  const [tags, setTags] = useState<string[]>([]);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  const profileReady = Boolean(
    profile?.name?.trim() &&
      Number.isInteger(profile?.year) &&
      profile!.year! >= 1 &&
      profile!.year! <= 5,
  );
  const legs: FeedbackLeg[] = initialLegs.length
    ? initialLegs
    : manualLine.trim() && manualFrom.trim() && manualTo.trim()
      ? [
          {
            mode: manualMode,
            line: manualLine.trim(),
            from: manualFrom.trim(),
            to: manualTo.trim(),
          },
        ]
      : [];

  function toggleTag(tag: string) {
    setTags((prev) =>
      prev.includes(tag)
        ? prev.filter((x) => x !== tag)
        : prev.length < 5
          ? [...prev, tag]
          : prev,
    );
  }
  function toggleLeg(idx: number) {
    setAffected((prev) =>
      prev.includes(idx) ? prev.filter((x) => x !== idx) : [...prev, idx],
    );
  }

  if (done)
    return (
      <section className="feedback-card" id="route-feedback">
        <p className="feedback-success" role="status">
          <CheckCircle2 size={18} aria-hidden="true" />
          {tr("Route feedback posted. Thank you for helping fellow students.")}
        </p>
      </section>
    );

  return (
    <section className="feedback-card" id="route-feedback">
      <h2>{tr("Rate your route")}</h2>
      <p>
        {tr("Trip arrived ·")} #{journey.id} · {time(journey.at)}
      </p>
      {!profileReady && (
        <div className="feedback-gate" role="alert">
          <AlertCircle size={18} aria-hidden="true" />
          <div>
            <p>
              {tr(
                "Add your name and academic year in Profile before submitting route feedback.",
              )}
            </p>
            <button type="button" className="primary" onClick={onProfile}>
              {tr("Go to Profile")}
            </button>
          </div>
        </div>
      )}
      {initialLegs.length ? (
        <div className="feedback-route-context">
          <strong>{routeLabelOf(initialLegs)}</strong>
          <small>
            {tr("Optional: select legs that stood out or caused an issue.")}
          </small>
          <div className="leg-chips">
            {initialLegs.map((l, i) => (
              <button
                type="button"
                key={i}
                aria-pressed={affected.includes(i)}
                onClick={() => toggleLeg(i)}
              >
                {tr(l.mode)} · {l.line} ({l.from} → {l.to})
              </button>
            ))}
          </div>
        </div>
      ) : (
        <div className="feedback-manual-legs">
          <p>
            {tr(
              "Saved steps were not found on this device. Enter the main transit leg you actually took.",
            )}
          </p>
          <div className="row">
            <Choice
              label="Mode"
              value={manualMode}
              set={setManualMode}
              items={["Bus", "Metro", "Auto", "Walk"]}
            />
            <label>
              {tr("Line or route")}
              <input
                maxLength={80}
                value={manualLine}
                onChange={(e) => setManualLine(e.target.value)}
                placeholder={tr("e.g. 500D or Purple Line")}
              />
            </label>
          </div>
          <div className="row">
            <label>
              {tr("Boarding stop")}
              <input
                maxLength={160}
                value={manualFrom}
                onChange={(e) => setManualFrom(e.target.value)}
              />
            </label>
            <label>
              {tr("Alighting stop")}
              <input
                maxLength={160}
                value={manualTo}
                onChange={(e) => setManualTo(e.target.value)}
              />
            </label>
          </div>
        </div>
      )}
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || !profileReady) return;
          if (!legs.length)
            return setError(tr("Enter the route leg you actually took."));
          setBusy(true);
          setError("");
          try {
            const res = await api("feedback", {
              journey: journey.id,
              campus: journey.campus || campus,
              legs,
              affected,
              rating,
              verdict,
              tags,
              note: note.trim() || undefined,
            });
            setDone(true);
            await onSubmitted(res.routeKey);
          } catch (err) {
            setError(
              err instanceof Error
                ? err.message
                : tr("Could not submit feedback. Please try again."),
            );
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="rating-group">
          <span className="field-label">{tr("Overall rating")}</span>
          <div className="row">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                type="button"
                key={n}
                className="rating-btn"
                aria-pressed={rating === n}
                onClick={() => setRating(n)}
              >
                <Star size={16} aria-hidden="true" />
                {n}
              </button>
            ))}
          </div>
        </div>
        <div className="rating-group">
          <span className="field-label">{tr("Would you take this again?")}</span>
          <div className="row">
            {FEEDBACK_VERDICTS.map((v) => (
              <button
                type="button"
                key={v}
                aria-pressed={verdict === v}
                onClick={() => setVerdict(v)}
              >
                {tr(v)}
              </button>
            ))}
          </div>
        </div>
        <div className="rating-group">
          <span className="field-label">{tr("Highlights (up to 5)")}</span>
          <div className="row tag-picker">
            {FEEDBACK_TAGS.map((tag) => (
              <button
                type="button"
                key={tag}
                aria-pressed={tags.includes(tag)}
                onClick={() => toggleTag(tag)}
              >
                {tr(tag)}
              </button>
            ))}
          </div>
        </div>
        <label>
          {tr("Short note (optional)")}
          <textarea
            maxLength={400}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={tr("Share wait time, crowding or transfer details…")}
          />
          <small>{note.length}/400</small>
        </label>
        <p className="disclosure">
          {tr(
            "Publicly shown with this feedback: Your name and academic year",
          )}
          {profileReady ? (
            <>
              {" "}
              (<strong>
                {profile!.name!.trim()} · {tr("Year")} {profile!.year}
              </strong>
              )
            </>
          ) : null}
          .{" "}
          {tr(
            "Your email, account ID and saved places are never shown. Self-reported feedback is tied to your signed-in arrived trip.",
          )}
        </p>
        {error && (
          <p className="error" role="alert">
            {tr(error)}
          </p>
        )}
        <div className="row">
          <button
            type="submit"
            className="primary"
            disabled={busy || !profileReady || !legs.length}
          >
            {busy ? tr("Submitting…") : tr("Submit feedback")}
          </button>
          {onSkip && (
            <button type="button" onClick={onSkip} disabled={busy}>
              {tr("Later")}
            </button>
          )}
        </div>
      </form>
    </section>
  );
}

export function CommunityFeedback({
  campus,
  routeFilter,
  clearFilter,
  user,
  profile,
  pending,
  arrivedSnapshots,
  onProfile,
  onFeedbackSaved,
  refreshKey,
}: {
  campus: string;
  routeFilter?: string;
  clearFilter: () => void;
  user?: number;
  profile?: { name?: string; year?: number; branch?: string };
  pending?: { id: number; at: number }[];
  arrivedSnapshots: Record<number, ArrivedSnapshot>;
  onProfile: () => void;
  onFeedbackSaved: (journeyId: number, routeKey: string) => Promise<void> | void;
  refreshKey: number;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [summaries, setSummaries] = useState<RouteSummaryItem[]>([]);
  const [items, setItems] = useState<PublicFeedbackItem[]>([]);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState("Newest");
  const [selectedJourney, setSelectedJourney] = useState<number>();

  async function load() {
    setLoading(true);
    setError("");
    try {
      const data = await api("feedbacks", {
        campus,
        routeKey: routeFilter || undefined,
      });
      setSummaries(data.summaries ?? []);
      setItems(data.items ?? []);
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : tr("Route feedback unavailable right now."),
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, [campus, routeFilter, refreshKey]);

  const query = search.trim().toLowerCase();
  const visibleSummaries = summaries
    .filter(
      (s) =>
        !query ||
        s.routeLabel.toLowerCase().includes(query) ||
        s.legs.some((l) =>
          `${l.line} ${l.from} ${l.to}`.toLowerCase().includes(query),
        ),
    )
    .sort((a, b) =>
      sort === "Top rated"
        ? b.adjustedRating - a.adjustedRating || b.riders - a.riders
        : sort === "Most riders"
          ? b.riders - a.riders || b.adjustedRating - a.adjustedRating
          : sort === "Mixed / lowest"
            ? Number(b.conflicting) - Number(a.conflicting) ||
              a.adjustedRating - b.adjustedRating
            : (b.latest ?? 0) - (a.latest ?? 0),
    );

  const visibleItems = items
    .filter(
      (f) =>
        !query ||
        `${f.routeLabel} ${f.note ?? ""} ${f.author.name} ${f.tags.join(" ")}`
          .toLowerCase()
          .includes(query),
    )
    .sort((a, b) =>
      sort === "Top rated"
        ? b.rating - a.rating || b.at - a.at
        : sort === "Mixed / lowest"
          ? a.rating - b.rating || b.at - a.at
          : b.at - a.at,
    );

  const activeTrip = selectedJourney
    ? pending?.find((t) => t.id === selectedJourney)
    : undefined;

  return (
    <section id="community-feedback">
      <div className="spread">
        <h2>{tr("Route feedback")}</h2>
        {routeFilter && (
          <button type="button" onClick={clearFilter}>
            {tr("Show all routes")}
          </button>
        )}
      </div>
      <p className="section-note">
        {tr(
          "Reviews from students who reached campus. Shows name and year only.",
        )}
      </p>
      {user && pending && pending.length > 0 && (
        <div className="pending-feedback">
          <p>
            <strong>
              {tr("You have")} {pending.length}{" "}
              {tr(
                pending.length === 1
                  ? "arrived trip awaiting feedback."
                  : "arrived trips awaiting feedback.",
              )}
            </strong>
          </p>
          <div className="row">
            {pending.slice(0, 3).map((t) => (
              <button
                type="button"
                key={t.id}
                className="primary"
                onClick={() => setSelectedJourney(t.id)}
              >
                {tr("Review trip")} #{t.id}
              </button>
            ))}
          </div>
          {activeTrip && (
            <FeedbackForm
              key={activeTrip.id}
              journey={
                arrivedSnapshots[activeTrip.id] ?? {
                  id: activeTrip.id,
                  at: activeTrip.at,
                  campus,
                }
              }
              campus={campus}
              profile={profile}
              onProfile={onProfile}
              onSkip={() => setSelectedJourney(undefined)}
              onSubmitted={async (routeKey) => {
                await onFeedbackSaved(activeTrip.id, routeKey);
                setSelectedJourney(undefined);
                await load();
              }}
            />
          )}
        </div>
      )}
      {summaries.length > 0 && (
        <div className="row community-filters">
          <label>
            {tr("Filter route feedback")}
            <input
              type="search"
              value={search}
              placeholder={tr("Line, stop, tag or note")}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <Choice
            label="Sort feedback"
            value={sort}
            set={setSort}
            items={["Newest", "Top rated", "Most riders", "Mixed / lowest"]}
          />
        </div>
      )}
      {loading && <p role="status">{tr("Loading route feedback…")}</p>}
      {error && (
        <div className="error" role="alert">
          <p>{tr(error)}</p>
          <button type="button" onClick={() => void load()}>
            {tr("Retry")}
          </button>
        </div>
      )}
      {!loading && !error && !summaries.length && (
        <div className="empty-state">
          <p>{tr("No route feedback yet.")}</p>
          <small>
            {tr(
              "Start a trip and mark arrived to share how your route went.",
            )}
          </small>
        </div>
      )}
      {!loading && !error && summaries.length > 0 && (
        <>
          <h3>{tr("Route summaries")}</h3>
          {visibleSummaries.length ? (
            <div className="feedback-summaries">
              {visibleSummaries.map((s) => (
                <article className="feedback-summary-card" key={s.routeKey}>
                  <strong className="route-title">{s.routeLabel}</strong>
                  <FeedbackSummaryBlock summary={s} />
                </article>
              ))}
            </div>
          ) : (
            <p>{tr("No routes match this filter.")}</p>
          )}
          <h3>{tr("Recent student reports")}</h3>
          {visibleItems.length ? (
            visibleItems.map((f) => (
              <article className="feedback-entry" key={f.id}>
                <div className="spread">
                  <strong>
                    {f.author.name} · {tr("Year")} {f.author.year}
                  </strong>
                  <span
                    className="verdict-pill"
                    data-verdict={f.verdict.toLowerCase()}
                  >
                    {tr(f.verdict)} · {f.rating}/5
                  </span>
                </div>
                <small>
                  {f.routeLabel} · {time(f.at)}
                </small>
                {f.affected.length > 0 && (
                  <small className="affected-legs">
                    {tr("Highlighted legs:")}{" "}
                    {f.affected
                      .map((idx) => f.legs[idx])
                      .filter(Boolean)
                      .map((l) => `${l.line} (${l.from} → ${l.to})`)
                      .join(", ")}
                  </small>
                )}
                {f.tags.length > 0 && (
                  <div className="tag-row">
                    {f.tags.map((tag) => (
                      <span className="tag-chip" key={tag}>
                        {tr(tag)}
                      </span>
                    ))}
                  </div>
                )}
                {f.note && <p>{f.note}</p>}
              </article>
            ))
          ) : (
            <p>{tr("No feedback entries match this filter.")}</p>
          )}
        </>
      )}
    </section>
  );
}
