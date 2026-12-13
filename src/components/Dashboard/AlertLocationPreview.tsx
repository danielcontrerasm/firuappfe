import React, { useMemo } from "react";
import { Circle, MapContainer, Marker, TileLayer } from "react-leaflet";
import L from "leaflet";
import type { LiveAlert } from "../../services/useLiveAlerts.ts";

const homeIcon = L.divIcon({
  className: "firu-event-home-pin",
  html: "⌂",
  iconSize: [25, 25], iconAnchor: [12, 12],
});

export default function AlertLocationPreview({ position, zone, photo }: {
  position: [number, number];
  zone?: LiveAlert["zone"];
  photo?: string;
}) {
  const petIcon = useMemo(() => {
    const badge = document.createElement("span");
    if (photo) {
      const image = document.createElement("img");
      image.src = photo;
      image.alt = "";
      badge.appendChild(image);
    } else {
      badge.textContent = "!";
    }
    return L.divIcon({ className: "firu-event-map-pin", html: badge, iconSize: [37, 45], iconAnchor: [18, 45] });
  }, [photo]);
  const bounds = zone ? L.latLng(zone.center).toBounds(zone.radiusMeters * 2).extend(position) : undefined;
  return (
    <div className="firu-event-map" aria-label="Ubicación de la alerta" role="img">
      <MapContainer
        key={JSON.stringify([position, zone])} center={bounds ? undefined : position} zoom={bounds ? undefined : 16} bounds={bounds}
        boundsOptions={{ paddingTopLeft: [16, 38], paddingBottomRight: [16, 14], maxZoom: 17 }}
        zoomControl={false} scrollWheelZoom={false} doubleClickZoom={false} dragging={false}
        keyboard={false} touchZoom={false} boxZoom={false}
      >
        <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' />
        {zone && <>
          <Circle center={zone.center} radius={zone.radiusMeters} interactive={false} pathOptions={{ color: "#008878", weight: 2, dashArray: "5 4", fillOpacity: .18 }} />
          <Marker position={zone.center} icon={homeIcon} interactive={false} keyboard={false} />
        </>}
        <Marker position={position} icon={petIcon} interactive={false} keyboard={false} />
      </MapContainer>
    </div>
  );
}
