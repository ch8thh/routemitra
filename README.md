# RouteMitra

[Open RouteMitra](https://routemitra-six.vercel.app/) · [Deployment](docs/production.md) · [Contributing](CONTRIBUTING.md)

[![Checks](https://github.com/ch8thh/routemitra/actions/workflows/checks.yml/badge.svg?branch=main)](https://github.com/ch8thh/routemitra/actions/workflows/checks.yml)
[![Production planner](https://github.com/ch8thh/routemitra/actions/workflows/production.yml/badge.svg?branch=main)](https://github.com/ch8thh/routemitra/actions/workflows/production.yml)

RouteMitra is a student-focused navigation app for Bengaluru. It helps students plan and compare BMTC, Namma Metro, walking, and auto-rickshaw journeys across major Bengaluru colleges in English and Kannada.

## Supported colleges

Select any campus directly from the destination dropdown or search by name or common abbreviation:

MSRIT · RVCE · BMSCE · PES University (RR & EC Campuses) · DSCE · IISc · IIIT Bangalore · BMSIT · CMRIT · NHCE · NMIT · Sir MVIT · RNSIT · BNMIT · BIT · MVJCE · SJBIT · UVCE · Christ University (Central) · St. Joseph's University · Mount Carmel College · IIM Bangalore

Students can also search for any bus stop, metro station, landmark, shop, or address in Bengaluru, or place a pin directly on the map.

## Plan a commute

Continue as a guest or sign in from **Profile**. **From** defaults to your current location when inside Bengaluru (with silent fallback to manual search or pinning). Choose a college from the dropdown or type any location — stop and campus matches appear immediately, and unmatched queries automatically search OpenStreetMap places.

Compare duration, fare, transfers, walking distance, bus regularity, and student feedback side by side. Select a route to inspect boarding points, transfers, and active road alerts on the map.

- **Auto estimates:** Optional OSRM street routing estimates walking directions and auto travel time alongside approximate meter fares based on Bengaluru Urban RTA rates (₹36 first 2 km, ₹18/km after, 1.5× between 10:00 PM and 5:00 AM IST).
- **Live labels:** Timetables, live feed updates, road alerts, and community estimates are labelled separately. Grey indicates insufficient reliability evidence.
- **Mobile navigation:** Bottom tabs switch between **Plan**, **Dashboard**, **Community**, **Trip**, and **Profile**. Expand the map to inspect a route or place a pin. Supported browsers can install RouteMitra to the home screen.

## Community and live updates

Community is organized into three focused sections:

- **Route feedback:** After marking an arrived trip, signed-in students with a saved name and academic year can submit ratings, verdicts (`Recommend`, `Mixed`, `Avoid`), tags, highlighted legs, and notes. Feedback is public (display name and academic year only), duplicate-protected, rate-limited, and aggregated with per-account capping and Bayesian shrinkage to adjust **Recommended** order without altering timetable duration, fare, or bus regularity scores.
- **Live updates:**
  - **Road / area alerts:** Report accidents, heavy traffic, roadblocks, or waterlogging at any junction or pinned spot. Alerts appear on matching Bus, Auto, and Walk routes within 500 m, auto-expire after **25 minutes**, and prompt passing riders to confirm whether the issue is still present or cleared.
  - **One bus:** Submit service observations (`Arrived`, `Delayed`, `Crowded`, `Skipped stop`). Corroborated bus delays auto-expire after **25 minutes**.
- **Tips:** Route- and campus-specific advice with voting, flagging, moderation, and optional moderator-verified senior badges.

## Student accounts

Sign in exclusively from the **Profile** page to keep guest navigation clean across the planner.

- Manage display name, branch, academic year, preferred modes, monthly budget, weekday class schedule, travel buffer, evening reminder, and language.
- Save a private home location and preferred campus for one-tap trips and next-class departure suggestions.
- Track active trips with optional proximity alerts and two-hour revocable share links.
- Log actual trip fares, review weekly and monthly spending, and compare pass or card prices.

## Run locally

Requires Node.js 26 and npm.

Browser GTFS planner:

```sh
npm ci
VITE_PLANNER=browser npm run build
npx vite preview --port 4182
```

Full local preview with accounts, feedback, and road alerts (SQLite):

```sh
npm run build
PROVIDER=fixture npm start
```

Open [localhost:3000](http://localhost:3000). Run `npm run check` for linting, type checks, tests, and the production build.

## Architecture

- **Frontend:** React, TypeScript, Vite, and Leaflet, served on Vercel.
- **On-device routing:** A Web Worker searches compressed GTFS schedules directly in the browser.
- **API and storage:** Cloudflare Workers and D1 handle accounts, saved commutes, community feedback, road alerts, expenses, and trip sharing. Local development uses Express and SQLite with identical validation and incremental migrations (`migrations/001.sql`–`004.sql`, `worker/migrations/0001_schema.sql`–`0004_alerts.sql`).
- **Automation:** GitHub Actions validates checks and refreshes transit feeds daily.

[Configuration](docs/configuration.md) · [OpenTripPlanner](docs/open-data.md) · [Implementation notes](docs/capstone-implementation.md) · [Feature and test matrix](docs/capstone-feature-matrix.md)

Transit data from [Reclaim India_GTFS, Vonter and India Metro](https://github.com/reclaimchennai/India_GTFS). Map, place search, and street routing data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Data licensed under [ODbL](https://opendatacommons.org/licenses/odbl/1-0/).

## License

Source code is licensed under the [MIT License](LICENSE). Transit and map data are licensed under [ODbL](https://opendatacommons.org/licenses/odbl/1-0/), and the bundled Kannada font is licensed under the [SIL Open Font License](public/fonts/OFL.txt).
