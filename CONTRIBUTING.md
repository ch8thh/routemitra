# Contributing to RouteMitra

Use `main` for releases and `develop` for integration. Start a short-lived `feat/` or `fix/` branch from the latest `develop` and open a pull request back to it. Merge tested changes from `develop` into `main`.

## Local checks

Use Node.js 26. Run `npm ci` and `npm run check`. For browser checks, install Chromium and use two terminals.

```sh
PORT=3012 PROVIDER=fixture DB=:memory: npm start
```

```sh
export BASE_URL=http://127.0.0.1:3012
export CHROME=/usr/bin/chromium
npm run browser
npm run saved:test
```

For browser routing changes, test the [compressed schedules](docs/production.md#development-and-deployment). For OpenTripPlanner changes, run the [OTP checks](docs/open-data.md). Include the origin, destination, service date, time in IST and provider when reporting a journey issue. Use public landmarks instead of home addresses.

## Project layout

- `src/client` contains the React planner, maps and trip views.
- `src/server` handles accounts, provider requests and realtime data.
- `src/shared` contains journey types, comparisons and the query parser.
- `worker` serves the production API and contains D1 migrations.
- `migrations` contains local SQLite migrations. Keep both schemas compatible.
- `deploy` validates and packs GTFS data for the browser.
- `scripts` prepares transit feeds and generates saved journeys.
- `tests` covers routing, accounts, sharing and browser interactions.

Keep credentials, account databases, raw transit feeds and routing graphs out of Git. Document the source, service window and licence for new transport data.
