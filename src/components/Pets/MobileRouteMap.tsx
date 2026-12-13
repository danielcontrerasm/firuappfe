import React, { useEffect, useMemo, useState } from "react";
import L from "leaflet";
import { MapContainer, Marker, Polyline, TileLayer, useMap } from "react-leaflet";
import { usePetImage } from "../../services/usePetImage.ts";
import type { RouteFix, RouteStop } from "./mobileRouteGeometry.ts";
import "./mobileRouteMap.css";

type Point = [number, number];
type Props = {
  points: RouteFix[];
  stops: RouteStop[];
  pet?: { id: string; apiId?: string; name: string; imageUrl?: string; avatarUrl?: string };
  currentIndex: number | null;
  fitKey: number;
  emptyCenter?: Point;
  emptyZoom?: number;
};

const mapOrigin: Point = [6.235, -75.585];
const clock = new Intl.DateTimeFormat("es-CO", { hour: "numeric", minute: "2-digit", hour12: true });
const homeIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m2.5 10.5 9.5-8 9.5 8M5 9v11h5v-6h4v6h5V9"/></svg>';

function FrameRoute({ positions, fitKey, emptyCenter: [latitude, longitude], emptyZoom }: {
  positions: Point[]; fitKey: number; emptyCenter: Point; emptyZoom: number;
}) {
  const map = useMap();
  useEffect(() => {
    function fit() {
      map.invalidateSize({ pan: false });
      if (!positions.length) {
        map.setView([latitude, longitude], emptyZoom, { animate: false });
        return;
      }
      const size = map.getSize();
      if (size.x < 1 || size.y < 1) return;
      // Keep endpoint photos below the floating date and pet selectors.
      const top = Math.min(242, size.y * 0.46);
      const bottom = Math.min(50, size.y * 0.12);
      const side = Math.min(47, size.x * 0.14);
      map.fitBounds(L.latLngBounds(positions), {
        paddingTopLeft: [side, top], paddingBottomRight: [side, bottom], maxZoom: 17, animate: false,
      });
    }
    fit();
    const observer = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(fit);
    observer?.observe(map.getContainer());
    return () => { observer?.disconnect(); };
  }, [map, positions, fitKey, latitude, longitude, emptyZoom]);
  return null;
}

function RouteArrows({ positions }: { positions: Point[] }) {
  const map = useMap();
  const [zoom, setZoom] = useState(() => map.getZoom());
  useEffect(() => {
    const update = () => setZoom(map.getZoom());
    map.on("zoomend", update);
    update();
    return () => { map.off("zoomend", update); };
  }, [map]);
  const arrows = useMemo(() => {
    const vertices = positions.map(position => map.project(position, zoom));
    const lengths = vertices.map((point, i) => i === 0 ? 0 : point.distanceTo(vertices[i - 1]));
    const total = lengths.reduce((sum, length) => sum + length, 0);
    const spacing = Math.max(45, total / 12);
    let traveled = 0;
    let target = spacing;
    const result = [];
    for (let i = 1; i < vertices.length; i++) {
      const length = lengths[i];
      const a = vertices[i - 1];
      const vector = vertices[i].subtract(a);
      while (length && target <= traveled + length && target < total - 17) {
        const pixel = a.add(vector.multiplyBy((target - traveled) / length));
        const angle = Math.atan2(vector.y, vector.x) * 180 / Math.PI;
        const icon = L.divIcon({
          className: "firu-path-arrow", iconSize: [12, 12], iconAnchor: [6, 6],
          html: `<i style="transform:rotate(${angle}deg)"></i>`,
        });
        result.push({ position: map.unproject(pixel, zoom), icon });
        target += spacing;
      }
      traveled += length;
    }
    return result;
  }, [map, positions, zoom]);
  return <>{arrows.map((arrow, i) =>
    <Marker key={i} position={arrow.position} icon={arrow.icon} interactive={false} keyboard={false} zIndexOffset={-400} />)}</>;
}

function PetMarker({ position, timestamp, image, name }: { position: Point; timestamp: string; image?: string; name: string }) {
  const icon = useMemo(() => {
    const pin = document.createElement("div");
    pin.className = "firu-path-pet";
    const photo = document.createElement("img");
    photo.alt = "";
    photo.onerror = () => { photo.onerror = null; photo.src = "/logo-head.png"; };
    photo.src = image || "/logo-head.png";
    pin.appendChild(photo);
    const time = Date.parse(timestamp);
    if (Number.isFinite(time)) {
      const label = document.createElement("span");
      label.className = "firu-path-label";
      label.textContent = clock.format(time);
      pin.appendChild(label);
    }
    return L.divIcon({ html: pin, className: "firu-path-pet-marker", iconSize: [64, 78], iconAnchor: [32, 76] });
  }, [timestamp, image]);
  return <Marker position={position} icon={icon} title={name} alt={name} interactive={false} keyboard={false} zIndexOffset={600} />;
}

export default function MobileRouteMap({ points, stops, pet, currentIndex, fitKey, emptyCenter = mapOrigin, emptyZoom = 13 }: Props) {
  const positions = useMemo(() => points.map(p => [p.latitude, p.longitude] as Point), [points]);
  const start = useMemo(() => L.divIcon({
    className: "firu-path-start-marker", html: `<span class="firu-path-home">${homeIcon}</span><span class="firu-path-label">Inicio</span>`,
    iconSize: [34, 34], iconAnchor: [17, 17],
  }), []);
  const pauses = useMemo(() => stops.map(stop => ({
    stop,
    icon: L.divIcon({
      className: "firu-path-stop-marker",
      html: `<i></i><span class="firu-path-label">${stop.minutes} min</span>`,
      iconSize: [25, 25], iconAnchor: [12, 12],
    }),
  })), [stops]);
  const index = Math.max(0, Math.min(points.length - 1, currentIndex ?? points.length - 1));
  const photo = usePetImage(pet?.apiId || pet?.id, pet?.imageUrl || pet?.avatarUrl);

  return <div className="firu-path-map" role="region" aria-label={pet ? `Mapa del recorrido de ${pet.name}` : "Mapa del recorrido"}>
    <MapContainer center={emptyCenter} zoom={emptyZoom} zoomSnap={0.25} zoomControl={false} style={{ height: "100%", width: "100%" }}>
      <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' />
      <FrameRoute positions={positions} fitKey={fitKey} emptyCenter={emptyCenter} emptyZoom={emptyZoom} />
      {positions.length > 1 && <>
        <Polyline positions={positions} interactive={false} pathOptions={{ color: "white", weight: 10, opacity: 0.95 }} />
        <Polyline positions={positions} interactive={false} pathOptions={{ color: "#009b82", weight: 6, opacity: 1 }} />
        <RouteArrows positions={positions} />
        <Marker position={positions[0]} icon={start} interactive={false} keyboard={false} />
      </>}
      {pauses.map(({ stop, icon }) => <Marker key={stop.startIndex} position={positions[stop.startIndex]}
        icon={icon} title={`Parada de ${stop.minutes} minutos`} interactive={false} keyboard={false} zIndexOffset={100} />)}
      {positions.length > 0 && <PetMarker position={positions[index]} timestamp={points[index].timestamp} image={photo} name={pet?.name || "Mascota"} />}
    </MapContainer>
  </div>;
}
