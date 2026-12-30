import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

export default function MapView({ points, selected }) {
  const container = useRef(null);
  const map = useRef(null);
  useEffect(() => {
    const view = L.map(container.current, { scrollWheelZoom: false });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(view);
    const markers = new Map();
    for (const item of points) {
      const label = document.createElement("strong");
      label.textContent = item.name;
      const marker = L.circleMarker(item.coordinates, {
        radius: 9, weight: 2, color: "white", fillColor: item.hotel ? "#124f48" : "#b84d10", fillOpacity: 1,
      }).bindPopup(label).addTo(view);
      markers.set(item, marker);
    }
    view.fitBounds(points.map(p => p.coordinates), { padding: [25,25], maxZoom: 14 });
    map.current = { view, markers };
    const observer = new ResizeObserver(() => view.invalidateSize());
    observer.observe(container.current);
    return () => { observer.disconnect(); view.remove(); map.current = null; };
  }, [points]);
  useEffect(() => {
    const marker = map.current?.markers.get(selected);
    if (marker) {
      map.current.view.setView(marker.getLatLng(), 15);
      marker.openPopup();
    }
  }, [selected, points]);
  return <div ref={container} className="place-map" aria-label="Interactive destination map" />;
}
