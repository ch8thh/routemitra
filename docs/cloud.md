> Optional OpenTripPlanner hosting. For the current browser planner see [production](production.md).

# Remote planner

```mermaid
flowchart LR
  Browser --> Vercel[React on Vercel]
  Browser --> OSM[OpenStreetMap tiles]
  Vercel -->|HTTPS /api| Caddy
  subgraph VM
    Caddy --> Express
    Express --> SQLite[(users.db)]
    Express --> Index[(transit.db)]
    Express --> OTP[OTP 2.10 RAPTOR]
    Timer --> Build
    Build --> Index
    Build --> OTP
  end
  GitHub -->|main| Vercel
  GitHub -->|hourly pull| Timer
  Reclaim[India_GTFS] --> Build
  Streets[OSM extract] --> Build
  Express --> Nominatim
  Realtime[Reclaim realtime] --> OTP
  Realtime --> Express
```

The previous Vercel build had no API origin. The Node API, user database, fare index, Java process, graph and source files lived on the development machine. Production moves all of them to one persistent host. Internal loopback stays private to that VM. Docker and tunnels are unnecessary. The existing Leaflet UI, authentication, account ownership and local development commands are unchanged.

OTP already uses RAPTOR for transit with street access, transfers and timetable updates. A custom connection scan would need equivalent pedestrian paths, transfer rules, fare matching and realtime reconciliation. The sample graph is about 102 MB and the separate index about 392 MB. Allow 4 GiB Java heap per process and room for an overlapping build. [Vercel Hobby functions](https://vercel.com/docs/functions/limitations) have a 250 MB package limit, ephemeral storage and bounded runtimes. [Workers Free](https://developers.cloudflare.com/workers/platform/limits/) allows 128 MB and 10 ms CPU per request. Neither suits this JVM. Keeping SQLite avoids a second database service.

## One-time setup

1. Use an existing persistent Linux server or [Oracle Always Free](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm) in your home region. Select an eligible Ubuntu 24.04 ARM A1 instance with 2 OCPUs, 12 GB RAM and a 50 GB boot volume. Check the cost preview and total tenancy allowances first. Stop if paid resources are required. Verification may require a card. Capacity can be unavailable and idle machines can be reclaimed. Estimate $0/month within free allowances with an existing hostname, Vercel Hobby for personal use and [GitHub Free](https://github.com/pricing) within included minutes. Keep paid usage disabled. One VM has no failover.
2. Assign a public IP, point an A record such as api.example.org to it and allow inbound TCP 80 and 443 in both cloud and OS firewalls. Restrict SSH to your IP. Keep ports 3000 and 8080 closed externally. SSH in as ubuntu. Install dependencies and generate a new read-only GitHub deploy key on a fresh VM.

```bash
sudo apt update
sudo apt install -y git curl sqlite3 python-is-python3 openjdk-25-jre-headless caddy xz-utils
sudo loginctl enable-linger "$USER"
mkdir -m 700 ~/mitra
ssh-keygen -t ed25519 -f ~/.ssh/id_ed25519 -N ''
cat ~/.ssh/id_ed25519.pub
```

3. Add only the public line in GitHub → routemitra → Settings → Deploy keys → Add deploy key. Leave write access unchecked. Install Node 26 from the official release and clone main. Verify GitHub's SSH fingerprint on first use.

```bash
cd ~
file=node-v26.13.1-linux-arm64
base=https://nodejs.org/dist/v26.13.1
curl -fSO "$base/$file.tar.xz"
curl -fsS "$base/SHASUMS256.txt" | grep " $file.tar.xz$" | sha256sum -c -
# Continue only after OK
sudo tar -xJf "$file.tar.xz" -C /usr/local --strip-components=1
sudo ln -s /usr/local/bin/node /usr/bin/node
node -v
java -version
git clone -b main git@github.com:ch8thh/routemitra.git
```

4. From the laptop, replace HOST with the VM address. Copy the licensed extract once. For broader coverage use a Bengaluru-wide BBBike extract. For an existing account database confirm DB in .env, pause writes and use the optional backup commands only before first startup. Never upload the database to GitHub. Keep the original until account checks pass.

```bash
scp ~/Work/routemitra-data/*.osm.pbf ubuntu@HOST:mitra/city.osm.pbf
# Optional existing production accounts, from the repository
umask 077
sqlite3 routemitra-open.db ".backup '$HOME/mitra-transfer.db'"
scp ~/mitra-transfer.db ubuntu@HOST:mitra/users.db
```

5. On the VM run the following. Replace api.example.org first. Use a dedicated VM with the default Caddy configuration. Optional MODERATOR_ID and NOMINATIM_URL belong in ~/mitra/service.env with mode 600. The first start applies the incremental SQLite migrations through migrations/002.sql.

```bash
cd ~/routemitra
bash deploy/install.sh
sudo tee /etc/caddy/Caddyfile <<'CONFIG'
api.example.org {
  reverse_proxy /api/* 127.0.0.1:3000
  respond 404
}
CONFIG
sudo systemctl enable --now caddy
sudo systemctl reload caddy
curl -fsS https://api.example.org/api/config -H 'Content-Type: application/json' -d '{"probe":true}'
```

6. Require both otp and ready true. In Vercel → routemitra → Settings → Environment Variables set ROUTEMITRA_API_ORIGIN for Production to https://api.example.org without /api. Redeploy main. Browser requests stay same-origin. In GitHub → Settings → Secrets and variables → Actions → Variables set PLANNER_ENABLED to true. Run Production planner under Actions.
7. Stop local services. From a separate machine with Chromium installed run `BASE_URL=https://routemitra-six.vercel.app npm run otp:test`. Check account access, a direct trip, MSRIT both ways, Majestic transfers and any fresh vehicle matches on mobile data with the laptop off. Check network requests for private addresses. A saved itinerary alone cannot confirm deployment.

## Operations

Vercel builds on main pushes. The VM checks main and [Reclaim checksums](https://maps.reclaim.city/gtfs/feeds.json) hourly. Changed inputs trigger validation, npm checks and a fresh graph and fare index. Inspect ~/mitra/current/data/manifest.json for versions and validation time. A weekly GitHub workflow independently checks archives and realtime reachability. Static publication is upstream controlled. Replace the PBF manually and touch ~/mitra/rebuild for a street refresh. Update the bootstrap scripts after changes with `cd ~/routemitra && git pull --ff-only && bash deploy/install.sh`.

A restart can briefly show saved journeys. Failed builds leave the running release untouched. Failed activation restores the previous release when available. Diagnose with `journalctl --user -u mitra-update -u mitra-router -u mitra-api -n 100`. Retry with `systemctl --user start mitra-update`. For manual rollback stop mitra-update.timer, link ~/mitra/previous's resolved target to ~/mitra/current with ln -sfn and restart both services. Revert the faulty commit, restart the timer and use Vercel rollback if required. Keep encrypted off-host SQLite backups. The local pre-release backup.db shares the VM failure domain. Stop mitra-api before restoring. Monitor disk and RAM during builds.

[Data sources and usage policies](open-data.md) apply. Preserve ODbL credits and offer recipients the corresponding database or reproducible changes under ODbL when publishing derived data. Retain matching source versions and PBF. No guaranteed Reclaim quota or SLA was established. BMTC trip updates poll every three minutes, metro alerts every ten minutes. Vehicle requests share a three-minute cache with failure backoff and five-minute fix cutoff. OTP can reject malformed predictions. Notices depend on matched alerts. Scheduled results remain useful during upstream outages. Public Nominatim is limited to explicit requests below one per second across the process. Replace it and public tiles before scaling. The API enforces request limits, which can be shared by clients behind a proxy.
