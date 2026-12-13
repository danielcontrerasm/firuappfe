import React, { useMemo, useState } from "react";
import L from "leaflet";
import { Alert, Dialog, DialogContent, DialogTitle, IconButton } from "@mui/material";
import CloseRoundedIcon from "@mui/icons-material/CloseRounded";
import TuneRoundedIcon from "@mui/icons-material/TuneRounded";
import ExpandMoreRoundedIcon from "@mui/icons-material/ExpandMoreRounded";
import LocationOnRoundedIcon from "@mui/icons-material/LocationOnRounded";
import RouteOutlinedIcon from "@mui/icons-material/RouteOutlined";
import PetsOutlinedIcon from "@mui/icons-material/PetsOutlined";
import MobileSectionHeader from "../Dashboard/ui/MobileSectionHeader.tsx";
import { isDemoGeofenceEnabled } from "../Dashboard/ui/dashboardDemoData.ts";
import MobileNavigation from "../Dashboard/ui/MobileNavigation.tsx";
import { isGpsOnline, useGpsStatusTime } from "../Dashboard/ui/petConnectivity.ts";
import { usePetReports } from "../../services/usePetReports.ts";
import { MobilePetPhoto } from "./MobilePetRow.tsx";
import { PetBattery, PetStatusBadge } from "./mobilePetTelemetry.tsx";
import { petMapHref } from "./petTrackingLinks.ts";
import "./mobileRouteHistory.css";

const labelsByDay = { monday: "Lunes", tuesday: "Martes", wednesday: "Miércoles", thursday: "Jueves", friday: "Viernes", saturday: "Sábado", sunday: "Domingo" };
const distanceFormat = new Intl.NumberFormat("es-CO", { maximumFractionDigits: 2 });
const routeDays = new Intl.DateTimeFormat("es-CO", { day: "numeric", month: "short" });
const routeTimes = new Intl.DateTimeFormat("es-CO", { hour: "2-digit", minute: "2-digit" });
const periodName = minutes => minutes === 60 ? "Última hora" : `Últimos ${minutes} minutos`;

export default function MobileRouteHistory({
  pet, pets, onSelectPet, linkedPetId, loadingPets, petLoadError, loadingRoute, map, coords,
  mapStyle, onToggleLayer, demo, reportsUrl, periods, range, setRange, appliedRange,
  onPreset, onApply, onClear, feedback, onExport, exporting, canExport, historyDays,
  week, weekTotal, loadingWeek, historyNavigation, savedWalks,
}) {
  const [optionsOpen, setOptionsOpen] = useState(false);
  const reports = usePetReports(reportsUrl, Boolean(pet && !demo && !savedWalks));
  const report = reports[pet?.id];
  const lastReported = report?.timestamp ?? pet?.reportedAt;
  const now = useGpsStatusTime();
  const preset = periods.find(period => period.label === appliedRange?.presetLabel);
  const routeTitle = preset ? periodName(preset.minutes) : appliedRange ? "Recorrido por fechas" : "Ruta de hoy";
  const distance = useMemo(() => coords.reduce((meters, coord, index) =>
    index ? meters + L.latLng(coords[index - 1]).distanceTo(coord) : meters, 0) / 1000, [coords]);
  const emptyMessage = pet
    ? demo ? "Esta mascota de demostración no tiene recorridos guardados." : "Sin posiciones registradas en este período."
    : loadingPets ? "Cargando mascotas…" : petLoadError ? "No se pudieron cargar tus mascotas." : linkedPetId ? "La mascota seleccionada no está disponible."
      : pets.length ? "Selecciona una mascota para ver su recorrido." : "Aún no tienes mascotas registradas.";
  const feedbackAlert = feedback && <Alert severity={feedback.severity}>{feedback.message}</Alert>;

  return (
    <main className="firu-trail">
      <MobileSectionHeader backTo={petMapHref(pet?.id || linkedPetId)} action={!savedWalks &&
        <button type="button" aria-label="Opciones de historial" onClick={() => setOptionsOpen(true)}>
          <TuneRoundedIcon />
        </button>
      } />
      <header className="firu-trail-pet">
        {pet ? <MobilePetPhoto key={pet.id} petId={pet.id} name={pet.name} imageUrl={pet.imageUrl} />
          : <span className="firu-trail-paw"><PetsOutlinedIcon /></span>}
        <div className="firu-trail-pet-details">
          <div className="firu-trail-picker">
            <select aria-label="Mascota del historial" value={pet?.id ?? ""} disabled={!pets.length}
              onChange={event => onSelectPet(event.target.value)}>
              {!pet && <option value="">Seleccionar mascota</option>}
              {pets.map(option => <option key={option.id} value={option.id}>{option.name}</option>)}
            </select>
            <ExpandMoreRoundedIcon />
          </div>
          {pet?.breed && <span className="firu-trail-breed">{pet.breed}</span>}
          {pet && (lastReported || pet.status === "lost" || report?.status === "lost" || demo) &&
            <PetStatusBadge online={lastReported ? isGpsOnline(lastReported, Math.max(now, Date.now())) : demo}
              lost={pet.status === "lost" || report?.status === "lost"}
              zoneStatus={demo && !isDemoGeofenceEnabled(pet.id) ? undefined : report?.zone ?? pet.zoneStatus} />}
        </div>
        {pet && <div className="firu-trail-battery"><small>Batería</small><PetBattery value={report?.battery ?? pet.battery} /></div>}
      </header>
      {historyNavigation}
      {savedWalks || <>
      <section className="firu-trail-period">
        <h1>{routeTitle}</h1>
        {appliedRange && !preset && <span>
          {routeDays.format(new Date(appliedRange.from))}, {routeTimes.format(new Date(appliedRange.from))} – {routeDays.format(new Date(appliedRange.to))}, {routeTimes.format(new Date(appliedRange.to))}
        </span>}
      </section>
      {!optionsOpen && feedbackAlert}
      <section className={`firu-trail-map map-style-${mapStyle}`} aria-label="Mapa del recorrido">
        {map}
        {(!pet || loadingRoute || !coords.length) && feedback?.severity !== "error" &&
          <p className="firu-trail-message" role="status">{loadingRoute ? "Cargando recorrido…" : emptyMessage}</p>}
      </section>
      <div className="firu-trail-summary" aria-label="Resumen del recorrido">
        <div><RouteOutlinedIcon /><span><strong>{loadingRoute ? "…" : `${distanceFormat.format(distance)} km`}</strong>recorridos</span></div>
        <div><LocationOnRoundedIcon /><span><strong>{loadingRoute ? "…" : coords.length}</strong>posiciones</span></div>
      </div>
      </>}
      <MobileNavigation petId={pet?.id} />
      <Dialog open={optionsOpen} onClose={() => setOptionsOpen(false)} fullWidth maxWidth="xs" aria-labelledby="trail-options-title">
        <DialogTitle id="trail-options-title" className="firu-trail-dialog-title">
          Opciones de historial <IconButton aria-label="Cerrar opciones" onClick={() => setOptionsOpen(false)}><CloseRoundedIcon /></IconButton>
        </DialogTitle>
        <DialogContent className="firu-trail-options">
          {feedbackAlert}
          <fieldset disabled={!pet || demo}>
            <legend>Período del recorrido</legend>
            <div className="firu-trail-presets">
              <button type="button" aria-pressed={!appliedRange} onClick={() => { onClear(); setOptionsOpen(false); }}>Hoy</button>
              {periods.map(period => <button type="button" key={period.minutes}
                aria-pressed={appliedRange?.presetLabel === period.label} onClick={() => { onPreset(period); setOptionsOpen(false); }}>
                {periodName(period.minutes)}
              </button>)}
            </div>
            {["from", "to"].map(key => <label key={key}>{key === "from" ? "Desde" : "Hasta"}
              <input type="datetime-local" step="1" value={range[key]}
                onChange={event => setRange(current => ({ ...current, [key]: event.target.value }))} />
            </label>)}
            <button className="firu-trail-apply" type="button" onClick={() => { if (onApply()) setOptionsOpen(false); }}>Consultar recorrido</button>
            {historyDays && <small>Tu plan incluye los últimos {historyDays} días de historial.</small>}
          </fieldset>
          <button type="button" aria-pressed={mapStyle === "clean"} onClick={onToggleLayer}>Mapa claro</button>
          {pet && !demo && <>
            <details>
              <summary>Distancia semanal <b>{loadingWeek ? "…" : `${distanceFormat.format(weekTotal)} km`}</b></summary>
              <dl>{week.map(day => <div key={day.key}><dt>{labelsByDay[day.key]}</dt><dd>{loadingWeek ? "…" : `${distanceFormat.format(day.distanceKm)} km`}</dd></div>)}</dl>
            </details>
            <fieldset>
              <legend>Descargar reporte</legend>
              <div className="firu-trail-presets">{["pdf", "csv"].map(format =>
                <button type="button" key={format} disabled={Boolean(exporting)} onClick={() => onExport(format)}>
                  {exporting === format ? "Descargando…" : format.toUpperCase()}
                </button>)}</div>
              {!canExport && <small>Disponible con el plan Premium.</small>}
            </fieldset>
          </>}
        </DialogContent>
      </Dialog>
    </main>
  );
}
