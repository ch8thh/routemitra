import { Saved } from "./Saved.tsx";
import { createRoot } from "react-dom/client";
import { useState, useEffect, useRef } from "react";
import {
  Route as Logo,
  ArrowUpDown,
  LocateFixed,
  MapPin,
  ArrowRight,
  Bus,
  TrainFront,
  Footprints,
  Car,
  SlidersHorizontal,
} from "lucide-react";
import { CityMap } from "./map.tsx";
import { api, Choice, time, Trip, Tips, Spending, Shared } from "./ui.tsx";
import {
  campuses,
  compare,
  parse,
  duration,
  type Place,
  type Route,
} from "./core.ts";
import "@fontsource-variable/dm-sans";
import "./style.css";
const allModes = ["Bus", "Metro", "Walk", "Auto", "Other"];
const icons: any = { Bus, Metro: TrainFront, Walk: Footprints, Auto: Car };
const min = (ms: number) => Math.round(ms / 60000) + " min";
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
    S("Searching…");
    const t = setTimeout(async () => {
      try {
        const matches = await api("search", { q: p.name });
        if (current && rev === generation.current) {
          I(matches);
          S(matches.length ? "" : "No matches. Try a map pin.");
        }
      } catch (e) {
        if (current && rev === generation.current) S(String(e));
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
            placeholder="Address, stop or station"
            onChange={(e) => set({ name: e.target.value })}
          />
        </label>
        {locate && (
          <button aria-label="Device location" onClick={locate}>
            <LocateFixed />
          </button>
        )}
        <button aria-label={"Pin " + label} onClick={pin}>
          <MapPin />
        </button>
      </div>
      <small role="status">{state}</small>
      {otp && p?.name?.trim().length >= 3 && !p.p && (
        <button
          onClick={async () => {
            const seq = ++generation.current;
            S("Checking OpenStreetMap…");
            try {
              const hits = await api("address", { q: p.name });
              if (seq !== generation.current) return;
              I(hits);
              S(
                hits.length
                  ? "© OpenStreetMap contributors"
                  : "No address found. Try a pin.",
              );
            } catch {
              if (seq !== generation.current) return;
              S("Address search unavailable. Select a stop or use a pin.");
            }
          }}
        >
          Search address on OpenStreetMap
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
function App() {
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
        data.user !== config.user ||
        data.otp !== config.otp
      )
        await refresh(true, data);
      setLimited(false);
    } catch {
      setLimited(true);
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
    C(c);
    if (c.user) {
      const m = await api("me");
      M(m);
      if (init && m.pref) {
        K(m.pref.campus);
        if (m.pref.service) Y(JSON.parse(m.pref.service));
      }
    }
  }
  useEffect(() => {
    const error = (e: PromiseRejectionEvent) => {
      E(e.reason.message);
      B(false);
      if (!navigator.onLine) setLimited(true);
    };
    window.addEventListener("unhandledrejection", error);
    void check();
    return () => window.removeEventListener("unhandledrejection", error);
  }, []);
  const key = JSON.stringify(service);
  useEffect(() => {
    let on = true;
    Z(null);
    if (service.every((s) => s.trim())) {
      const load = () =>
        api("evidence", { service }).then((v) => {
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
  }, [key]);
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
      return E("Choose different places.");
    if (!x?.p || !y?.p)
      return E("Choose both places from suggestions or use the map.");
    const at = Date.parse(clock + ":00+05:30");
    if (!usual && when !== "Now" && !(at > Date.now()))
      return E("Choose a future date and time in IST.");
    const request = rev.current;
    B(true);
    const results = await api("plan", {
      a: x,
      c: y,
      time: usual || when === "Now" ? undefined : at,
      when: usual ? "Now" : when,
      order,
      modes,
      auto: modes.includes("Auto"),
    });
    if (request === rev.current) {
      R(results);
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
  if (limited && (!config || tab === "Plan")) return <Saved retry={check} />;
  if (!config) return <p role="alert">{msg || "Opening RouteMitra…"}</p>;
  const { user, mod } = config;
  const ranked = compare(routes || [], budget, modes, order);
  const r = ranked[selected]?.r;
  const mapped = routes?.find((v) => v.legs === r?.legs);
  const fare = (v: Route) =>
    v.fare == null ? "Fare unavailable" : "₹" + v.fare.toFixed(2);
  const account = (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        await api(
          (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ||
            "login",
          Object.fromEntries(data),
        );
        await refresh(true);
      }}
    >
      <h2>Student account</h2>
      <label>
        Email
        <input required type="email" name="email" />
      </label>
      <label>
        Password · 10+ characters
        <input required type="password" name="password" minLength={10} />
      </label>
      <button className="primary" value="login">
        Sign in
      </button>
      <button value="register">Register</button>
    </form>
  );
  const updates = (
    <section>
      <h2>BMTC arrivals</h2>
      <p>
        Enter the service you observed. Match the line, headsign and boarding
        stop exactly to match an itinerary.
      </p>
      {service.map((s, i) => (
        <input
          key={i}
          aria-label={["Bus route", "Direction", "Stop"][i]}
          placeholder={["Bus route", "Direction", "Stop"][i]}
          value={s}
          onChange={(e) =>
            Y(service.map((v, j) => (i === j ? e.target.value : v)))
          }
        />
      ))}
      {user && (
        <button
          disabled={!service.every(Boolean)}
          onClick={async () => {
            await api("report", { service });
            Z(await api("evidence", { service }));
          }}
        >
          Bus just arrived
        </button>
      )}
      <p>
        {ev?.latest
          ? "Observed " +
            time(ev.latest) +
            " · " +
            min(Date.now() - ev.latest) +
            " ago · " +
            ev.count +
            " events in 7 days" +
            (Date.now() - ev.latest > 3600000 ? " · stale" : "")
          : "Community update unavailable"}
      </p>
      {ev?.score != null ? (
        <p>
          Estimated wait {ev.wait} min · held-out gap error {ev.mae} min ·
          regularity {ev.score}/100
        </p>
      ) : (
        <p>Insufficient independent reports. No official live feed.</p>
      )}
    </section>
  );
  return (
    <>
      <header>
        <strong>
          <Logo />
          RouteMitra
        </strong>
        <nav>
          {["Plan", "Dashboard", "Community", "Trip"].map((t) => (
            <button key={t} aria-pressed={tab === t} onClick={() => go(t)}>
              {t}
            </button>
          ))}
        </nav>
      </header>
      <main>
        <section className="panel" ref={ref}>
          <small className="flag">
            {config.otp
              ? "Bengaluru · Reclaim GTFS"
              : config.live
                ? "Google Maps · Bengaluru"
                : "Demo data · simulated trips"}{" "}
            / IST
          </small>
          {msg && (
            <p className="error" role="alert">
              {msg}
            </p>
          )}
          {tab === "Plan" ? (
            <>
              <h1>Plan your commute</h1>
              <div className="places">
                <Picker
                  otp={config.otp}
                  label="From"
                  p={a}
                  set={(p: Place) => {
                    clear();
                    A(p);
                  }}
                  pin={() => P("origin")}
                  locate={() => {
                    const deny = () =>
                      E(
                        "Location unavailable. Search manually or pin the map.",
                      );
                    if (!navigator.geolocation) return deny();
                    navigator.geolocation.getCurrentPosition(
                      (pos) => {
                        clear();
                        A({
                          name: "My location",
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
                  aria-label="Swap"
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
                  label="To"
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
                  Try{" "}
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
              <div className="row">
                <Choice
                  label="Travel time"
                  items={["Now", "Depart at", "Arrive by"]}
                  value={when}
                  set={(s: string) => {
                    clear();
                    W(s);
                  }}
                />
                <label>
                  Max fare ₹
                  <input
                    type="number"
                    min="0"
                    placeholder="Any"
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
                  Date and time IST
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
              <details>
                <summary>
                  <SlidersHorizontal /> Modes & preferences
                </summary>
                <div className="row">
                  {allModes.map((m) => (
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
                      {m}
                    </button>
                  ))}
                </div>
                <Choice
                  label="Sort by"
                  items={["Quickest", "Fewer transfers", "Less walking"]}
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
                {busy ? "Finding routes…" : "Find routes"}
                <ArrowRight />
              </button>
              <details>
                <summary>Ask in plain English</summary>
                <label>
                  Request
                  <textarea
                    placeholder="Get me to MSRIT before 9 am for under ₹50"
                    value={query}
                    onChange={(e) => Q(e.target.value)}
                  />
                </label>
                <button
                  onClick={() => {
                    const v = parse(query);
                    clear();
                    if (v.from) A({ name: v.from } as Place);
                    D(
                      campuses.find(
                        (p) => p.name.toLowerCase() === v.to?.toLowerCase(),
                      ) || ({ name: v.to || "" } as Place),
                    );
                    W(v.when);
                    H(v.clock);
                    F(v.budget);
                    O(v.order);
                    U(
                      /bus only/i.test(query)
                        ? ["Bus", "Walk"]
                        : /metro only/i.test(query)
                          ? ["Metro", "Walk"]
                          : config.otp
                            ? allModes.filter((m) => m !== "Auto")
                            : allModes,
                    );
                    E(
                      "Review places, date, modes and budget. Confirm with Find routes.",
                    );
                  }}
                >
                  Fill form
                </button>
              </details>
              {routes && (
                <section id="results">
                  {config.otp && (
                    <p>
                      Reclaim schedules and fare estimates may differ from
                      actual service. Only recent GPS matches are shown.
                    </p>
                  )}
                  <h2>{ranked.length} options returned</h2>
                  {!ranked.length && (
                    <p>No matching trips. Check filters, time or coverage.</p>
                  )}
                  {routes.some((r) => r.fare == null) && (
                    <p>
                      Unknown fares excluded from price comparisons and budget
                      searches.
                    </p>
                  )}
                  {!ranked.some((x) => x.r.score != null) && (
                    <p>Most Reliable · insufficient evidence</p>
                  )}
                  {modes.includes("Auto") &&
                    !routes.some((v) =>
                      v.legs.some((l) => l.mode === "Auto"),
                    ) && <p>Auto connection unavailable</p>}
                  {ranked.map(({ r: v, labels }, i) => (
                    <button
                      key={i}
                      className="option"
                      aria-pressed={selected === i}
                      onClick={() => {
                        J(i);
                        V(true);
                      }}
                    >
                      <small>{labels}</small>
                      <div className="spread">
                        <strong>{min(duration(v))}</strong>
                        <b>{fare(v)}</b>
                      </div>
                      <div className="row">
                        {v.legs.map((l, j) => {
                          const Icon = icons[l.mode] || Bus;
                          return (
                            <span key={j}>
                              <Icon />
                              {l.mode === "Walk"
                                ? l.meters + " m"
                                : l.trip
                                  ? l.line
                                  : l.mode}
                            </span>
                          );
                        })}
                      </div>
                      Arrive {time(v.end)} · {v.changes} transfer(s) · walk{" "}
                      {v.walk} m{v.score != null && " · " + v.score + "/100"}
                    </button>
                  ))}
                  <p>
                    Choose an option for steps. Labels compare these results
                    only.
                  </p>
                  <details>
                    <summary>How reliability works</summary>Lowest score across
                    all rides. Only journeys with evidence for every ride
                    qualify. Three riders and six gaps within an hour required
                    over seven days, latest within a day. Score = 100 divided by
                    one plus relative forecast error on two recent gaps. No
                    operator history available.
                  </details>
                  {detail && r && (
                    <article>
                      <button
                        onClick={() =>
                          document
                            .querySelector("aside")
                            ?.scrollIntoView({ block: "center" })
                        }
                      >
                        View on map
                      </button>
                      <button
                        onClick={() => {
                          V(false);
                          document.querySelector("#results")?.scrollIntoView();
                        }}
                      >
                        Back to comparison
                      </button>
                      <h2>
                        {min(duration(r))} · {fare(r)}
                      </h2>
                      <p>
                        {r.source} · {time(r.at)} · total fare only
                      </p>
                      {config.live && (
                        <p>
                          Walking directions may omit sidewalks or pedestrian
                          paths. Check conditions before crossing.
                        </p>
                      )}
                      <ol>
                        {r.legs.map((l, i) => (
                          <li key={i}>
                            {l.start >
                              (r.legs[i - 1]?.end || r.start) + 30000 && (
                              <p>
                                Wait{" "}
                                {min(l.start - (r.legs[i - 1]?.end || r.start))}
                              </p>
                            )}
                            <b>
                              {l.mode} · {l.line}
                            </b>{" "}
                            {l.head && "toward " + l.head}
                            <p>
                              {time(l.start)} {l.from} → {time(l.end)} {l.to}
                            </p>
                            {config.otp && l.trip && (
                              <p>
                                {l.realtime
                                  ? "Reclaim prediction · check stop display"
                                  : "Scheduled"}
                                {l.mode === "Metro" &&
                                  " · Platform " +
                                    (l.platform ||
                                      "unavailable · follow station signs")}
                              </p>
                            )}
                            {l.directions?.length ? (
                              <details>
                                <summary>Directions</summary>
                                {l.directions.map((s, i) => (
                                  <p key={i}>{s}</p>
                                ))}
                              </details>
                            ) : null}
                            {l.mode === "Bus" && (
                              <p>
                                {l.community?.latest
                                  ? "Community · " +
                                    time(l.community.latest) +
                                    " · " +
                                    min(Date.now() - l.community.latest) +
                                    " ago · " +
                                    l.community.count +
                                    " events" +
                                    (Date.now() - l.community.latest > 3600000
                                      ? " · stale"
                                      : "") +
                                    (l.community.wait != null
                                      ? " · typical wait estimate " +
                                        l.community.wait +
                                        " min · test error " +
                                        l.community.mae +
                                        " min"
                                      : " · insufficient evidence")
                                  : "Community arrivals unavailable"}
                              </p>
                            )}
                            {l.agency && (
                              <a
                                href={
                                  l.url?.startsWith("https://")
                                    ? l.url
                                    : undefined
                                }
                              >
                                {l.agency}
                              </a>
                            )}
                          </li>
                        ))}
                      </ol>
                      <button
                        className="primary"
                        onClick={async () => {
                          if (user) {
                            if (
                              me.trip &&
                              !confirm(
                                "End the current trip and revoke its link?",
                              )
                            )
                              return;
                            await api("start");
                            G(r);
                            setTripPlaces([a, b]);
                            await refresh();
                          }
                          go("Trip");
                        }}
                      >
                        {user ? "Start trip" : "Sign in for trip mode"}
                      </button>
                      <button
                        onClick={() => {
                          X(r.fare);
                          go("Dashboard");
                        }}
                      >
                        Log expense
                      </button>
                      <Tips {...{ campus, r, user, mod }} />
                    </article>
                  )}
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
              <h1>Privacy</h1>
              <p>
                Search and trip coordinates go to our server and in Google mode
                to Google. Address searches in open mode go to Nominatim. Open
                and demo tiles reveal the map area to OpenStreetMap. We store
                account email, password hash, sessions, saved places, spending,
                community activity and trip status. Reports are pruned on new
                submissions after seven days. Tips are public. GPS sharing
                stores the latest point until revoked or cleared. Anyone with
                the link can read it until expiry. Avoid posting addresses.
              </p>
              <a href="https://policies.google.com/privacy">
                Google Privacy Policy
              </a>
            </>
          ) : tab === "Terms" ? (
            <>
              <h1>Terms</h1>
              <p>
                Verify schedules, fares and safe access independently. Sharing
                is not an emergency service. Submit only accurate observations.
                Using Google Maps features also binds you to the{" "}
                <a href="https://maps.google.com/help/terms_maps/">
                  Google Maps terms
                </a>
                .
              </p>
            </>
          ) : !user ? (
            account
          ) : tab === "Trip" ? (
            me.trip ? (
              <Trip trip={me.trip} r={active} refresh={() => refresh()} />
            ) : (
              <p>Start a trip from route details.</p>
            )
          ) : (
            <>
              <h1>Daily commute</h1>
              {me.pref && (
                <>
                  <button className="primary" onClick={() => usual(false)}>
                    To {me.pref.campus}
                  </button>
                  <button onClick={() => usual(true)}>Back home</button>
                  <button
                    onClick={async () => {
                      await api("forget");
                      await refresh();
                    }}
                  >
                    Delete commute
                  </button>
                </>
              )}
              <Choice
                label="Preferred campus"
                value={campus}
                set={K}
                items={campuses.map((c) => c.name)}
              />
              <p>Start · {a?.name || "Choose an origin in Plan"}</p>
              {updates}
              <button
                disabled={!a?.p}
                onClick={async () => {
                  await api("save", {
                    home: a,
                    campus,
                    service: service.every(Boolean) ? service : null,
                  });
                  await refresh();
                }}
              >
                Save start, campus & service
              </button>
              <Spending
                seed={seed}
                rows={me.expenses}
                refresh={() => refresh()}
              />
              <Tips {...{ campus, user, mod }} />
              <button
                onClick={async () => {
                  await api("logout");
                  location.reload();
                }}
              >
                Sign out
              </button>
            </>
          )}
          <footer>
            <button onClick={() => go("Privacy")}>Privacy</button>
            <button onClick={() => go("Terms")}>Terms</button>{" "}
            {config.otp && (
              <a href="https://github.com/reclaimchennai/India_GTFS">
                Reclaim · Vonter · India Metro (ODbL)
              </a>
            )}
            <a href="https://www.openstreetmap.org/copyright">
              © OpenStreetMap contributors
            </a>
          </footer>
        </section>
        <CityMap
          a={tab === "Trip" && me.trip ? tripPlaces[0] : a?.p ? a : undefined}
          b={tab === "Trip" && me.trip ? tripPlaces[1] : b?.p ? b : undefined}
          r={tab === "Trip" && me.trip ? active : mapped}
          config={config}
          picking={pin}
          pick={(p) => {
            if (p) {
              clear();
              (pin === "origin" ? A : D)({
                name: "Map pin " + p.map((n) => n.toFixed(4)).join(", "),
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
    <App />
  ),
);
