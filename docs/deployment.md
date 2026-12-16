# Deployment

## Browser planner on Vercel

See [production setup](production.md) for the default deployment.

## Optional saved journeys

Build without VITE_PLANNER and serve dist with no API. No server, credentials or environment variables are required for saved journeys. The frontend downloads the schedule bundle with its JavaScript. The website and map tiles still need internet access.

The bundled schedule covers 17 December 2026. It includes five MSRIT commutes, Majestic to MG Road and Jayanagar to Indiranagar, in both directions. Select a journey, swap directions, choose a route and inspect the boarding points and steps. These are dated OpenTripPlanner results generated from the local Reclaim feeds and OSM street graph. Unknown prices stay unavailable. Live observations, account data and saved home addresses are excluded. No private account actions are queued offline.

Refresh snapshots with the router running and the local fare index installed. Run `npm run snapshots -- YYYY-MM-DD` with a valid service date. The generator uses 08:00 outbound and 17:00 reverse queries in IST, discards realtime-adjusted routes and writes only after every pair succeeds. Rebuild and redeploy. Credit [Reclaim, Vonter and India Metro](https://github.com/reclaimchennai/India_GTFS) and [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). The saved route data is shared under [ODbL](https://opendatacommons.org/licenses/odbl/1-0/).

## Optional OpenTripPlanner

For local use, follow [the setup guide](open-data.md) and select PROVIDER=otp in the backend .env. Start the two services with `npm run otp` and `npm start` in separate terminals. On Linux with systemd with the default paths and ports, `npm run demo` can also launch both as user services. Stop services launched that way with `npm run demo:stop`. Existing manually launched sessions stay under terminal control.

For a separate OTP deployment, override the browser build with npm run build and follow the [remote planner deployment](cloud.md). The Vercel project needs ROUTEMITRA_API_ORIGIN and a new production build after the remote API passes health checks.

The planner checks the backend at page load, every 30 seconds while visible, on tab return and on reconnect. It uses saved journeys if the backend or OTP is unavailable. Check full planner retries immediately. A healthy planner returning no journeys keeps its actual result. Shared safety links always require the original backend.

## Checks

Run `npm run saved:test` against a running local server using BASE_URL=http://127.0.0.1:3000. The Chromium tests simulate a missing backend and a failed router and verify recovery. For a standalone preview, serve only dist on a different port with `python -m http.server 4173 --directory dist --bind 127.0.0.1`.
