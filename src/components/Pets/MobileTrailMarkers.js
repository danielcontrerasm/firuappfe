import React, { useEffect, useMemo, useState } from "react";
import { Marker, Popup, Tooltip, useMap } from "react-leaflet";
import L from "leaflet";
import { usePetImage } from "../../services/usePetImage.ts";

const timeFormat = new Intl.DateTimeFormat("es-CO", { hour: "2-digit", minute: "2-digit" });

// Reserve space for the final pin first, then the first position and numbered stops.
function visibleStops(points, zoom) {
  if (!points.length) return [];
  const spacing = 48;
  const cells = new Map();
  const visible = [];
  function add(index) {
    const point = points[index];
    const pixel = L.CRS.EPSG3857.latLngToPoint(L.latLng(point.latitude, point.longitude), zoom);
    const x = Math.floor(pixel.x / spacing);
    const y = Math.floor(pixel.y / spacing);
    for (let col = x - 1; col <= x + 1; col++) {
      for (let row = y - 1; row <= y + 1; row++) {
        if (cells.get(`${col},${row}`)?.some(other => pixel.distanceTo(other) < spacing)) return;
      }
    }
    const key = `${x},${y}`;
    const cell = cells.get(key) || [];
    cell.push(pixel);
    cells.set(key, cell);
    visible.push(index);
  }
  add(points.length - 1);
  for (let index = 0; index < points.length - 1; index++) add(index);
  return visible;
}

function createPetPin(imageUrl) {
  const head = document.createElement("span");
  const photo = document.createElement("img");
  photo.alt = "";
  photo.onerror = () => { photo.onerror = null; photo.src = "/logo-head.png"; };
  photo.src = imageUrl || "/logo-head.png";
  head.appendChild(photo);
  return L.divIcon({ className: "firu-trail-end-pin", html: head, iconSize: [44, 52], iconAnchor: [22, 52], popupAnchor: [0, -52] });
}

export default function MobileTrailMarkers({ points, pet, numberedIcon }) {
  const map = useMap();
  const [zoom, setZoom] = useState(() => map.getZoom());
  const photo = usePetImage(pet.id, pet.imageUrl);
  const petPin = useMemo(() => createPetPin(photo), [photo]);
  const indices = useMemo(() => visibleStops(points, zoom), [points, zoom]);

  useEffect(() => {
    const onZoom = () => setZoom(map.getZoom());
    onZoom();
    map.on("zoomend", onZoom);
    return () => { map.off("zoomend", onZoom); };
  }, [map]);

  return indices.map(index => {
    const point = points[index];
    const last = index === points.length - 1;
    const timestamp = new Date(point.timestamp);
    const timed = Boolean(point.timestamp) && Number.isFinite(timestamp.getTime());
    return (
      <Marker key={index} position={[point.latitude, point.longitude]} icon={last ? petPin : numberedIcon(index)}
        title={last ? `Última posición de ${pet.name}` : `Posición ${index + 1}`}>
        {(index === 0 || last) && timed &&
          <Tooltip permanent direction="bottom" offset={[0, last ? 0 : 13]} className="firu-trail-time">{timeFormat.format(timestamp)}</Tooltip>}
        <Popup>
          <strong>{pet.name}</strong><br />
          {last ? "Última posición" : `Posición ${index + 1}`}<br />
          {point.latitude.toFixed(5)}, {point.longitude.toFixed(5)}
          {timed && <><br />{timestamp.toLocaleString("es-CO")}</>}
        </Popup>
      </Marker>
    );
  });
}
