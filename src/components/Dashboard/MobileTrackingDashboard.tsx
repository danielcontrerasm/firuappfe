import React, { useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Avatar, Badge, Box, IconButton } from "@mui/material";
import NotificationsNoneIcon from "@mui/icons-material/NotificationsNone";
import AddIcon from "@mui/icons-material/Add";
import SearchIcon from "@mui/icons-material/Search";
import TuneIcon from "@mui/icons-material/Tune";
import BatteryFullOutlinedIcon from "@mui/icons-material/BatteryFullOutlined";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import PetsOutlinedIcon from "@mui/icons-material/PetsOutlined";
import RouteOutlinedIcon from "@mui/icons-material/RouteOutlined";
import FiruBrand from "./ui/FiruBrand.tsx";
import FiruappMapView from "./ui/FiruappMapView.tsx";
import FiruappSidebar from "./ui/FiruappSidebar.tsx";
import { Pet, PetDataMode } from "./ui/FiruappStyles.ts";
import DashboardControls, { DashboardControlsProps } from "./ui/DashboardControls.tsx";
import { usePetImage } from "../../services/usePetImage.ts";

function PetPhoto({ pet }: { pet: Pet }) {
  const src = usePetImage(pet.apiId || pet.id, pet.imageUrl || pet.avatarUrl);
  return <Avatar src={src} alt={pet.name} className="firu-pet-photo">{pet.name.charAt(0)}</Avatar>;
}

export default function MobileTrackingDashboard({ pets, selectedPetId, mapFocusKey, onSelect, onLocationsChange, alertCount, city, filters, onFiltersChange, controls, petDataMode }: {
  pets: Pet[];
  selectedPetId?: string;
  mapFocusKey: number;
  onSelect: (id: string) => void;
  onLocationsChange: (locations: any[]) => void;
  alertCount: number;
  city?: string;
  filters: { city: string; neighborhood: string; ownerName: string; petName: string };
  onFiltersChange: React.Dispatch<React.SetStateAction<{ city: string; neighborhood: string; ownerName: string; petName: string }>>;
  controls: DashboardControlsProps;
  petDataMode: PetDataMode;
}) {
  const mapRef = useRef<HTMLDivElement>(null);
  const [showFilters, setShowFilters] = useState(false);
  const onlineCount = pets.filter(pet => pet.gpsOnline).length;
  const status = (pet: Pet) => pet.status === "lost" ? "Se busca" : pet.gpsOnline ? "En seguimiento" : "Sin conexión";
  const focusPetFromList = (id: string) => {
    onSelect(id);
    mapRef.current?.scrollIntoView({ block: "nearest" });
  };

  return (
    <div className="firu-mobile-tracking">
      <FiruappSidebar current="all" />
      <header className="firu-tracking-header">
        <FiruBrand horizontal />
        <IconButton component={Link} to="/alerts" aria-label="Ver alertas" className="firu-notification-button">
          <Badge badgeContent={alertCount} color="error"><NotificationsNoneIcon /></Badge>
        </IconButton>
      </header>
      <Box sx={{ px: 2, pb: 1.5 }}><DashboardControls {...controls} /></Box>
      <div className="firu-pet-chips" aria-label="Seleccionar mascota">
        {pets.map(pet => <button key={pet.id} type="button" className={`firu-pet-chip${selectedPetId === pet.id ? " is-selected" : ""}`} aria-pressed={selectedPetId === pet.id} onClick={() => focusPetFromList(pet.id)}>
          <PetPhoto pet={pet} /><span><strong>{pet.name}</strong><small className={pet.gpsOnline ? "is-online" : ""}><i />{pet.gpsOnline ? "En vivo" : "Sin conexión"}</small></span>
        </button>)}
        <IconButton component={Link} to="/pets" aria-label="Gestionar mascotas" className="firu-add-pet"><AddIcon /></IconButton>
      </div>
      <main>
        <div className="firu-tracking-map" ref={mapRef}>
          <FiruappMapView
            pets={pets}
            petDataMode={petDataMode}
            locationCity={city}
            focusOnPetTap
            selectedPetId={selectedPetId}
            mapFocusKey={mapFocusKey}
            onSelectPet={onSelect}
            onLocationsChange={onLocationsChange}
            showGeofences={controls.showGeofences}
            onShowGeofencesChange={controls.onShowGeofencesChange}
            mapStyle={controls.mapStyle}
            onMapStyleChange={controls.onMapStyleChange}
          />
          <div className="firu-map-summary">
            <div><PetsOutlinedIcon /><span><strong>{pets.length} mascotas</strong><small>En seguimiento</small></span></div>
            <div><span className={`firu-live-dot${onlineCount ? " is-online" : ""}`} /><span><strong>{onlineCount} GPS</strong><small>En línea</small></span></div>
            <Link to="/routes/recent"><RouteOutlinedIcon /><span><strong>Historial</strong><small>Ver recorridos</small></span></Link>
          </div>
        </div>
        <section className="firu-pets-sheet" aria-label="Mis mascotas">
          <div className="firu-sheet-handle" />
          <div className="firu-section-heading"><h1>Mis mascotas ({pets.length})</h1><Link to="/pets">Ver todas <ChevronRightIcon /></Link></div>
          <div className="firu-pet-search">
            <label><SearchIcon /><input aria-label="Buscar mascota" placeholder="Buscar mascota…" value={filters.petName} onChange={e => onFiltersChange(current => ({ ...current, petName: e.target.value }))} /></label>
            <button type="button" onClick={() => setShowFilters(!showFilters)} aria-expanded={showFilters}><TuneIcon /><span>Filtrar</span></button>
          </div>
          {showFilters && <div className="firu-mobile-filters">
            {([['city', 'Ciudad'], ['neighborhood', 'Barrio'], ['ownerName', 'Nombre del dueño']] as const).map(([key, label]) => <label key={key}>{label}<input value={filters[key]} onChange={event => onFiltersChange(current => ({ ...current, [key]: event.target.value }))} /></label>)}
            <button type="button" className="firu-text-button" onClick={() => onFiltersChange({ city: '', neighborhood: '', ownerName: '', petName: '' })}>Limpiar filtros</button>
          </div>}
          <div className="firu-mobile-pet-list">
            {pets.map(pet => <button type="button" key={pet.id} className="firu-mobile-pet-row" onClick={() => focusPetFromList(pet.id)}>
              <PetPhoto pet={pet} />
              <span className="firu-pet-name"><strong>{pet.name}</strong><small>{pet.breed || pet.race || 'Mascota'}</small></span>
              <span className={`firu-status-badge ${pet.status === 'lost' ? 'is-lost' : pet.gpsOnline ? 'is-online' : ''}`}><i />{status(pet)}</span>
              <span className="firu-battery"><BatteryFullOutlinedIcon />{pet.battery == null ? '—' : `${pet.battery}%`}</span>
              <ChevronRightIcon />
            </button>)}
            {!pets.length && <div className="firu-empty-state"><PetsOutlinedIcon /><h2>No hay mascotas para mostrar</h2><p>Agrega una mascota o ajusta los filtros para encontrarla.</p><Link to="/pets">Gestionar mascotas</Link></div>}
          </div>
        </section>
      </main>
    </div>
  );
}
