import { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { MapPin, Check } from "lucide-react";
import type { Point, Place, Route } from "./core.ts";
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
  const [error, set] = useState("");
  useEffect(() => {
    let dispose = () => {},
      cancel = false;
    const pts = [a, b].filter(Boolean).map((p) => p!.p);
    const lines =
      r?.legs.map((l) => ({
        path: l.path,
        color:
          l.mode === "Metro"
            ? "#1861c7"
            : l.mode === "Bus"
              ? "#007559"
              : "#b14918",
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
        const paths = lines.map(
          (l) =>
            new google.maps.Polyline({
              map,
              path: l.path.map(coord),
              strokeColor: l.color,
            }),
        );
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
        lines.forEach((l) =>
          L.polyline(l.path, { color: l.color, weight: 6 }).addTo(map),
        );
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
                { permanent: true, direction: "top", offset: [0, -17] },
              ),
        );
        if (pts.length > 1)
          map.fitBounds(pts, { padding: [55, 65], maxZoom: 16 });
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
