# RouteMitra

[Open RouteMitra](https://routemitra-six.vercel.app/) · [Deployment](docs/production.md) · [Contributing](CONTRIBUTING.md)

[![Checks](https://github.com/ch8thh/routemitra/actions/workflows/checks.yml/badge.svg?branch=main)](https://github.com/ch8thh/routemitra/actions/workflows/checks.yml)
[![Production planner](https://github.com/ch8thh/routemitra/actions/workflows/production.yml/badge.svg?branch=main)](https://github.com/ch8thh/routemitra/actions/workflows/production.yml)

RouteMitra helps Bengaluru students compare BMTC, Namma Metro, walking and auto-rickshaw journeys in English and Kannada. The first supported campus is M. S. Ramaiah Institute of Technology (MSRIT).

## Plan a commute

Continue as a guest, choose a starting point and select **Find routes**. Compare duration, fare, transfers, walking distance and reliability. Select a route to see boarding points and transfers on the map.

Timetables, live feed updates and community estimates are labelled separately. Grey indicates insufficient reliability data. Optional street routing provides walking directions and estimated auto travel times. Auto fares and pickup times are unavailable.

On mobile, use the bottom tabs to switch screens. Expand the map to inspect a route or place a pin. On supported browsers, choose **Add to Home Screen** to launch RouteMitra in a standalone window. Live updates, map tiles and account features require internet access.

## Student accounts

- Save a private home and campus, set class times and plan a departure with a travel buffer.
- Report arrivals, delays, crowding and skipped stops. Find route-specific tips and moderator-verified senior profiles.
- Resume a trip, enable proximity alerts or share a revocable two-hour link. Location sharing is optional.
- Confirm trip costs, track weekly and monthly spending and compare pass or card prices against recorded fares.

## Run locally

Use Node.js 26 and npm. To try the browser planner with Bengaluru timetables, run

```sh
npm ci
VITE_PLANNER=browser npm run build
npx vite preview --port 4182
```

Open [localhost:4182](http://localhost:4182) as a guest. To test accounts with simulated journeys and local SQLite, run

```sh
npm run build
PROVIDER=fixture npm start
```

Open [localhost:3000](http://localhost:3000). Run `npm run check` for linting, type checks, tests and the production build.

## Architecture

Vercel serves the React and TypeScript app. A Web Worker searches compressed GTFS schedules on the device. Cloudflare Workers and D1 handle accounts, community data, expenses and sharing. GitHub Actions checks for timetable updates daily.

[Configuration](docs/configuration.md) · [OpenTripPlanner](docs/open-data.md) · [AEC17 implementation](docs/capstone-implementation.md) · [Feature and test matrix](docs/capstone-feature-matrix.md)

Transit data from [Reclaim India_GTFS, Vonter and India Metro](https://github.com/reclaimchennai/India_GTFS). Map and street data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Data licensed under [ODbL](https://opendatacommons.org/licenses/odbl/1-0/).
