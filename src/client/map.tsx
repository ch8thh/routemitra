import { routeColor } from "./Journey.tsx";
import { useEffect, useRef, useState } from "react";
import { api, time } from "./ui.tsx";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { MapPin, Check } from "lucide-react";
import type { Point, Place, Route } from "../shared/core.ts";
let sdk: Promise<void>;
// Fixed crosshair and confirmation interaction adapted from kokonutd's Location Picker on 21st.
export function CityMap({
  a,
  b,
  r,
  config,
  picking,
  pick,
}: {
  a?: Place;
  b?: Place;
  r?: Route;
  config: any;
  picking: string;
  pick: (p?: Point) => void;
}) {
  const base = useRef<google.maps.Map | undefined>(undefined);
  const div = useRef<HTMLDivElement>(null),
    center = useRef<Point>([13, 77.59]);
  const [tracking, status] = useState("");
  const [error, set] = useState("");
  useEffect(() => {
    let dispose = () => {},
      cancel = false;
    status("");
    const pts = [a, b].filter(Boolean).map((p) => p!.p);
    const lines =
      r?.legs.map((l) => ({
        path: l.path,
        dashed: l.mode === "Walk",
        color: routeColor(l),
        label: l.mode === "Walk" ? "Walk · " + l.meters + " m" : l.line,
      })) || [];
    async function draw() {
      if (config.live) {
        if (!config.key) throw Error();
        sdk ??= new Promise((resolve, reject) => {
          const script = document.createElement("script");
          script.src =
            "https://maps.googleapis.com/maps/api/js?key=" +
            encodeURIComponent(config.key);
          script.onload = () => resolve();
          script.onerror = reject;
          document.head.append(script);
        });
        await sdk;
        if (cancel) return;
        const coord = ([lat, lng]: Point) => ({ lat, lng });
        const map = (base.current ??= new google.maps.Map(div.current!, {
          center: coord(pts[0] || center.current),
          zoom: 13,
          mapTypeControl: false,
          streetViewControl: false,
        }));
        const bounds = new google.maps.LatLngBounds();
        const markers = pts.map((p) => {
          bounds.extend(coord(p));
          return new google.maps.Marker({
            map,
            position: coord(p),
            label: p === a?.p ? "A" : "B",
          });
        });
        const paths = lines.flatMap((l) => {
          const path = l.path.map(coord);
          path.forEach((p) => bounds.extend(p));
          return [
            new google.maps.Polyline({
              map,
              path,
              strokeColor: "#fff",
              strokeWeight: 11,
              zIndex: 1,
            }),
            new google.maps.Polyline({
              map,
              path,
              strokeColor: l.color,
              strokeWeight: 7,
              zIndex: 2,
              strokeOpacity: l.dashed ? 0 : 1,
              icons: l.dashed
                ? [
                    {
                      icon: {
                        path: google.maps.SymbolPath.CIRCLE,
                        scale: 3,
                        strokeOpacity: 1,
                        strokeWeight: 1,
                        fillOpacity: 1,
                        fillColor: l.color,
                      },
                      repeat: "10px",
                    },
                  ]
                : [],
            }),
          ];
        });
        if (pts.length > 1) map.fitBounds(bounds, 60);
        else if (pts.length) map.setCenter(coord(pts[0]));
        const listener = map.addListener("center_changed", () => {
          const p = map.getCenter()!;
          center.current = [p.lat(), p.lng()];
        });
        const c = map.getCenter();
        if (c) center.current = [c.lat(), c.lng()];
        dispose = () => {
          listener.remove();
          [...markers, ...paths].forEach((o) => o.setMap(null));
        };
      } else {
        const map = L.map(div.current!, {
          zoomSnap: 0.25,
          zoomAnimation: false,
          fadeAnimation: false,
        }).setView(pts[0] || center.current, 13);
        dispose = () => map.remove();
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
          attribution:
            '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
          maxZoom: 19,
          referrerPolicy: "strict-origin-when-cross-origin",
        })
          .on("tileerror", () => set("Some map tiles unavailable"))
          .addTo(map);
        for (const line of lines) {
          L.polyline(line.path, {
            color: "#fff",
            weight: 11,
            opacity: 0.95,
            interactive: false,
            className: "route-outline",
          }).addTo(map);
        }
        for (const line of lines) {
          L.polyline(line.path, {
            color: line.color,
            weight: line.dashed ? 6 : 7,
            dashArray: line.dashed ? "1 10" : undefined,
            lineCap: "round",
            className: "route-path",
          })
            .addTo(map)
            .bindTooltip(
              Object.assign(document.createElement("span"), {
                textContent: line.label,
              }),
              { sticky: true },
            );
        }
        [a, b].forEach(
          (p, i) =>
            p &&
            L.marker(p.p, {
              icon: L.divIcon({
                className: "pin p" + i,
                html: i ? "B" : "A",
                iconSize: [34, 34],
              }),
            })
              .addTo(map)
              .bindTooltip(
                Object.assign(document.createElement("span"), {
                  textContent: p.name,
                }),
                r
                  ? { permanent: true, direction: "auto", offset: [12, 0] }
                  : { permanent: true, direction: "top", offset: [0, -17] },
              ),
        );
        if (r) {
          const rides = r.legs.filter((l) =>
            ["Bus", "Metro", "Other"].includes(l.mode),
          );
          for (const l of rides) {
            for (const [p, name] of [
              [l.boarding ?? l.path[0], "Board at " + (l.from || "stop")],
              [l.alighting ?? l.path.at(-1), "Get off at " + (l.to || "stop")],
            ] as const)
              if (p)
                L.circleMarker(p, {
                  radius: 6,
                  color: routeColor(l),
                  fillColor: "white",
                  fillOpacity: 1,
                })
                  .bindTooltip(
                    Object.assign(document.createElement("span"), {
                      textContent: l.line + " · " + name,
                    }),
                  )
                  .addTo(map);
          }
          const layer = L.layerGroup().addTo(map);
          const ids = !config.otp
            ? []
            : rides.filter((l) => l.mode === "Bus").map((l) => l.trip);
          const update = async () => {
            const fixes = await api("positions", { ids }).catch(() => []);
            if (cancel) return;
            layer.clearLayers();
            status("No recent GPS for this trip");
            for (const f of fixes) {
              const l = rides.find(
                (l) =>
                  l.trip === f.trip &&
                  f.date === l.serviceDate?.replaceAll("-", ""),
              );
              if (l) {
                status("BMTC GPS · " + time(f.at));
                L.marker(f.p, {
                  icon: L.divIcon({
                    className: "pin p1",
                    html: "🚌",
                    iconSize: [34, 34],
                  }),
                })
                  .bindTooltip(
                    Object.assign(document.createElement("span"), {
                      textContent: l.line + " · Reclaim GPS · " + time(f.at),
                    }),
                    { permanent: true },
                  )
                  .addTo(layer);
              }
            }
          };
          if (ids.length) {
            void update();
            const timer = setInterval(update, 60000);
            dispose = () => {
              clearInterval(timer);
              map.remove();
            };
          }
        }
        if (pts.length > 1)
          map.fitBounds(pts.concat(lines.flatMap((l) => l.path)), {
            padding: [44, 40],
            maxZoom: 16,
          });
        const sync = () => {
          const c = map.getCenter();
          center.current = [c.lat, c.lng];
        };
        map.on("move", sync);
        sync();
      }
    }
    draw().catch(() => set("Map unavailable · use text search"));
    return () => {
      cancel = true;
      dispose();
    };
  }, [a, b, r, config]);
  return (
    <aside aria-label="Bengaluru map">
      <div ref={div} className="map" />
      {tracking && !picking && <small className="gps">{tracking}</small>}
      {error && <small className="warning">{error}</small>}
      {picking && (
        <>
          <MapPin className="cross" size={42} fill="#ffcc54" />
          <div className="confirm">
            <button className="primary" onClick={() => pick(center.current)}>
              <Check />
              Set {picking} at centre
            </button>
            <button onClick={() => pick()}>Cancel</button>
          </div>
        </>
      )}
    </aside>
  );
}
