# RouteMitra configuration

Copy `.env.example` to `.env` for a new installation. Restart the server after changing settings.

| Variable | Purpose |
| --- | --- |
| `PROVIDER` | `fixture`, `otp` or `google` |
| `PORT` | Express port, default 3000 |
| `DB` | SQLite file, default `mitra.db`. Use a separate file for each provider. |
| `MODERATOR_ID` | Numeric ID of the account allowed to review reports and hide or restore tips and review senior requests |
| `TRUST_LOCAL_PROXY` | Set to 1 only behind a trusted loopback proxy that replaces forwarding headers |
| `ROUTEMITRA_DATA` | Directory holding transit feeds, the OTP graph and the fare index. Export it in the shell for build scripts. |
| `OTP_URL` | Local GraphQL endpoint, default `http://127.0.0.1:8080/otp/gtfs/v1` |
| `NOMINATIM_URL` | Search endpoint for explicit address lookups |

The first launch applies [the SQLite schema](../migrations/001.sql) and [the commute migration](../migrations/002.sql) in order. Keep the database on private persistent storage. Use HTTPS and `NODE_ENV=production` for secure session cookies. Avoid logging addresses, coordinates and request bodies.

## Campus and timing

The [MSRIT campus centre](https://www.openstreetmap.org/way/166365464) is a destination pin. Gate access needs independent verification. Add verified campus names and coordinates to [the campus list](../src/shared/core.ts).

All displayed times use Asia/Kolkata. Price comparisons and budget filters exclude unknown fares. Auto estimates use driving time and exclude pickup waits. Expense comparisons use the rider's monthly bus pass or per-trip metro rate and logged single-mode fares.

## Community arrivals

Reports match on service, direction and stop. RouteMitra groups observations within two minutes. The 28-day baseline requires three distinct riders, at least six gaps of an hour or less and an observation within the past day. It estimates the wait as half the mean training gap. The last two gaps measure forecast error. The regularity score divides 100 by one plus the ratio of mean absolute error to mean training gap. A journey takes its lowest ride score only if every ride has enough evidence. A recent corroborated delay beyond the transfer margin can cap the score. See [estimation details](capstone-implementation.md#how-the-bus-estimates-work).

## Trip sharing

Anyone with a valid link can view the selected trip's status and update time for up to two hours. GPS sharing requires separate consent. Ending the trip or revoking the link removes access. Background tabs and locked phones can interrupt location updates. Keep the trip screen open for alerts.

## Google Maps

Enable Routes API, Places API (New) and Maps JavaScript API in a billing-enabled project. Set `PROVIDER=google` and use a separate database.

- Restrict `GOOGLE_SERVER_KEY` to the server's egress IP and Routes and Places APIs.
- Restrict `GOOGLE_BROWSER_KEY` to Maps JavaScript API and the site's exact referrers.
- Set quotas before running `npm run smoke`. It makes billable place and route requests.

Review [pricing](https://developers.google.com/maps/billing-and-pricing/pricing-india), [Routes policies](https://developers.google.com/maps/documentation/routes/policies) and [Places policies](https://developers.google.com/maps/documentation/places/web-service/policies). Preserve attribution and the privacy and terms links. Saved Google origins use place IDs.
