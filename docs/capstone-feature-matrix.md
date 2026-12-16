# Capstone feature matrix

The baseline is GitHub commit `011ccd1`. This maps the supplied brief for AEC17, including all eight selected activity-book revisions. Separate copies of the blueprint and activity book were unavailable. “Implemented” describes the preview branch. Production promotion and physical-device checks are separate below. Original status comes from source inspection, with guest planning also checked against the public site.

Client file names are relative to `src/client/`, shared modules to `src/shared/`, and account.ts to `src/server/`. Test references are relative to `tests/`. **B** means browser/browser.mjs, **C** browser/capstone.mjs, **G** browser/otp-browser.mjs, **A** browser/account.mjs, **S** browser/standalone.mjs, **F** browser/saved-browser.mjs, **U** test.ts, **T** capstone.ts and **R** render.mjs with render.tsx. **W** means worker.mjs against disposable Wrangler D1. “Inspection” identifies a code path without a direct automated assertion.

| Requirement | Original | Branch | Source | Coverage | Remaining limitation |
|---|---|---|---|---|---|
| Student planner, guest access and existing accounts | Implemented | Preserved | app.tsx, SignIn.tsx, account.ts | A B U T | Private writes require service access |
| Browser GTFS scan, compression, caching and daily updates | Implemented | Preserved | transit.worker.ts, deploy/pack.py, .github/workflows/refresh.yml | G S T | Published calendar and coverage limits |
| Private saved home, campus and one-tap trips both ways | Implemented | Improved | app.tsx, account.ts | B C T | One saved pair, MSRIT only |
| Four typed bus observations and delay duration | Arrived only | Implemented | Commute.tsx, account.ts | T all types, C delayed | Self-reported |
| Report shortcut, route and active-trip prefilling, corrections | Manual entry | Implemented | app.tsx, ui.tsx, Commute.tsx | C selected service, active by inspection | Manual corrections clear trip ID |
| Line, direction, stop, GTFS IDs, user and timestamp | Text and user | Improved | transit.worker.ts, account.ts | T C | Ambiguous manual names may lack IDs |
| Optional proximity check | Missing | Implemented | Commute.tsx, core.ts | T distance, consent by inspection | Client assertion, no coordinates in report |
| Cross-device recent reports, age and service filtering | Counts only | Implemented | account.ts, Commute.tsx, Journey.tsx | T C W | Last eight reports within an hour, pending Worker release |
| Deduplication, rate limits, retention | Basic | Improved | account.ts, server.ts, worker/index.ts | T U | Account diversity cannot prove unique people |
| Historical wait, direction, weekday, time and freshness | Basic mean gaps | Improved | core.ts, account.ts | T U | A sparse sample falls back to broader periods |
| Recent delay and independent evidence | Missing | Implemented | core.ts, Commute.tsx | T | Median is service-level, not a specific bus ETA |
| Reclaim feed, scheduled fallback and headways | Feed and schedule | Improved | arrivals.ts, buses.worker.ts, transit.worker.ts, useBuses.ts | U G S T | Headways within one calendar and pattern |
| Wait, confidence, observation count, timestamp, source and holdout MAE | Partial | Implemented | core.ts, Commute.tsx, Journey.tsx | U T | Only two held-out gaps per eligible sample. No field accuracy measurement |
| Time, fare, modes, changes, walking and filters | Implemented | Improved | Journey.tsx, app.tsx, core.ts | B G R U | Results limited to scan candidates |
| Larger fare and duration, combined labels and explanations | Partial | Improved | Journey.tsx, style.css | B G R | Unknown fares excluded from price ranking |
| Cheapest, Fastest and Most Reliable ordering | Labels | Improved | core.ts, app.tsx | T U R | Unknown reliability never receives the badge |
| Colour and text indicators, help, delay and transfer risk | Numeric score | Improved | core.ts, Journey.tsx, app.tsx | T R | Requires evidence for all rides |
| Bus, metro, walking and transfers | Implemented | Preserved | transit.worker.ts, map.tsx, Journey.tsx | G S T F | Straight access estimates can cross barriers |
| Auto only, first/last mile for bus or metro | Missing in browser mode | Implemented with limits | streets.ts, app.tsx | T mocked OSRM | Explicit request, existing access links only, car-time proxy, fare unknown |
| Name, branch, year, graduation, optional setup and editing | Missing | Implemented | Commute.tsx, account.ts | C T R | Account required to save |
| Preferred modes, first class, budget, buffer, IST | Missing | Implemented | Commute.tsx, core.ts | T C | One first class per weekday, no academic holiday calendar |
| Personal greeting, next class, departure suggestion and empty states | Missing | Implemented | app.tsx, Commute.tsx | T next class, C greeting, departure by inspection | Requires routable saved place and future timetable |
| Dashboard usual service, reports, tips, spending and active status | Partial | Improved | app.tsx, transit.worker.ts, ui.tsx | B C T | Service resolution requires unique match |
| Tips ownership, voting, flagging and moderation | Implemented | Preserved | account.ts, ui.tsx | U T | Moderation depends on a configured reviewer |
| Campus, bus, station, transfer and gate topics | Text | Improved | ui.tsx, account.ts | T tip storage, topic buttons by inspection | Stable context for tracked buses, other topics use text |
| Ranking, relevance, recency, filters and sorting | Ranking only | Improved | ui.tsx | R controls, ranking by inspection | No automated truth check |
| Profile visibility and senior verification | Missing | Implemented | Commute.tsx, ui.tsx, account.ts | T verification and approval authorization | Requires independent private review and periodic rechecking |
| Daily chart, this week and prior week | Missing | Implemented | ui.tsx, core.ts, style.css | T R C | Only logged amounts, prior week is a full week |
| Monthly totals, history, modes, budget and warning | Partial | Implemented | ui.tsx, Commute.tsx, account.ts | B C T | Same budget used when browsing past months |
| Manual expense CRUD and integer paise | Implemented | Preserved | account.ts, ui.tsx | B U T | Actual amount comes from the student |
| Completed trip expense suggestion and deduplication | Manual only | Implemented | ui.tsx, app.tsx, account.ts | C T | Prompt is transient until confirmed |
| Bus pass and pay-per-ride metro comparison | Flat cost | Improved | core.ts, ui.tsx | T B | User checks price and eligibility |
| Language toggle, settings, persistence, errors and Kannada typography | Missing | Implemented | language.tsx, kn.json, style.css, public/fonts | R C | External notices, OSRM terms and user content may remain in original language. Native-speaker review pending |
| Directions, boarding, alighting, platforms and map | Partial | Improved | Journey.tsx, map.tsx, streets.ts | F G U T | Street service optional. Platforms need feed data |
| Real landmarks and gates | Partial | Conditional | Journey.tsx, streets.ts, ui.tsx | Inspection | Mapped street and stop names or attributed tips only. No independently verified gate inventory |
| Persistent steps, next connection and completion | Volatile | Implemented | app.tsx, ui.tsx | C B | This device and account only |
| GPS progress, accuracy, deduplication, alighting, transfer and destination | Basic | Improved | core.ts, ui.tsx | T alert logic, B GPS, C denial | Foreground only. User advances steps |
| Private sharing, check-in, revoke and expiry | Implemented | Improved | account.ts, ui.tsx, app.tsx | B C T U | Native share and clipboard depend on browser |
| Recipient status, ETA, stale location, opt-in and stopping publication | Partial | Improved | account.ts, ui.tsx, worker/index.ts | T C | ETA is planned, recipient polls every 15 seconds |
| Evening reminder and emergency disclosure | Partial | Implemented | app.tsx, core.ts, ui.tsx | T C | No safety rating or emergency response |
| Plain English intent, saved places, dates, budget, ranking, modes and review | Partial | Improved | core.ts, app.tsx | T U | Limited grammar, user confirms before routing |
| Mobile and desktop layout, map, fallback and errors | Implemented | Improved | style.css, app.tsx, Saved.tsx | A B C G S F | Chromium widths do not replace iOS or Android field testing |
| Backward-compatible D1 and local migrations | Initial schemas | Implemented | worker/migrations/0002_commute.sql, migrations/002.sql, server.ts | T both schemas, U Express, W runtime | Production migration pending |
| Hosted architecture, deployment and preview | Existing | Preview branch | vercel.ts, worker/wrangler.jsonc, .github/workflows | Checks workflow and Vercel status | Production release requires Cloudflare access |
| Activity documentation and evaluation | Technical guides | Added | README.md, docs/capstone-implementation.md | Inspection | Automated checks only. No usability study |

The student marketplace, bots, buddy matching, rewards, voice assistant, QR boards and native app remain out of scope. The release procedure and verification responsibilities are in [production.md](production.md#capstone-release).
