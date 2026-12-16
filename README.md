# RouteMitra

RouteMitra helps students in Bengaluru compare BMTC buses, Namma Metro, walks and optional auto-rickshaw connections by travel time, fare and transfers. The default destination is M. S. Ramaiah Institute of Technology (MSRIT).

Select a journey to highlight it on the map and see where to board, change services and get off. Sign in to save a commute, share campus tips, report arrivals, delays, crowding or skipped stops and track expenses.

## Student features in this branch

Choose English or ಕನ್ನಡ. Guests can search schedules, compare fares and times, and inspect the map. In **Modes & preferences**, enable Auto to request a driving-time estimate directly or replace an access walk. A confirmation explains which endpoints will go to the street router. Auto fares stay unknown.

Sign in and open **Dashboard** to save a private home or PG, MSRIT, a usual bus and an optional student profile. Add first classes by weekday, a departure buffer, an evening reminder and a monthly budget. Plan either commute with one tap. Report a bus from Dashboard, route details or Trip.

- Route labels compare returned journeys. Grey means there is too little evidence. Statistical waits and held-out gap errors are separate from scheduled times and Reclaim feed predictions.
- Students can filter tips and sort them by relevance, recency or votes. Publishing profile details and requesting moderator review are independent choices.
- Expenses use integer paise. Compare Monday–Sunday totals and monthly history, check budget progress and compare a monthly bus pass or per-ride metro card rate against recorded spending.
- A signed-in trip can resume on this device. Advance manually or enable proximity alerts. Share a revocable two-hour link, optionally share GPS, then confirm the actual cost after finishing.

[Capstone implementation and limitations](docs/capstone-implementation.md) · [Feature and test matrix](docs/capstone-feature-matrix.md) · [Release procedure](docs/production.md#capstone-release)

## Run locally

Install Node.js 26 and npm, then run these commands from the repository root.

```sh
npm ci
cp .env.example .env
npm run build
npm start
```

Open [localhost:3000](http://localhost:3000). Choose **Indiranagar Metro** as the origin and select **Find routes**. The default configuration uses simulated trips for testing.

## Routing modes

| Mode | Availability |
| --- | --- |
| [Browser planner](docs/production.md) | Scheduled BMTC and Metro, estimated walks and opt-in OSRM street alternatives |
| [OpenTripPlanner](docs/open-data.md) | Bengaluru routes from GTFS and OpenStreetMap, with BMTC updates when available |
| [Saved journeys](docs/deployment.md) | Dated itineraries for seven route pairs when the planner is offline |
| [Google Maps](docs/configuration.md#google-maps) | Optional routing and place search with restricted API keys |
| Fixture | Local development with simulated stops, fares and schedules |

Run `npm run check` to lint, type-check, test and build the application.

[Configuration](docs/configuration.md) · [Deployment](docs/deployment.md) · [Contributing](CONTRIBUTING.md)

## Production

[Open RouteMitra](https://routemitra-six.vercel.app/) · [Production architecture and deployment](docs/production.md)

Vercel serves the app and compressed India_GTFS data. A Web Worker computes routes on the device. Cloudflare Workers and D1 handle accounts, saved commutes, community reports and trip sharing. GitHub Actions checks for updated feeds daily.

Transit data from [Reclaim India_GTFS, Vonter and India Metro](https://github.com/reclaimchennai/India_GTFS), map and street data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), under [ODbL](https://opendatacommons.org/licenses/odbl/1-0/).
