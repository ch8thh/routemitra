#!/bin/bash
set -euo pipefail
umask 077
cd "$HOME/routemitra"
root="$HOME/mitra"
mkdir -p "$root/bin" "$HOME/.config/systemd/user"
test -s "$root/city.osm.pbf"
curl -fSL --retry 2 https://repo.maven.apache.org/maven2/org/opentripplanner/otp-shaded/2.10.0/otp-shaded-2.10.0.jar -o "$root/bin/otp.jar.new"
echo "5a5d1efd30b19295418ac49ad048c5f5cac341af63dd41d5e2ae5ad9e7b37885  $root/bin/otp.jar.new" | sha256sum -c -
mv "$root/bin/otp.jar.new" "$root/bin/otp.jar"
cd "$HOME/.config/systemd/user"
for service in router api; do
  command='/usr/bin/bash scripts/otp.sh'
  if [[ "$service" == api ]]; then command='/usr/bin/node src/server/server.ts'; fi
  cat > "mitra-$service.service" <<UNIT
[Service]
WorkingDirectory=%h/mitra/current
Environment=PROVIDER=otp NODE_ENV=production TRUST_LOCAL_PROXY=1 OTP_JAVA=/usr/bin/java
Environment=DB=%h/mitra/users.db ROUTEMITRA_DATA=%h/mitra/current/data
EnvironmentFile=-%h/mitra/service.env
ExecStart=$command
Restart=always
RestartSec=10
UMask=0077
NoNewPrivileges=yes
[Install]
WantedBy=default.target
UNIT
done
cat > mitra-update.service <<'UNIT'
[Service]
Type=oneshot
Environment=PATH=/usr/local/bin:/usr/bin:/bin
ExecStart=/usr/bin/bash %h/routemitra/deploy/update.sh
TimeoutStartSec=2h
UNIT
cat > mitra-update.timer <<'UNIT'
[Timer]
OnCalendar=hourly
RandomizedDelaySec=300
Persistent=true
[Install]
WantedBy=timers.target
UNIT
systemctl --user daemon-reload
systemctl --user start mitra-update
systemctl --user enable --now mitra-router mitra-api mitra-update.timer
