import React, { useState } from "react";
import AddRoundedIcon from "@mui/icons-material/AddRounded";
import BusinessCenterOutlinedIcon from "@mui/icons-material/BusinessCenterOutlined";
import DeleteOutlineRoundedIcon from "@mui/icons-material/DeleteOutlineRounded";
import ExpandMoreRoundedIcon from "@mui/icons-material/ExpandMoreRounded";
import HomeOutlinedIcon from "@mui/icons-material/HomeOutlined";
import ParkOutlinedIcon from "@mui/icons-material/ParkOutlined";
import PetsOutlinedIcon from "@mui/icons-material/PetsOutlined";
import PlaceOutlinedIcon from "@mui/icons-material/PlaceOutlined";
import MobileNavigation from "../Dashboard/ui/MobileNavigation.tsx";
import MobileSectionHeader from "../Dashboard/ui/MobileSectionHeader.tsx";
import { petMapHref } from "./petTrackingLinks.ts";
import "./mobileGeofence.css";

function ZoneIcon({ name }) {
  if (/casa|hogar|home/i.test(name)) return <HomeOutlinedIcon />;
  if (/parque|finca|park/i.test(name)) return <ParkOutlinedIcon />;
  if (/trabajo|oficina|work/i.test(name)) return <BusinessCenterOutlinedIcon />;
  return <PlaceOutlinedIcon />;
}

export function GeofenceSwitch({ zone, onToggle, readOnly = false }) {
  const enabled = zone.enabled !== false;
  const message = zone.toggleError || (zone.togglePending ? "Guardando cambio…" : zone.toggleUnavailable);
  const messageId = React.useId();
  return <>
    <button type="button" role="switch" className="firu-zone-switch"
      aria-checked={enabled} aria-label={`Zona segura ${zone.name}${zone.petName ? ` de ${zone.petName}` : ""}`}
      aria-describedby={message ? messageId : undefined}
      disabled={readOnly || zone.togglePending || Boolean(zone.toggleUnavailable)}
      onClick={() => onToggle(zone, !enabled)}>
      <span aria-hidden="true" />
    </button>
    {message && <p id={messageId} className="firu-zone-change" role={zone.toggleError ? "alert" : "status"}>{message}</p>}
  </>;
}

export default function MobileGeofenceView({
  petId, selectedPet, pets, onSelectPet, loadingPets, loading, error, demo, zones,
  limitReached, plan, loadingPlan, feedback, creating, onStart, onCancel, name,
  setName, mode, setMode, radius, setRadius, pointCount, canSave, saving, onSave,
  onDelete, onToggle, renderMap,
}) {
  const [expandedZone, setExpandedZone] = useState(null);
  const unavailable = !loadingPets && petId !== "all" && !selectedPet;
  const hint = demo ? "Demostración · El estado se guarda en este dispositivo"
    : error || (loadingPets || loading ? "Cargando zonas seguras…"
      : unavailable ? "Esta mascota no está disponible."
      : !pets.length ? "Aún no tienes mascotas registradas."
      : petId === "all" ? "Elige una mascota para crear una geocerca."
      : limitReached ? `Alcanzaste el límite de zonas del plan ${plan} para ${selectedPet.name}.`
      : "");
  const showEmpty = !loading && !loadingPets && !error && !unavailable && pets.length > 0 && !zones.length;

  return (
    <main className="firu-zones-mobile">
      <MobileSectionHeader backTo={petMapHref(petId)} />
      <section className="firu-zones-body" aria-labelledby="firu-zone-title">
        <h1 id="firu-zone-title">{creating ? "Nueva geocerca" : "Zonas seguras"}</h1>
        <label className="firu-zone-pet-field">
          <PetsOutlinedIcon aria-hidden="true" />
          <span>Mascota</span>
          <select aria-label="Mascota para la zona segura" disabled={creating || loadingPets || demo || !pets.length}
            value={petId} onChange={event => onSelectPet(event.target.value)}>
            {!demo && <option value="all">Todas las mascotas</option>}
            {petId !== "all" && !selectedPet && <option value={petId}>
              {loadingPets ? `Mascota ${petId} · Cargando…` : `Mascota ${petId}`}
            </option>}
            {pets.map(pet => <option key={pet.id} value={pet.id}>{pet.name}</option>)}
          </select>
        </label>

        {hint && <p className="firu-zone-hint" role="status">{hint}</p>}
        {feedback && <p className="firu-zone-hint" role="alert">{feedback}</p>}

        {creating ? (
          <form className="firu-zone-editor" onSubmit={event => { event.preventDefault(); if (canSave && !saving) onSave(); }}>
            <label>Nombre de la zona
              <input required value={name} disabled={saving} onChange={event => setName(event.target.value)} />
            </label>
            <fieldset disabled={saving}>
              <legend>Forma de la zona</legend>
              <div className="firu-zone-segments">
                <button type="button" aria-pressed={mode === "circle"} onClick={() => setMode("circle")}>Círculo</button>
                <button type="button" aria-pressed={mode === "polygon"} onClick={() => setMode("polygon")}>Polígono</button>
              </div>
            </fieldset>
            {mode === "circle" && <label>Radio (metros)
              <input type="number" min="50" max="2000" required disabled={saving} value={radius}
                onChange={event => setRadius(event.target.value)} />
            </label>}
            <p className="firu-zone-instructions">{mode === "circle" ? "Toca el mapa para colocar el centro."
              : `Marca al menos tres puntos en el mapa. Puntos marcados: ${pointCount}.`}</p>
            <div className="firu-zone-map">{renderMap(zones)}</div>
            <div className="firu-zone-editor-actions">
              <button type="button" className="firu-zone-secondary" disabled={saving} onClick={onCancel}>Cancelar</button>
              <button type="submit" className="firu-zone-primary" disabled={!canSave || saving}>{saving ? "Guardando…" : "Guardar zona"}</button>
            </div>
          </form>
        ) : (
          <>
            {!demo && <button type="button" className="firu-zone-primary firu-zone-create"
              disabled={!selectedPet || limitReached || loading || loadingPets || loadingPlan || Boolean(error)}
              onClick={() => { setExpandedZone(null); onStart(); }}>
              <AddRoundedIcon />Nueva geocerca
            </button>}
            {showEmpty && <div className="firu-zone-empty">
              <HomeOutlinedIcon />
              <p>{selectedPet ? `${selectedPet.name} aún no tiene zonas seguras.` : "Aún no hay zonas seguras guardadas."}</p>
            </div>}
            {zones.length > 0 && <ul className="firu-zone-list" aria-label="Geocercas guardadas">
              {zones.map(zone => {
                const key = JSON.stringify([zone.petId, zone.id]);
                const expanded = expandedZone === key;
                const enabled = zone.enabled !== false;
                const ownerLabel = petId === "all" && zone.petName ? ` de ${zone.petName}` : "";
                return (
                  <li key={key}>
                    <div className="firu-zone-controls">
                      <button type="button" className="firu-zone-row" aria-expanded={expanded}
                        aria-label={`${expanded ? "Ocultar" : "Ver"} ${zone.name} en el mapa${ownerLabel}`}
                        onClick={() => setExpandedZone(expanded ? null : key)}>
                        <span className="firu-zone-symbol"><ZoneIcon name={zone.name} /></span>
                        <span className="firu-zone-details"><strong>{zone.name}</strong>
                          <small>{petId === "all" && zone.petName ? `${zone.petName} · ` : ""}
                            {zone.type === "circle" ? `Zona segura · ${Math.round(zone.radiusMeters)} m` : `Polígono · ${zone.coordinates.length} puntos`}
                            {!enabled && " · Inactiva"}</small>
                        </span>
                        <ExpandMoreRoundedIcon className="firu-zone-chevron" />
                      </button>
                      <GeofenceSwitch zone={zone} onToggle={onToggle} readOnly={!onToggle} />
                    </div>
                    {expanded && <div className="firu-zone-preview">
                      <div className="firu-zone-map">{renderMap([zone])}</div>
                      {!demo && <button type="button" className="firu-zone-delete" disabled={zone.togglePending} onClick={() => onDelete(zone)}>
                        <DeleteOutlineRoundedIcon />{Number(zone.id) > 0 ? "Eliminar zona" : `Eliminar las zonas de ${zone.petName}`}
                      </button>}
                    </div>}
                  </li>
                );
              })}
            </ul>}
          </>
        )}
      </section>
      <MobileNavigation petId={petId} />
    </main>
  );
}
