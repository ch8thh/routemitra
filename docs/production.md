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

Vercel builds with `VITE_PLANNER=browser`. The hosted planner runs independently of local Express, SQLite and OpenTripPlanner processes.

The first stop lookup loads stops.bin (~294 KiB). A planning request loads network.bin (~3.1 MiB compressed, ~27 MB JSON before parsing) once per worker. Selected alternatives fetch separate geometry and fare shards. A bounded in-memory cache reuses these files. Allow additional memory for parsed data. A fresh browser needs internet access. Schedule search works during API outages. A map pin works without address search.

A RAPTOR-style algorithm scans reachable route patterns in up to four rounds. Each round boards one more service, keeps the earliest arrival per stop (latest departure for arrive-by) and adds nearby transfers. IST service days include adjacent dates for overnight stop times. Results include up to two distinct line sequences per round within six hours. Recommendations compare returned candidates. The search can discard slower, cheaper or shorter-walking labels. It does not optimize every possible fare.

Access and egress use a 1,250 m radius. Transfer links cover 350 m. Straight-line distances are multiplied by 1.3 and divided by 1.2 m/s, with a transfer buffer and GTFS minimums. Walk-only candidates are limited to 2 km estimated. These lines cannot verify roads, gates or pedestrian crossings. Check access before travel. Transit paths use clipped shapes or stop connections. Fares use unambiguous INR matches and through metro zones. Missing prices remain unavailable. Platform numbers require source data. Frequency-based departures are estimates.

[reclaim.city](https://maps.reclaim.city/bengaluru/) provides [trip updates](https://maps.reclaim.city/bengaluru/rt/trip_updates.json) and [vehicle positions](https://maps.reclaim.city/bengaluru/rt/vehicle_positions.json). For visible searches within 90 minutes of boarding, a browser worker requests both public, compressed city feeds without sending search coordinates or account cookies. The public endpoints see the browser IP. One snapshot serves all alternatives. Refreshes are spaced at least 45 seconds apart, pause in hidden tabs and back off after failures. Repeated checks use mobile data. No paid provider, server process on a personal device or additional Worker binding is needed.

The packer retains source trip, route, stop and sequence identifiers. Match by trip and IST service date, checking route and stop sequence where supplied. Additional services are labelled separately and require the same route and both stops in order, with boarding within 15 minutes of the scheduled ride. Discard feed snapshots and individual reports aged five minutes or more on refresh. Show GPS timestamps only for actual fixes. Scheduled times remain visible during outages. Predictions supplement the timetable. They do not recalculate transfers, fares or rankings. Check transfer feasibility if the bus is delayed. Optional OpenTripPlanner deployments support realtime timetable adjustments and alerts. See [source attribution and usage policies](open-data.md).

With consent, the browser sends endpoints to routing.openstreetmap.de for walking directions or estimated auto travel times. The service sees the device IP. Driving times exclude pickup waits. A failed request leaves the scheduled journey available.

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

Test changes with a Vercel preview, an isolated Worker and a separate D1 database. Use a distinct Worker name, D1 binding target and pepper. Set the preview `ROUTEMITRA_API_ORIGIN` to the staging Worker. Use disposable accounts for writes.

Before a release, confirm the production binding and back up D1 outside the repository. Apply pending migrations and deploy the compatible Worker before releasing the frontend from `main`.

```bash
npx wrangler d1 migrations apply routemitra --remote --config worker/wrangler.jsonc
npx wrangler deploy --keep-vars --config worker/wrangler.jsonc
```

Vercel deploys main using vercel.ts. Set ROUTEMITRA_API_ORIGIN to the trusted Worker HTTPS origin in Production, then redeploy. Never use a VITE_ prefix for secrets. The Worker serves POST JSON under /api. Cookies are Secure, HttpOnly and SameSite=Strict. Cross-site requests are rejected. Address lookups use an application-wide D1 throttle and a one-day hashed-query cache. Avoid private addresses. Public OSM tiles and explicit Nominatim searches are for light use.

To enable future automated Worker code updates, create a scoped Cloudflare API token for Workers Scripts Edit and D1 Edit on the project account. Under GitHub Settings → Secrets and variables → Actions add CLOUDFLARE_API_TOKEN as a secret, CLOUDFLARE_ACCOUNT_ID and WORKER_DEPLOY_ENABLED=true as variables. Otherwise deploy Worker changes using the two Wrangler commands. Routine schedule updates do not need this token.

## Updates and recovery

Daily at 21:15 UTC the Publish Bengaluru timetables workflow compares GTFS checksums. It validates ZIPs and service dates, rebuilds the indexes with deploy/pack.py, runs tests and commits only on success. The prior snapshot stays available if validation fails. Unsupported calendar exceptions stop publication. GitHub Actions needs write access to main. The daily Production planner workflow compares the public manifest with main, checks public API responses and language persistence, and exercises guest journeys at phone and desktop widths. If a bot commit does not trigger Vercel, manually redeploy the latest main commit and review Git integration permissions. See Actions logs for failures. Run both workflows manually after changing feeds.

To rebuild from scratch use a fresh directory.

```bash
export ROUTEMITRA_DATA=$(mktemp -d)
python3 deploy/feeds.py
python3 deploy/pack.py "$ROUTEMITRA_DATA" public/transit
cp "$ROUTEMITRA_DATA/manifest.json" public/transit/
```

Revert the affected commit to restore a previous timetable or use Vercel rollback. Use Cloudflare Deployments for compatible Worker rollbacks. Back up D1 before schema changes and use D1 Time Travel for recovery. No schema reset is required on deploy. Reopen the site after an update. If login fails, verify the production rewrite, Worker health and PEPPER. If schedules fail, check the manifest and feed dates. Rate limits may be shared behind proxies.

Expected cost is $0 within [Vercel Hobby](https://vercel.com/docs/plans/hobby) personal-use limits, [GitHub Actions included minutes](https://github.com/pricing), [Workers Free](https://developers.cloudflare.com/workers/platform/limits/) and [D1 Free](https://developers.cloudflare.com/d1/platform/pricing/). Monitor bandwidth, CPU and query counts. Free quotas can interrupt service. No paid fallback is required.

Transit indexes are derived from [Reclaim India_GTFS, Vonter and India Metro](https://github.com/reclaimchennai/India_GTFS) under [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). Obtain the derived database by downloading the files under /transit/ using the names in deploy/pack.py. The manifest gives source versions and hashes. Preserve attribution and share adapted databases under ODbL. Map © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright).

## Senior verification

Set `MODERATOR_ID` to a trusted reviewer's numeric account ID. Students request review in **Student settings** and privately show their signed-in review number and current enrolment. Check the name, branch and year in person. Do not collect document uploads.

Use **Review senior requests** to approve the matching account or revoke an invalid claim. Moderators cannot approve themselves. Identity edits invalidate approval. Review eligibility annually.

## Schema compatibility

D1 migration `0002_commute.sql` and local SQLite migration `002.sql` preserve earlier records. Legacy arrivals default to Arrived. Older Workers use positional inserts incompatible with the expanded arrivals table. Keep a schema-compatible API when rolling back the frontend.
