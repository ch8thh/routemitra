# RouteMitra

RouteMitra helps students in Bengaluru compare BMTC buses, Namma Metro and walking routes by travel time, fare and transfers. The default destination is M. S. Ramaiah Institute of Technology (MSRIT).

Select a journey to highlight it on the map and see where to board, change services and get off. Sign in to save a commute, share campus tips, report bus arrivals and track expenses.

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
| [Browser planner](docs/production.md) | Scheduled BMTC and Metro journeys with estimated walking links |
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
