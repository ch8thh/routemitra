# RouteMitra production

[Public planner](https://routemitra-six.vercel.app/) · [Feed manifest](https://routemitra-six.vercel.app/transit/manifest.json)

```mermaid
flowchart LR
  Reclaim[India_GTFS] --> Actions[Daily validation and packing]
  Actions --> Main[GitHub main]
  Main --> Vercel
  Vercel -->|app and compressed indexes| Browser
  Browser -->|local messages| Planner[Web Worker]
  Browser -->|map tiles| OSM
  Browser -->|same-origin API| Vercel
  Vercel -->|HTTPS rewrite| Worker[Cloudflare Worker]
  Worker --> D1[(D1)]
  Worker --> Nominatim
  Browser --> GPS[Reclaim trip updates and vehicle positions]
```

## Journeys

The previous Vercel site had no remote API and fell back to dated saved journeys. Express, SQLite and a Java OTP graph lived on a development machine. The production build sets VITE_PLANNER=browser. It runs independently of those processes. Local OTP and the fixture server remain available for development.

The first stop lookup loads stops.bin (~294 KiB). A planning request loads network.bin (~3.1 MiB compressed, ~27 MB JSON before parsing) once per worker. Selected alternatives fetch separate geometry and fare shards. A bounded in-memory cache reuses these files. Allow additional memory for parsed data. A fresh browser needs internet access. Schedule search works during API outages. A map pin works without address search.

A RAPTOR-style algorithm scans reachable route patterns in up to four rounds. Each round boards one more service, keeps the earliest arrival per stop (latest departure for arrive-by) and adds nearby transfers. IST service days include adjacent dates for overnight stop times. Results include up to two distinct line sequences per round within six hours. Recommendations compare returned candidates. The search can discard slower, cheaper or shorter-walking labels. It does not optimize every possible fare.

Access and egress use a 1,250 m radius. Transfer links cover 350 m. Straight-line distances are multiplied by 1.3 and divided by 1.2 m/s, with a transfer buffer and GTFS minimums. Walk-only candidates are limited to 2 km estimated. These lines cannot verify roads, gates or pedestrian crossings. Check access before travel. Transit paths use clipped shapes or stop connections. Fares use unambiguous INR matches and through metro zones. Missing prices remain unavailable. Platform numbers require source data. Frequency-based departures are estimates.

[reclaim.city](https://maps.reclaim.city/bengaluru/) provides [trip updates](https://maps.reclaim.city/bengaluru/rt/trip_updates.json) and [vehicle positions](https://maps.reclaim.city/bengaluru/rt/vehicle_positions.json). For visible searches within 90 minutes of boarding, a browser worker requests both public, compressed city feeds without sending search coordinates or account cookies. The public endpoints see the browser IP. One snapshot serves all alternatives. Refreshes are spaced at least 45 seconds apart, pause in hidden tabs and back off after failures. Repeated checks use mobile data. No paid provider, server process on a personal device or additional Worker binding is needed.

The packer retains source trip, route, stop and sequence identifiers. Match by trip and IST service date, checking route and stop sequence where supplied. Additional services are labelled separately and require the same route and both stops in order, with boarding within 15 minutes of the scheduled ride. Discard feed snapshots and individual reports aged five minutes or more on refresh. Show GPS timestamps only for actual fixes. Scheduled times remain visible during outages. Predictions supplement the timetable. They do not recalculate transfers, fares or rankings. Check transfer feasibility if the bus is delayed. OTP remains the optional mode for realtime timetable adjustments, alerts, street directions and auto connections. No guaranteed upstream quota or service availability. See [source attribution and usage policies](open-data.md).

## Development and deployment

Use Node 26 and Chromium. Run the following from the repository root.

```bash
npm ci
VITE_PLANNER=browser npm run check
npx vite preview --port 4182
# Second terminal
BASE_URL=http://localhost:4182 npm run otp:test
BASE_URL=http://localhost:4182 node tests/browser/standalone.mjs
```

For local D1, apply migrations and use a disposable local secret. Keep worker/.dev.vars private.

```bash
npx wrangler d1 migrations apply routemitra --local --config worker/wrangler.jsonc
printf 'PEPPER=%s\n' "$(openssl rand -hex 48)" > worker/.dev.vars
npx wrangler dev --config worker/wrangler.jsonc
```

For a new deployment create a Workers Free D1 database named routemitra, replace the binding ID in worker/wrangler.jsonc and set PEPPER once using Wrangler secret put. Never overwrite the existing pepper during deploys. D1 accounts use salted PBKDF2 with a server-side HMAC pepper. Losing it invalidates existing passwords. MODERATOR_ID is optional. Local SQLite accounts and password hashes remain separate. No personal database is included in the repository.

```bash
npx wrangler d1 migrations apply routemitra --remote --config worker/wrangler.jsonc
npx wrangler deploy --config worker/wrangler.jsonc
```

Vercel deploys main using vercel.ts. Set ROUTEMITRA_API_ORIGIN to the trusted Worker HTTPS origin in Production, then redeploy. Never use a VITE_ prefix for secrets. The Worker serves POST JSON under /api. Cookies are Secure, HttpOnly and SameSite=Strict. Cross-site requests are rejected. Address lookups use an application-wide D1 throttle and a one-day hashed-query cache. Avoid private addresses. Public OSM tiles and explicit Nominatim searches are for light use.

To enable future automated Worker code updates, create a scoped Cloudflare API token for Workers Scripts Edit and D1 Edit on the project account. Under GitHub Settings → Secrets and variables → Actions add CLOUDFLARE_API_TOKEN as a secret, CLOUDFLARE_ACCOUNT_ID and WORKER_DEPLOY_ENABLED=true as variables. Otherwise deploy Worker changes using the two Wrangler commands. Routine schedule updates do not need this token.

## Updates and recovery

Daily at 21:15 UTC the Publish Bengaluru timetables workflow compares GTFS checksums. It validates ZIPs and service dates, rebuilds the indexes with deploy/pack.py, runs tests and commits only on success. The prior snapshot stays available if validation fails. Unsupported calendar exceptions stop publication. GitHub Actions needs write access to main. The daily Production planner workflow compares the public manifest with main and exercises phone and desktop journeys. If a bot commit does not trigger Vercel, manually redeploy the latest main commit and review Git integration permissions. See Actions logs for failures. Run both workflows manually after changing feeds.

To rebuild from scratch use a fresh directory.

```bash
export ROUTEMITRA_DATA=$(mktemp -d)
python3 deploy/feeds.py
python3 deploy/pack.py "$ROUTEMITRA_DATA" public/transit
cp "$ROUTEMITRA_DATA/manifest.json" public/transit/
```

Revert the affected commit to restore a previous timetable or use Vercel rollback. Roll back Worker code in Cloudflare Deployments. Back up D1 before schema changes and use D1 Time Travel for recovery. No schema reset is required on deploy. Reopen the site after an update. If login fails, verify the production rewrite, Worker health and PEPPER. If schedules fail, check the manifest and feed dates. Rate limits may be shared behind proxies.

Expected cost is $0 within [Vercel Hobby](https://vercel.com/docs/plans/hobby) personal-use limits, [GitHub Actions included minutes](https://github.com/pricing), [Workers Free](https://developers.cloudflare.com/workers/platform/limits/) and [D1 Free](https://developers.cloudflare.com/d1/platform/pricing/). Monitor bandwidth, CPU and query counts. Free quotas can interrupt service. No paid fallback is required.

Transit indexes are derived from [Reclaim India_GTFS, Vonter and India Metro](https://github.com/reclaimchennai/India_GTFS) under [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). Obtain the derived database by downloading the files under /transit/ using the names in deploy/pack.py. The manifest gives source versions and hashes. Preserve attribution and share adapted databases under ODbL. Map © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).

## Capstone release

The Vercel preview verifies the frontend build. The preview must point to a compatible test Worker to exercise account changes end to end. A successful frontend deployment alone says nothing about the API version. Do not direct preview writes to production.

1. Use an isolated D1 database and Worker for staging. Copy the existing Wrangler configuration outside the tracked files, change the Worker name and D1 ID and name, retain the migrations directory and rate limit bindings, and set a separate staging pepper. Apply both migrations to a new database. Set the Vercel Preview environment's ROUTEMITRA_API_ORIGIN to this Worker. Rebuild and test with disposable accounts.
2. Review the checks on the preview branch. They exercise Node tests, React markup, a local Wrangler D1 runtime, the Express fixture, both viewport widths, the Vite browser build and guest routing. The preview branch also checks the current public planner as a guest. For a no-socket development environment use `RM_IN_PROCESS=1 VITE_PLANNER=browser npm run check`. This replaces only the test HTTP transport. It still passes requests through Express. Browser automation needs Chromium and loopback.
3. Before production, verify the D1 binding, take a backup and record a recovery point. From the reviewed checkout, use the **remote** migration and deploy commands above with the existing production configuration. Wrangler applies only pending migrations. Keep PEPPER untouched. Verify the migrated API with existing sessions before moving the frontend to main. The optional automated Worker workflow depends on the enabled variable and credentials documented above. A skipped job does not deploy the migration.
4. Configure MODERATOR_ID to a trusted numeric user ID for manual review. The student opens Student settings, requests review, saves and privately shows the signed-in account's review number and current enrolment to the reviewer. Check name, branch and year against institutional evidence in person. Do not collect uploads or post proof. The moderator opens Review senior requests and approves only the matching account. A moderator cannot approve their own account. Revoke invalid claims there. Identity edits invalidate approval. Review continuing eligibility each year.
5. Release the matching Vercel frontend after backend checks. Reload open tabs, start a fresh GPS-sharing session and verify report visibility across two sessions, expiry, revocation and fare confirmation. Re-run Production planner and inspect the manifest. Leave the daily timetable workflow unchanged.

The new shared handlers use the existing POST action dispatcher and Vercel rewrite. Both schema upgrades add nullable fields or defaults and indexes. Legacy arrivals default to Arrived. Local SQLite uses user_version 2. D1 uses worker/migrations/0002_commute.sql. An old Worker uses positional INSERTs into arrivals and cannot safely handle the expanded schema. Keep the migration and new Worker deploy close together. Roll back UI separately, keep the compatible API or forward-fix it, and use D1 recovery only after assessing subsequent writes.

The optional OSRM requests use routing.openstreetmap.de from the device after confirmation. A query includes both endpoints and reveals the requester IP. The service can decline requests. Keep it to light interactive use. Never use the demo endpoint for batch timetable computation. Reclaim, timetable and account functionality do not depend on OSRM.
