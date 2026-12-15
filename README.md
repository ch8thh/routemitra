# routemitra
[Saved journeys and automatic switching on Vercel](SHOWCASE.md)

**Bengaluru bus and metro routing without Google billing** — [OpenTripPlanner setup and restart guide](OPEN-DATA.md).

RouteMitra is a Bengaluru student commute planner. The default is **fixture mode**. All services, paths, stops, prices and times in that mode are synthetic. Do not navigate with them.

## Local run

Use Node 26 (tested with 26.13.1), npm and a writable project directory. Run from this directory.

```sh
npm ci
cp .env.example .env
npm run build
npm start
```

Open http://127.0.0.1:3000. Startup applies 001.sql in a transaction to a new SQLite file. No external database or test account required. Register on Dashboard using a password of 10–128 characters. Rebuild after client edits and restart after server edits. Use separate DB paths for fixtures and real users.

```sh
npm run lint
npm run typecheck
npm test
npm run build
```

For browser tests start a separate disposable server with the first command, then run the second in another shell. Chromium must be installed. Override CHROME if necessary. These checks create accounts and test data.

```sh
PORT=3012 PROVIDER=fixture DB=:memory: node server.ts
BASE_URL=http://127.0.0.1:3012 CHROME=/usr/bin/chromium npm run browser
```

## Walkthrough

1. Choose Indiranagar Metro in Plan. MSRIT is selected. Find routes. The fixture offers 33 minutes at ₹45, 43 at ₹25 and 50 with unknown fare. Selecting an option changes the path. Inspect the demo transfer, then swap for the return. Try MG Road to Indiranagar Metro separately.
2. Try “Get me to MSRIT before 9 am tomorrow for under ₹50”. Choose Fill form, review the IST date, select missing suggestions and confirm. Strictly under ₹50 becomes ₹49.99. Common English phrases, today, tomorrow, ISO dates, bus only, metro only, fewer transfers and less walking are supported. Review unsupported language manually.
3. Register, set a home origin in Plan and save it on Dashboard. Enter an optional route, headsign and stop together. Use Community to report or post a tip. In fixture mode try Demo C / Demo D / Demo Junction. Search again to refresh evidence. A report records a rider assertion, with no operator authentication.
4. Log actual expenses. Mixed entries count towards totals only. A comparison uses the chosen month's average single-mode expense times days times rides per day. Enter your own applicable monthly cost, including expected top-ups. Current official eligibility and pricing have not been established.
5. Select a route and start a trip. Keep Trip open. Use manual controls or enable foreground GPS alerts. Alerts use approximate distance to the current step endpoint (350 m), including alighting points. Intermediate stops are unavailable. GPS does not advance steps automatically. Check the stop name yourself. Background tabs, locked phones, power saving and denied permissions can interrupt updates. No push, emergency response or guaranteed delivery.
6. Create a link only for a trusted recipient. Copy it to a separate browser. The fragment contains a random bearer secret. The server stores its hash. Status and time are shared for two hours. GPS requires a separate opt-in and sends at most once per 15 seconds on position changes. The recipient polls every 15 seconds and sees a stale indicator after 90 seconds. Stopping GPS leaves the last point visible until revocation or expiry. New links replace previous links. Ending or marking arrival revokes immediately. Reloading loses in-memory steps and the copyable URL. An active trip can still be checked in, revoked or ended.

## Original Google provider decision (before the open-data integration)

Checked December 2026. No credentials were present. No live operator coverage is claimed.

* The [BMTC catalog](https://mobilitydatabase.org/feeds/gtfs/mdb-2595) lists a third-party schedule snapshot. We could not establish a compatible, current, redistribution-cleared BMTC and BMRCL pair with reliable timings. OpenTripPlanner would require licensed feeds, street graph builds, updates and server capacity. No realtime feed is enabled.
* Google offers [transit routing](https://developers.google.com/maps/documentation/routes/transit-route), [Text Search](https://developers.google.com/maps/documentation/places/web-service/text-search) and a [JS map](https://developers.google.com/maps/documentation/javascript/load-maps-js-api) without maintaining schedules. Coverage and fare availability depend on the query. Google mode uses only Google for display of Google results. See [Routes policies](https://developers.google.com/maps/documentation/routes/policies) and [Places policies](https://developers.google.com/maps/documentation/places/web-service/policies). Keep attribution, operator links, Privacy and Terms visible. No disk cache of Google responses. Saved Google starts use only place IDs, resolved with Place Details. Rider-entered data and explicitly saved pins are separate.
* Fixture maps use Leaflet and [OpenStreetMap](https://www.openstreetmap.org/copyright) under the [tile policy](https://operations.osmfoundation.org/policies/tiles/). Internet required for tiles. No bulk tile fetching. [MSRIT campus centre](https://mapcarta.com/W166365464) is 13.03092, 77.56523 from [OSM way 166365464](https://www.openstreetmap.org/way/166365464). This is a campus point, not a verified entrance. Add checked campuses to campuses in core.ts with unique names. The UI uses the preferred campus for tips, including when planning unrelated trips.

### Owner setup

Only the owner should activate billing. Enable Routes API, Places API (New) and Maps JavaScript API. Set PROVIDER=google and use a fresh DB. Restrict GOOGLE_SERVER_KEY to server egress IPs and Routes and Places API (New). Restrict GOOGLE_BROWSER_KEY to Maps JavaScript API and exact website referrers such as https://commute.example.org/* and a separate development key for http://127.0.0.1:3000/*. Browser keys are public by design. Never expose the server key. Set daily quotas and alerts before running tests. Restart the app, then run `npm run smoke` only if authorised to make billable calls. It uses three text searches and up to six routing calls. Check returned counts and manually inspect the boarding stops, agencies, line, direction, walking steps and transfers for both MSRIT directions and Jayanagar to Indiranagar during operating hours.

[India SKU list](https://developers.google.com/maps/billing-and-pricing/pricing-india) for eligible customers, indicative USD per 1,000 after monthly free events, first paid tier. Confirm actual SKUs and eligibility in Cloud Console.

| SKU | Free events | USD |
|---|---:|---:|
| Dynamic Maps | 70,000 | 2.10 |
| Compute Routes Essentials | 70,000 | 1.50 |
| Place Details Essentials | 70,000 | 1.50 |
| Text Search Pro | 35,000 | 9.60 |

A small pilot below all applicable caps could cost $0 in API charges. Hosting, taxes, higher SKU requests and other regions vary. Typing pauses of 350 ms can each trigger a search. A plan uses one transit query plus at most one driving query for an optional last mile from the first option. Driving time is an auto proxy with no pickup wait, vehicle, price or booking. Budget filters exclude unknown totals. Upstream options may be incomplete. No implicit fixture fallback on failure. Search bounds are 12.7–13.3 N and 77.3–77.9 E.

## Data and operations

* core.ts holds shared types, ranking, English parsing and the baseline. provider.ts handles Google and fixtures. server.ts validates requests and scopes private queries by session. app.tsx, map.tsx and ui.tsx render the client. SQLite migration version is in PRAGMA user_version.
* Timings use epoch milliseconds and display IST. Transit anchors come from stop timestamps and walking steps use static durations. Gaps count as waiting. Google data is labelled provider timing, with no claim of independent realtime verification. Comparisons use returned, filtered routes. Ties use duration then serialized steps. Only known INR totals enter fare comparisons.
* Community evidence uses a seven-day window grouped by lowercased service, headsign and stop. Accounts can submit once per minute and once per service per five minutes. Nearby reports within two minutes are treated as a cluster. Require three distinct accounts, six usable gaps of at most one hour and evidence within 24 hours. Estimate typical wait as half the training mean gap assuming regular service. Hold out the latest two gaps for mean absolute error. Regularity = 100 / (1 + error / training mean). Take the lowest score over rides only when all have evidence. No operator punctuality history is available. Sparse reporting, time of day, fake accounts and missed buses bias this estimate. Only synthetic holdouts have been tested.
* Deploy one Node process behind same-host HTTPS with a private persistent SQLite volume, file permissions limited to the service user, encrypted backups and no body or precise location logs. Set NODE_ENV=production for Secure cookies. Set TRUST_LOCAL_PROXY=1 only when a trusted loopback proxy overwrites forwarding headers. Serve root and /api together. No cross-origin API. Use an external shared limiter and managed relational storage before scaling horizontally. Current per-IP limits are 120 API calls, 10 authentication attempts and 30 grouped search/plan/community writes per minute. Rate limits reset on restart.
* Set MODERATOR_ID to the numeric ID of an owner-controlled registered account after verifying it in SQLite. Restart to enable flag counts, hide and restore in Community. Sessions last seven days. Passwords use salted scrypt. No email verification, recovery or automated abuse detection. Review public privacy terms, retention, provider obligations and moderation processes before public deployment. Delete personal data manually on verified requests. Account and expense records persist until removed.
* UI uses Impeccable's task-oriented hierarchy, TasteSkill's white and blue palette and responsive checks, plus the fixed pin, keyboard pan and confirm pattern from [kokonutd's Location Picker](https://21st.dev/community/components/kokonutd/kokonut-location-picker/default). The map SDK handles panning. No motion library required. The marketing-page gate flags the labelled demo, missing hero, motion and section grid. Those conventions do not fit the commuter workflow.
