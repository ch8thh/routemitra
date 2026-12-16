import { arrivalText, keyOf } from "../shared/arrivals.ts";
import { tr, Language, useLanguage } from "./language.tsx";
import { Settings, ClassPlan, Reports, ReportSummary } from "./Commute.tsx";
import { connect, street } from "./streets.ts";
import { Info } from "lucide-react";
import { type Leg, eveningTrip, reliability } from "../shared/core.ts";
import { useBuses } from "./useBuses.ts";
import { SignIn } from "./SignIn.tsx";
import { BuildNotice } from "./BuildNotice.tsx";
import { JourneyOptions } from "./Journey.tsx";
import { Saved } from "./Saved.tsx";
import { createRoot } from "react-dom/client";
import { useState, useEffect, useRef } from "react";
import {
  Route as Logo,
  Compass,
  House,
  Users,
  Navigation,
  ArrowUpDown,
  LocateFixed,
  MapPin,
  ArrowRight,
  SlidersHorizontal,
} from "lucide-react";
import { CityMap } from "./map.tsx";
import {
  browserPlanner,
  api,
  Choice,
  Trip,
  Tips,
  Spending,
  Shared,
} from "./ui.tsx";
import {
  campuses,
  compare,
  parse,
  type Place,
  type Route,
} from "../shared/core.ts";
import "@fontsource-variable/dm-sans";
import "./style.css";
const allModes = ["Bus", "Metro", "Walk", "Auto", "Other"];

const tabs = [
  ["Plan", Compass],
  ["Dashboard", House],
  ["Community", Users],
  ["Trip", Navigation],
] as const;
function Picker({ label, p, set, pin, locate, otp }: any) {
  const generation = useRef(0);
  const [items, I] = useState<any[]>([]),
    [state, S] = useState("");
  useEffect(() => {
    generation.current++;
    I([]);
    S("");
    if (!p?.name || p.p) return;
    const rev = generation.current;
    let current = true;
    S(tr("Searching…"));
    const t = setTimeout(async () => {
      try {
        const matches = await api("search", { q: p.name });
        if (current && rev === generation.current) {
          I(matches);
          S(matches.length ? "" : tr("No matches. Try a map pin."));
        }
      } catch (e) {
        if (current && rev === generation.current)
          S(e instanceof Error ? e.message : String(e));
      }
    }, 350);
    return () => {
      current = false;
      clearTimeout(t);
    };
  }, [p]);
  return (
    <div className="field">
      <div className="row">
        <label>
          {label}
          <input
            value={p?.name || ""}
            placeholder={tr("Address, stop or station")}
            onChange={(e) => set({ name: e.target.value })}
          />
        </label>
        {locate && (
          <button aria-label={tr("Device location")} onClick={locate}>
            <LocateFixed />
          </button>
        )}
        <button aria-label={tr("Pin ") + label} onClick={pin}>
          <MapPin />
        </button>
      </div>
      <small role="status">{tr(state)}</small>
      {otp && p?.name?.trim().length >= 3 && !p.p && (
        <button
          onClick={async () => {
            const seq = ++generation.current;
            S(tr("Checking OpenStreetMap…"));
            try {
              const hits = await api("address", { q: p.name });
              if (seq !== generation.current) return;
              I(hits);
              S(
                hits.length
                  ? "© OpenStreetMap contributors"
                  : tr("No address found. Try a pin."),
              );
            } catch {
              if (seq !== generation.current) return;
              S(tr("Address search unavailable. Select a stop or use a pin."));
            }
          }}
        >
          {tr("Search address on OpenStreetMap")}
        </button>
      )}
      {items.map((v, i) => (
        <button className="match" key={i} onClick={() => set(v)}>
          {v.name} {v.credits?.map((c: any) => c.provider).join(", ")}
        </button>
      ))}
    </div>
  );
}
async function withReports(routes: Route[]) {
  const buses = routes.flatMap((r) => r.legs.filter((l) => l.mode === "Bus"));
  if (!buses.length) return routes;
  const latest = await api("observations", {
    targets: buses.map((l) => l.start),
    refs: buses.map((l) => l.tracking),
    services: buses.map((l) => [l.line, l.head, l.from]),
  }).catch(() => []);
  if (
    buses.every(
      (l, i) => JSON.stringify(l.community) === JSON.stringify(latest[i]),
    )
  )
    return routes;
  let i = 0;
  return routes.map((r) => {
    const next = {
      ...r,
      legs: r.legs.map((l) =>
        l.mode === "Bus" ? { ...l, community: latest[i++] } : l,
      ),
    };
    next.score = reliability(next);
    return next;
  });
}
function App() {
  useLanguage();
  const [reportLeg, setReportLeg] = useState<Leg>();
  const [journey, setJourney] = useState<number>();
  const [now, tick] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => tick(Date.now()), 60000);
    return () => clearInterval(t);
  }, []);
  const [guest, setGuest] = useState(false);
  const [config, C] = useState<any>();
  const [limited, setLimited] = useState(false);
  const checking = useRef(false);
  async function check() {
    if (checking.current) return;
    checking.current = true;
    try {
      const response = await fetch("/api/config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ probe: true }),
        signal: AbortSignal.timeout(4000),
      });
      if (!response.ok) throw Error();
      const data = await response.json();
      if (typeof data.otp !== "boolean" || data.ready === false) throw Error();
      if (
        !config ||
        limited ||
        config.offline ||
        data.user !== config.user ||
        data.otp !== config.otp
      )
        await refresh(true, data);
      setLimited(false);
    } catch {
      if (browserPlanner) {
        if (!config || config.user || !config.offline)
          await refresh(false, { otp: true, ready: true, offline: true });
        setLimited(false);
      } else setLimited(true);
    } finally {
      checking.current = false;
    }
  }
  useEffect(() => {
    const poll = () => {
      if (!document.hidden) void check();
    };
    const id = setInterval(poll, 30000);
    window.addEventListener("online", poll);
    document.addEventListener("visibilitychange", poll);
    return () => {
      clearInterval(id);
      window.removeEventListener("online", poll);
      document.removeEventListener("visibilitychange", poll);
    };
  }, [limited, config]);

  const [tripPlaces, setTripPlaces] = useState<(Place | undefined)[]>([]);
  const [me, M] = useState<any>({ expenses: [] }),
    [tab, T] = useState("Plan"),
    [msg, E] = useState(""),
    [busy, B] = useState(false);
  const [a, A] = useState<Place>(),
    [b, D] = useState<Place | undefined>(campuses[0]),
    [pin, P] = useState(""),
    [when, W] = useState("Now"),
    [clock, H] = useState(""),
    [budget, F] = useState(""),
    [order, O] = useState("Quickest"),
    [modes, U] = useState(allModes),
    [routes, R] = useState<Route[]>(),
    [selected, J] = useState(0),
    [detail, V] = useState(false),
    [query, Q] = useState(""),
    [campus, K] = useState("MSRIT"),
    [service, Y] = useState(["", "", ""]),
    [ev, Z] = useState<any>(),
    [seed, X] = useState<number>(),
    [active, G] = useState<Route>();
  useEffect(() => {
    if (pin)
      document.querySelector("aside")?.scrollIntoView({ block: "center" });
  }, [pin]);
  useEffect(() => {
    if (msg)
      document.querySelector(".error")?.scrollIntoView({ block: "nearest" });
  }, [msg]);
  const ref = useRef<HTMLElement>(null);
  async function refresh(init = false, supplied?: any) {
    const c = supplied ?? (await api("config"));
    if (!config && c.otp) U(allModes.filter((m) => m !== "Auto"));
    if (config?.user && c.user !== config.user) {
      M({ expenses: [] });
      G(undefined);
      setTripPlaces([]);
      Y(["", "", ""]);
      setReportLeg(undefined);
      A(undefined);
      D(campuses[0]);
      clear();
      X(undefined);
      setJourney(undefined);
      T("Plan");
    }
    if (c.user) {
      const m = await api("me");
      C(c);
      M(m);
      if (!m.trip) G(undefined);
      if (init && m.profile) U(m.profile.modes);
      if (init && m.trip) {
        try {
          const stored = JSON.parse(
            localStorage.getItem("rm-trip-" + c.user) || "null",
          );
          if (stored?.id === m.trip.id) {
            G(stored.route);
            setTripPlaces(stored.places);
            T("Trip");
          }
        } catch {}
      }
      if (init && m.pref && !reportLeg) {
        K(m.pref.campus);
        if (m.pref.service) Y(JSON.parse(m.pref.service));
      }
    } else C(c);
  }
  useEffect(() => {
    const error = (e: PromiseRejectionEvent) => {
      E(e.reason.message);
      B(false);
      if (!browserPlanner && !navigator.onLine) setLimited(true);
    };
    window.addEventListener("unhandledrejection", error);
    void check();
    return () => window.removeEventListener("unhandledrejection", error);
  }, []);
  const [usualService, scheduled] = useState<{
    leg?: Leg;
    ref?: { route: string; from: string };
  }>();
  const key = JSON.stringify(service);
  useEffect(() => {
    let active = true;
    scheduled(undefined);
    if (browserPlanner && service.every((s) => s.trim())) {
      const fetchNext = () =>
        api("service", { service })
          .then((v) => {
            if (active) scheduled(v);
          })
          .catch(() => {});
      const t = setTimeout(fetchNext, 350);
      const id = setInterval(fetchNext, 60000);
      return () => {
        active = false;
        clearTimeout(t);
        clearInterval(id);
      };
    }
  }, [key]);
  const serviceRef = reportLeg?.tracking ?? usualService?.ref;
  useEffect(() => {
    let on = true;
    Z(null);
    if (service.every((s) => s.trim())) {
      const load = () =>
        api("evidence", { service, refs: [serviceRef] })
          .catch(() => null)
          .then((v) => {
            if (on) Z(v);
          });
      const debounce = setTimeout(load, 400);
      const t = setInterval(load, 60000);
      return () => {
        on = false;
        clearTimeout(debounce);
        clearInterval(t);
      };
    }
  }, [key, reportLeg, JSON.stringify(serviceRef)]);
  const rev = useRef(0);
  function clear() {
    rev.current++;
    R(undefined);
    J(0);
    V(false);
    E("");
    B(false);
  }
  function go(t: string) {
    T(t);
    P("");
    E("");
    ref.current?.scrollTo(0, 0);
    window.scrollTo(0, 0);
  }
  async function run(x = a, y = b, usual = false) {
    clear();
    if (x?.p && y?.p && x.p.join() === y.p.join())
      return E(tr("Choose different places."));
    if (!x?.p || !y?.p)
      return E(tr("Choose both places from suggestions or use the map."));
    const at = Date.parse(clock + ":00+05:30");
    if (!usual && when !== "Now" && !(at > Date.now()))
      return E(tr("Choose a future date and time in IST."));
    const request = rev.current;
    B(true);
    const results: Route[] = await api("plan", {
      a: x,
      c: y,
      time: usual || when === "Now" ? undefined : at,
      when: usual ? "Now" : when,
      order,
      modes,
      auto: modes.includes("Auto"),
    });
    const enriched =
      browserPlanner && !config.offline ? await withReports(results) : results;
    if (request === rev.current) {
      R(enriched);
      B(false);
      setTimeout(
        () =>
          document
            .querySelector("#results")
            ?.scrollIntoView({ block: "nearest" }),
        50,
      );
    }
  }
  async function usual(back: boolean) {
    const h = JSON.parse(me.pref.home),
      home = h.p ? h : await api("lookup", h),
      school = campuses.find((c) => c.name === me.pref.campus);
    const [x, y] = back ? [school, home] : [home, school];
    A(x);
    D(y);
    W("Now");
    go("Plan");
    await run(x, y, true);
  }
  useEffect(() => {
    if (!routes || !browserPlanner || config?.offline) return;
    let retired = false;
    const refreshReports = async () => {
      if (document.hidden || tab !== "Plan") return;
      const enriched = await withReports(routes);
      if (!retired && enriched !== routes) R(enriched);
    };
    const timer = setInterval(refreshReports, 60000);
    return () => {
      retired = true;
      clearInterval(timer);
    };
  }, [routes, tab, config?.offline]);
  const arrivals = useBuses(routes, active, usualService?.leg);
  if (limited && (!config || tab === "Plan")) return <Saved retry={check} />;
  if (!config) return <p role="alert">{msg || tr("Opening RouteMitra…")}</p>;
  const { user, mod } = config;
  const ranked = compare(routes || [], budget, modes, order);
  const r = ranked[selected]?.r;
  const mapped = routes?.find((v) => v.legs === r?.legs);
  const account = config.offline ? (
    <p role="status">
      {tr("Account services unavailable. You can still plan trips.")}
    </p>
  ) : (
    <SignIn done={() => refresh(true)} />
  );
  if (!user && !guest && !config.offline)
    return (
      <main className="entry">
        <SignIn done={() => refresh(true)} guest={() => setGuest(true)} />
      </main>
    );
  function report(l?: Leg) {
    if (!l && me.trip && active) {
      try {
        const state = JSON.parse(
          localStorage.getItem("rm-trip-" + user) || "null",
        );
        if (state?.id === me.trip.id)
          l = active.legs.slice(state.step).find((v) => v.mode === "Bus");
      } catch {}
    }
    if (l) {
      setReportLeg(l);
      Y([l.line, l.head, l.from]);
    }
    go("Community");
  }
  const updates = (
    <Reports
      editing={tab === "Dashboard"}
      reference={serviceRef}
      scheduled={
        usualService?.leg &&
        arrivalText(
          usualService.leg,
          arrivals[keyOf(usualService.leg)],
          Date.now(),
          tr,
        )
      }
      service={service}
      change={(v: string[]) => {
        setReportLeg(undefined);
        Y(v);
      }}
      leg={reportLeg}
      ev={ev}
      user={user}
      update={async () => {
        const data = await api("evidence", {
          service,
          refs: [serviceRef],
        });
        Z(data);
        if (reportLeg) {
          reportLeg.community = data;
          routes?.forEach((x) => {
            x.score = reliability(x);
          });
          R(routes?.slice());
        }
      }}
    />
  );
  const language = <Language />;
  const homeCandidate =
    a?.p && a.p.join() !== campuses[0].p.join() ? a : undefined;
  const evening = me.profile?.evening ?? "20:00";
  async function road(mode: "Auto" | "Walk", index?: number) {
    if (!a?.p || !b?.p)
      return E(tr("Choose both places from suggestions or use the map."));
    if (
      !confirm(
        tr(
          "Send these endpoints to routing.openstreetmap.de for an estimated street route?",
        ),
      )
    )
      return;
    const req = rev.current;
    B(true);
    try {
      const l = index != null ? r?.legs[index] : undefined;
      const streetLeg = await street(
        l ? { name: l.from, p: l.path[0] } : a,
        l ? { name: l.to, p: l.path.at(-1)! } : b,
        mode,
      );
      if (req !== rev.current) return;
      const at = when === "Now" ? Date.now() : Date.parse(clock + ":00+05:30");
      if (!Number.isFinite(at) || (when !== "Now" && at < Date.now()))
        return E(tr("Choose a future date and time in IST."));
      const result = connect(
        l ? r : undefined,
        index ?? 0,
        streetLeg,
        at,
        when === "Arrive by",
      );
      const next = [
        ...(routes ?? []).filter(
          (x) =>
            JSON.stringify(x.legs.map((l) => [l.mode, l.from, l.to])) !==
            JSON.stringify(result.legs.map((l) => [l.mode, l.from, l.to])),
        ),
        result,
      ];
      const idx = compare(next, budget, modes, order).findIndex(
        (v) => v.r === result,
      );
      R(next);
      J(Math.max(0, idx));
      V(idx >= 0);
      E(
        idx < 0
          ? tr(
              "Check mode filters and remove the fare limit for unknown auto fares.",
            )
          : "",
      );
      setTimeout(
        () =>
          document
            .querySelector(".journey[data-selected=true]")
            ?.scrollIntoView(),
        50,
      );
    } catch (e) {
      E(
        e instanceof Error && e.message.startsWith("This connection")
          ? e.message
          : tr("Street routing unavailable. Try scheduled transport."),
      );
    } finally {
      B(false);
    }
  }
  async function start(share = false) {
    if (user && r) {
      if (me.trip && !confirm(tr("End the current trip and revoke its link?")))
        return;
      const { id } = await api("start", {
        eta:
          r.end > Date.now() + 5000 && r.end < Date.now() + 86400000
            ? r.end
            : undefined,
      });
      G(r);
      setTripPlaces([a, b]);
      try {
        localStorage.setItem(
          "rm-trip-" + user,
          JSON.stringify({ id, route: r, places: [a, b], step: 0 }),
        );
      } catch {}
      await refresh();
    }
    go("Trip");
    if (share)
      setTimeout(() => document.querySelector("#share")?.scrollIntoView(), 50);
  }
  const late =
    eveningTrip(now, evening) ||
    [r?.start, r?.end, active?.end].some((t) => t && eveningTrip(t, evening));
  const reminder = late && (
    <p role="status">
      {tr(
        "Evening travel · Check the last service, review walks and transfers, and share your trip with someone you trust. RouteMitra cannot provide emergency help.",
      )}
    </p>
  );
  return (
    <>
      <header>
        <strong>
          <Logo />
          {tr("RouteMitra")}
        </strong>
        {language}
        <nav>
          {tabs.map(([t, Icon]) => (
            <button key={t} aria-pressed={tab === t} onClick={() => go(t)}>
              <Icon aria-hidden="true" />
              {tr(t)}
            </button>
          ))}
        </nav>
      </header>
      <main
        data-map={
          !!pin || tab === "Plan" || (tab === "Trip" && !!me.trip && !!active)
        }
      >
        <section className="panel" ref={ref}>
          <small className="flag">
            {config.otp
              ? tr("Bengaluru · Reclaim GTFS")
              : config.live
                ? tr("Google Maps · Bengaluru")
                : tr("Demo data · simulated trips")}{" "}
            {tr("/ IST")}
          </small>
          {tab !== "Plan" && reminder}
          {msg && (
            <p className="error" role="alert">
              {tr(msg)}
            </p>
          )}
          {tab === "Plan" ? (
            <>
              <h1>{tr("Plan your commute")}</h1>
              <div className="places">
                <Picker
                  otp={config.otp}
                  label={tr("From")}
                  p={a}
                  set={(p: Place) => {
                    clear();
                    A(p);
                  }}
                  pin={() => P("origin")}
                  locate={() => {
                    const deny = () =>
                      E(
                        tr(
                          "Location unavailable. Search manually or pin the map.",
                        ),
                      );
                    if (!navigator.geolocation) return deny();
                    navigator.geolocation.getCurrentPosition(
                      (pos) => {
                        clear();
                        A({
                          name: tr("My location"),
                          p: [pos.coords.latitude, pos.coords.longitude],
                        });
                      },
                      deny,
                      { timeout: 8000 },
                    );
                  }}
                />
                <button
                  className="swap"
                  aria-label={tr("Swap")}
                  onClick={() => {
                    clear();
                    A(b);
                    D(a);
                  }}
                >
                  <ArrowUpDown />
                </button>
                <Picker
                  otp={config.otp}
                  label={tr("To")}
                  p={b}
                  set={(p: Place) => {
                    clear();
                    D(p);
                  }}
                  pin={() => P("destination")}
                />
              </div>
              {!config.live && !config.otp && (
                <div className="row quick">
                  {tr("Try")}{" "}
                  {["Indiranagar Metro", "Majestic"].map((name) => (
                    <button
                      key={name}
                      onClick={async () => {
                        const [p] = await api("search", { q: name });
                        clear();
                        A(p);
                      }}
                    >
                      {name}
                    </button>
                  ))}
                </div>
              )}
              <div className="row timing">
                <Choice
                  label={tr("Travel time")}
                  items={["Now", "Depart at", "Arrive by"]}
                  value={when}
                  set={(s: string) => {
                    clear();
                    W(s);
                  }}
                />
                <label>
                  {tr("Max fare ₹")}
                  <input
                    type="number"
                    min="0"
                    placeholder={tr("Any")}
                    value={budget}
                    onChange={(e) => {
                      J(0);
                      V(false);
                      F(e.target.value);
                    }}
                  />
                </label>
              </div>
              {when !== "Now" && (
                <label>
                  {tr("Date and time IST")}
                  <input
                    type="datetime-local"
                    value={clock}
                    onChange={(e) => {
                      clear();
                      H(e.target.value);
                    }}
                  />
                </label>
              )}
              <details id="preferences">
                <summary>
                  <SlidersHorizontal /> {tr("Modes & preferences")}
                </summary>
                <div className="row">
                  {allModes
                    .filter(
                      (m) =>
                        !browserPlanner ||
                        ["Walk", "Metro", "Bus", "Auto"].includes(m),
                    )
                    .map((m) => (
                      <button
                        key={m}
                        aria-pressed={modes.includes(m)}
                        onClick={() => {
                          clear();
                          U(
                            modes.includes(m)
                              ? modes.filter((v) => v !== m)
                              : [...modes, m],
                          );
                        }}
                      >
                        {tr(m)}
                      </button>
                    ))}
                </div>
                <Choice
                  label={tr("Sort by")}
                  items={[
                    "Quickest",
                    "Cheapest",
                    "Most Reliable",
                    "Fewer transfers",
                    "Less walking",
                  ]}
                  value={order}
                  set={(s: string) => {
                    clear();
                    O(s);
                  }}
                />
              </details>
              <button
                className="primary full"
                disabled={busy}
                onClick={() => run()}
              >
                {busy ? tr("Finding routes…") : tr("Find routes")}
                <ArrowRight />
              </button>
              {reminder}
              <details>
                <summary>{tr("Ask in plain English")}</summary>
                <label>
                  {tr("Request")}
                  <textarea
                    placeholder={tr(
                      "Get me to MSRIT before 9 am for under ₹50",
                    )}
                    value={query}
                    onChange={(e) => Q(e.target.value)}
                  />
                </label>
                <button
                  onClick={() => {
                    const v = parse(query);
                    clear();
                    const h = me.pref && JSON.parse(me.pref.home);
                    const home = h?.p ? h : undefined;
                    const resolve = (name?: string) =>
                      /^home$/i.test(name ?? "")
                        ? home
                        : /^(college|msrit)$/i.test(name ?? "")
                          ? campuses[0]
                          : name
                            ? ({ name } as Place)
                            : undefined;
                    if (v.from) A(resolve(v.from));
                    else if (v.to)
                      A(/^home$/i.test(v.to) ? campuses[0] : (home ?? a));
                    if (v.to) D(resolve(v.to));
                    W(v.when);
                    H(v.clock);
                    F(v.budget);
                    O(v.order);
                    const chosen =
                      v.modes ??
                      me.profile?.modes ??
                      (config.otp
                        ? allModes.filter((m) => m !== "Auto")
                        : allModes);
                    U(chosen);
                    document
                      .querySelector("#preferences")
                      ?.setAttribute("open", "");
                    E(
                      tr(
                        "Review places, date, modes and budget. Confirm with Find routes.",
                      ),
                    );
                  }}
                >
                  {tr("Fill form")}
                </button>
              </details>
              {browserPlanner && (
                <p>
                  {tr(
                    "Scheduled trips within six hours · up to three transfers. Walking links are approximate and may cross barriers.",
                  )}
                </p>
              )}
              {browserPlanner && modes.includes("Auto") && (
                <>
                  <button disabled={busy} onClick={() => road("Auto")}>
                    {tr("Estimate direct auto")}
                  </button>
                  <p>
                    {tr(
                      "OSRM uses car travel time. Pickup, traffic and fares are unavailable. You can also replace an access walk in route details.",
                    )}
                  </p>
                </>
              )}
              {routes && (
                <section id="results">
                  {config.otp && (
                    <p>
                      {tr(
                        "Reclaim schedules and fare estimates may differ from actual service. Journey totals use the timetable. Bus predictions and GPS from",
                      )}{" "}
                      <a href="https://maps.reclaim.city/bengaluru/">
                        {tr("reclaim.city")}
                      </a>{" "}
                      {tr("appear when available.")}
                    </p>
                  )}
                  <h2>
                    {ranked.length} {tr("options returned")}
                  </h2>
                  {!ranked.length && (
                    <p>
                      {tr(
                        "No matching trips. Check filters, time or coverage.",
                      )}
                    </p>
                  )}
                  {routes.some((r) => r.fare == null) && (
                    <p>
                      {tr(
                        "Unknown fares excluded from price comparisons and budget searches.",
                      )}
                    </p>
                  )}
                  {!ranked.some((x) => x.r.score != null) && (
                    <p>{tr("Most Reliable · insufficient evidence")}</p>
                  )}
                  {!browserPlanner &&
                    modes.includes("Auto") &&
                    !routes.some((v) =>
                      v.legs.some((l) => l.mode === "Auto"),
                    ) && <p>{tr("Auto connection unavailable")}</p>}
                  <JourneyOptions
                    arrivals={arrivals}
                    options={ranked}
                    selected={selected}
                    open={detail}
                    onSelect={(i, open) => {
                      J(i);
                      V(open);
                    }}
                    from={a?.name || tr("Origin")}
                    to={b?.name || tr("Destination")}
                    google={config.live}
                  >
                    {r && (
                      <>
                        {" "}
                        <button className="primary" onClick={() => start()}>
                          {user
                            ? tr("Start trip")
                            : tr("Sign in for trip mode")}
                        </button>
                        <button
                          onClick={() => {
                            setJourney(undefined);
                            X(r.fare);
                            go("Dashboard");
                          }}
                        >
                          {tr("Log expense")}
                        </button>
                        {user && (
                          <button
                            className="primary"
                            onClick={() => start(true)}
                          >
                            {tr("Start & share trip")}
                          </button>
                        )}
                        {r.legs.map((l, i) =>
                          l.mode === "Bus" ? (
                            <button key={i} onClick={() => report(l)}>
                              {tr("Report bus ·")} {l.line} · {l.from}
                            </button>
                          ) : browserPlanner && l.mode === "Walk" ? (
                            <div key={i}>
                              <p>
                                {l.from} → {l.to}
                              </p>
                              <button
                                disabled={busy}
                                onClick={() => road("Walk", i)}
                              >
                                {tr("Get walking directions")}
                              </button>
                              {!browserPlanner &&
                                modes.includes("Auto") &&
                                (i === 0 || i === r.legs.length - 1) && (
                                  <button
                                    disabled={busy}
                                    onClick={() => road("Auto", i)}
                                  >
                                    {tr("Replace walk with auto")}
                                  </button>
                                )}
                            </div>
                          ) : null,
                        )}
                        <Tips {...{ campus, r, user, mod }} />
                      </>
                    )}
                  </JourneyOptions>{" "}
                  <p>
                    {tr(
                      "Choose an option for steps. Labels compare these results only.",
                    )}
                  </p>
                  <details>
                    <summary>
                      <Info size={18} />
                      {tr("How reliability works")}
                    </summary>
                    {tr(
                      "Lowest score across all rides. Only journeys with evidence for every ride qualify. Three riders and six gaps within an hour required over 28 days, latest within a day. Score = 100 divided by one plus relative forecast error on two recent gaps. No operator history available. A corroborated delay beyond the connection margin caps the score at 49. Green starts at 80, amber at 50 and grey means unknown.",
                    )}
                  </details>
                </section>
              )}
            </>
          ) : tab === "Community" ? (
            <>
              {updates}
              <Tips {...{ campus, user, mod }} />
              {!user && account}
            </>
          ) : tab === "Privacy" ? (
            <>
              <h1>{tr("Privacy")}</h1>
              <p>
                {browserPlanner
                  ? tr(
                      "Schedule searches run on this device. For nearby departures your browser requests public feeds from reclaim.city without sending your itinerary.",
                    )
                  : tr(
                      "Search and trip coordinates go to our server and in Google mode to Google.",
                    )}{" "}
                {tr(
                  "Trip steps stay on this device until sign-out or completion. Optional street requests send endpoints to routing.openstreetmap.de. Profile details appear on tips only if you opt in.",
                )}{" "}
                {tr(
                  "Address searches in open mode go to Nominatim. Open and demo tiles reveal the map area to OpenStreetMap. We store account email, password hash, sessions, saved places, spending, community activity and trip status. Reports are pruned on new submissions after 28 days. Tips are public. GPS sharing stores the latest point until revoked or cleared. Anyone with the link can read it until expiry. Avoid posting addresses.",
                )}
              </p>
              <a href="https://policies.google.com/privacy">
                {tr("Google Privacy Policy")}
              </a>
            </>
          ) : tab === "Terms" ? (
            <>
              <h1>{tr("Terms")}</h1>
              <p>
                {tr(
                  "Verify schedules, fares and safe access independently. Sharing is not an emergency service. Submit only accurate observations. Using Google Maps features also binds you to the",
                )}{" "}
                <a href="https://maps.google.com/help/terms_maps/">
                  {tr("Google Maps terms")}
                </a>
                .
              </p>
            </>
          ) : !user ? (
            account
          ) : tab === "Trip" ? (
            me.trip ? (
              <Trip
                key={me.trip.id}
                owner={user}
                report={report}
                trip={me.trip}
                r={active}
                refresh={() => refresh()}
                complete={(id: number) => {
                  X(active?.fare);
                  setJourney(id);
                  T((current) => (current === "Trip" ? "Dashboard" : current));
                  setTimeout(
                    () => document.querySelector("#expenses")?.scrollIntoView(),
                    50,
                  );
                }}
              />
            ) : (
              <p>{tr("Start a trip from route details.")}</p>
            )
          ) : (
            <>
              <h1>
                {me.profile ? (
                  <>
                    {tr("Hello,")} {me.profile.name}
                  </>
                ) : (
                  tr("Daily commute")
                )}
              </h1>
              <div className="row shortcuts">
                <button className="primary" onClick={() => report()}>
                  {tr("Report bus")}
                </button>
                <button
                  onClick={() =>
                    document.querySelector("#expenses")?.scrollIntoView()
                  }
                >
                  {tr("Expenses")}
                </button>
                {me.trip && (
                  <button onClick={() => go("Trip")}>
                    {tr(me.trip.status)}
                  </button>
                )}
              </div>
              {me.pref && (
                <p>
                  {JSON.parse(me.pref.home).name || tr("Saved start")} →{" "}
                  {me.pref.campus}
                </p>
              )}
              {me.pref && (
                <div className="commute-actions">
                  <button className="primary" onClick={() => usual(false)}>
                    {tr("To")} {me.pref.campus}
                  </button>
                  <button onClick={() => usual(true)}>{tr("Back home")}</button>
                </div>
              )}
              <ClassPlan me={me} />
              <Settings
                profile={me.profile}
                mod={mod}
                refresh={async () => {
                  await refresh(true);
                  clear();
                }}
                language={language}
              />
              <Choice
                label={tr("Preferred campus")}
                value={campus}
                set={K}
                items={campuses.map((c) => c.name)}
              />
              <Picker
                label={tr("Private home, hostel or PG")}
                p={a?.p ? homeCandidate : a}
                otp={config.otp}
                pin={() => P("origin")}
                set={(p: Place) => {
                  clear();
                  A(p);
                }}
              />
              {me.reviewId && (
                <p>
                  {tr("Private review number")} · {me.reviewId}
                </p>
              )}
              {service.every(Boolean) && <p>{service.join(" · ")}</p>}
              {usualService?.leg && (
                <p>
                  {arrivalText(
                    usualService.leg,
                    arrivals[keyOf(usualService.leg)],
                    now,
                    tr,
                  )}
                </p>
              )}
              {service.every(Boolean) && <ReportSummary data={ev} />}
              <details>
                <summary>{tr("Edit usual bus")}</summary>
                {updates}
              </details>
              <button
                className="primary"
                disabled={(!homeCandidate && !me.pref) || (!!a?.name && !a.p)}
                onClick={async () => {
                  await api("save", {
                    home: homeCandidate ?? JSON.parse(me.pref.home),
                    campus,
                    service: service.every(Boolean) ? service : null,
                  });
                  await refresh();
                }}
              >
                {tr("Save start, campus & service")}
              </button>
              {me.pref && (
                <button
                  className="remove-commute"
                  onClick={async () => {
                    if (!window.confirm(tr("Delete saved commute?"))) return;
                    await api("forget");
                    await refresh();
                  }}
                >
                  {tr("Delete commute")}
                </button>
              )}
              <Spending
                journey={journey}
                budget={me.profile?.budget}
                clearJourney={() => {
                  setJourney(undefined);
                  X(undefined);
                }}
                seed={seed}
                rows={me.expenses}
                refresh={() => refresh()}
              />
              <Tips
                {...{ campus, user, mod }}
                r={usualService?.leg ? { legs: [usualService.leg] } : undefined}
              />
              <button
                onClick={async () => {
                  await api("logout");
                  try {
                    localStorage.removeItem("rm-trip-" + user);
                  } catch {}
                  location.reload();
                }}
              >
                {tr("Sign out")}
              </button>
            </>
          )}
          <footer>
            <button onClick={() => go("Privacy")}>{tr("Privacy")}</button>
            <button onClick={() => go("Terms")}>{tr("Terms")}</button>{" "}
            {config.otp && (
              <a href="https://github.com/reclaimchennai/India_GTFS">
                {tr("Reclaim · Vonter · India Metro (ODbL)")}
              </a>
            )}
            <a href="https://www.openstreetmap.org/copyright">
              {tr("© OpenStreetMap contributors")}
            </a>
          </footer>
        </section>
        <CityMap
          a={tab === "Trip" && me.trip ? tripPlaces[0] : a?.p ? a : undefined}
          b={tab === "Trip" && me.trip ? tripPlaces[1] : b?.p ? b : undefined}
          r={tab === "Trip" && me.trip ? active : mapped}
          arrivals={arrivals}
          config={config}
          picking={pin}
          pick={(p) => {
            if (p) {
              clear();
              (pin === "origin" ? A : D)({
                name: tr("Map pin ") + p.map((n) => n.toFixed(4)).join(", "),
                p,
              });
            }
            P("");
          }}
        />
      </main>
    </>
  );
}
createRoot(document.getElementById("root")!).render(
  location.hash.length === 65 ? (
    <Shared token={location.hash.slice(1)} />
  ) : (
    <>
      <BuildNotice />
      <App />
    </>
  ),
);
