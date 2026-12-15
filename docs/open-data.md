# Bengaluru open-data mode

No Google credentials required. Use Node 26, Python 3 (python command), Bash and a Java 25 runtime. Keep data outside Git. Set ROUTEMITRA_DATA in the shell for both processes if using a custom path. Default is ~/Work/routemitra-data.

## First build

Run from the repository. Use a fresh data folder on a new machine. Preserve any existing .env.

```bash
npm ci
npm run build
root="$HOME/Work/routemitra-data"
mkdir -p "$root/otp" "$root/bin"
curl -fL https://repo.maven.apache.org/maven2/org/opentripplanner/otp-shaded/2.10.0/otp-shaded-2.10.0.jar -o "$root/bin/otp.jar"
curl -fL https://raw.githubusercontent.com/reclaimchennai/India_GTFS/main/karnataka/bengaluru/bus.zip -o "$root/otp/bmtc.gtfs.zip"
curl -fL https://raw.githubusercontent.com/reclaimchennai/India_GTFS/main/karnataka/bengaluru/metro.zip -o "$root/otp/metro.gtfs.zip"
```

Place exactly one Bengaluru .osm.pbf from [BBBike](https://extract.bbbike.org/) in the data folder or its otp subdirectory. Set OTP_JAVA to the full path of the Java 25 executable if needed. The launcher checks bin/jre25/bin/java under the data folder and Arch's /usr/lib/jvm/java-25-openjdk/bin/java. Run `npm run otp:build` with the routing service stopped. A separate graph directory holds the prepared inputs. The SQLite fare index reads the original GTFS files to keep fare tables out of the 4 GiB JVM heap. When refreshing, check the [Reclaim catalog](https://maps.reclaim.city/gtfs/feeds.json) for service dates, source licence and checksums. Replace the source files in place and repeat the build.

Set PROVIDER=otp and DB=routemitra-open.db in .env. Keep this database separate from simulated community reports.

## Daily startup

1. Run `npm run otp`. Wait for the loopback server on port 8080.
2. In a second terminal run `npm start`. Visit http://127.0.0.1:3000.
3. Run `npm run otp:test` with both services running to exercise MSRIT, its return and a Majestic metro transfer at phone and desktop widths. Test data depends on the next day's schedule.

## Coverage and attribution

[Reclaim India GTFS](https://github.com/reclaimchennai/India_GTFS) packages Vonter and additional BMTC schedules and India Metro data. The [catalog](https://maps.reclaim.city/gtfs/feeds.json) lists ODbL sources. Credit the original providers and [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). Check [Reclaim's API terms and coverage notes](https://api.reclaim.city/docs/) before public redistribution. These are unofficial schedules. Realtime availability varies. OTP polls BMTC trip updates every three minutes and can reject inconsistent updates. Vehicle markers require a trip and service date match and fixes younger than five minutes at retrieval. Replan to refresh predictions. No train GPS. Metro transfers within one fare zone use the through fare. Missing or conflicting prices leave the total unknown. Platform numbers require verified data. No platform was inferred from a direction.

Local stop lookup runs while typing. Explicit address requests use [Nominatim](https://operations.osmfoundation.org/policies/nominatim/) under an application-wide single-process rate limit and a bounded in-memory cache. Avoid confidential addresses. Use map pins instead. [OSM tiles](https://operations.osmfoundation.org/policies/tiles/) and external searches need internet. Public endpoints are for light use. Actual walking coverage depends on the PBF boundary and mapped paths. The configured search rectangle can extend beyond the downloaded extract.
