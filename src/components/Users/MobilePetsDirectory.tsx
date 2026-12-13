import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Menu, MenuItem } from "@mui/material";
import TuneIcon from "@mui/icons-material/Tune";
import AccessTimeOutlinedIcon from "@mui/icons-material/AccessTimeOutlined";
import MoreHorizIcon from "@mui/icons-material/MoreHoriz";
import AddIcon from "@mui/icons-material/Add";
import MapOutlinedIcon from "@mui/icons-material/MapOutlined";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import DirectionsWalkRoundedIcon from "@mui/icons-material/DirectionsWalkRounded";
import PersonAddAltOutlinedIcon from "@mui/icons-material/PersonAddAltOutlined";
import { petMapHref, petRouteHref } from "../Pets/petTrackingLinks.ts";
import { MobilePetPhoto } from "../Pets/MobilePetRow.tsx";
import { formatReportAge, PetBattery, PetStatusBadge } from "../Pets/mobilePetTelemetry.tsx";
import { isGpsOnline, useGpsStatusTime } from "../Dashboard/ui/petConnectivity.ts";
import MobileSectionHeader from "../Dashboard/ui/MobileSectionHeader.tsx";
import { usePetReports } from "../../services/usePetReports.ts";
import type { PetRow } from "./PetsListPage.tsx";
import "./mobilePetsDirectory.css";

type Props = {
  rows: PetRow[];
  loading: boolean;
  onCreate: () => void;
  onEdit: (row: PetRow) => void;
  onShare: (row: PetRow) => void;
  onTemporaryAccess: (row: PetRow) => void;
  onDelete: (row: PetRow) => void;
};

export default function MobilePetsDirectory({ rows, loading, onCreate, onEdit, onShare, onTemporaryAccess, onDelete }: Props) {
  const reports = usePetReports();
  const [showFilters, setShowFilters] = useState(false);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [menu, setMenu] = useState<{ pet: PetRow; anchor: HTMLButtonElement } | null>(null);
  const clock = useGpsStatusTime();
  const now = Math.max(clock, Date.now());

  const entries = rows.map(pet => {
    const report = reports[pet.id];
    const timestamp = report?.timestamp ?? pet.reportedAt;
    return {
      pet,
      online: isGpsOnline(timestamp, now),
      lost: pet.status === "lost" || report?.status === "lost",
      zone: report?.zone ?? pet.zoneStatus,
      battery: report?.battery ?? pet.battery,
      age: formatReportAge(timestamp, now),
    };
  });
  const onlineCount = entries.filter(entry => entry.online).length;
  const term = search.trim().toLocaleLowerCase();
  const filtered = entries.filter(({ pet, online, lost }) => {
    const matchesStatus = filter === "all" || (filter === "online" && online) || (filter === "offline" && !online) || (filter === "lost" && lost);
    return matchesStatus && pet.name.toLocaleLowerCase().includes(term);
  });
  const runAction = (handler: (pet: PetRow) => void) => {
    if (menu) handler(menu.pet);
    setMenu(null);
  };

  return (
    <main className="firu-pets-directory">
      <MobileSectionHeader action={<button type="button" aria-label="Filtrar mascotas" aria-expanded={showFilters} onClick={() => setShowFilters(open => !open)}><TuneIcon /></button>} />
      <div className="firu-directory-content">
        <h1>Mis mascotas <span>{rows.length}</span></h1>
        <div className="firu-directory-counts">
          <span>{onlineCount} en línea</span>
          <span>{rows.length - onlineCount} sin conexión</span>
        </div>
        {showFilters && <div className="firu-directory-filters">
          <label>Buscar mascota<input value={search} onChange={event => setSearch(event.target.value)} type="search" /></label>
          <label>Estado<select value={filter} onChange={event => setFilter(event.target.value)}>
            <option value="all">Todas</option><option value="online">En línea</option><option value="offline">Sin conexión</option><option value="lost">Se busca</option>
          </select></label>
        </div>}
        <ul className="firu-directory-list" aria-label="Mis mascotas">
          {filtered.map(({ pet, online, lost, zone, age, battery }) => (
            <li key={pet.id} className="firu-directory-card">
              <Link className="firu-directory-open" to={petMapHref(pet.id)} aria-label={`Ver a ${pet.name} en el mapa`}>
                <MobilePetPhoto petId={pet.id} name={pet.name} imageUrl={pet.imageUrl} />
                <span className="firu-directory-card-content">
                  <strong>{pet.name}</strong>
                  <PetStatusBadge online={online} lost={lost} zoneStatus={zone} />
                  <span className="firu-directory-age"><AccessTimeOutlinedIcon />{age ? `Hace ${age}` : "Sin reporte GPS"}</span>
                </span>
                <PetBattery value={battery} />
                <ChevronRightIcon className="firu-directory-arrow" />
              </Link>
              <div className="firu-directory-actions">
                <Link to={petMapHref(pet.id)} aria-label={`Pasear con ${pet.name}`}><DirectionsWalkRoundedIcon />Pasear</Link>
                <button type="button" aria-label={`Acceso temporal de ${pet.name}`} onClick={() => onTemporaryAccess(pet)}>
                  <PersonAddAltOutlinedIcon />Acceso temporal
                </button>
                <button type="button" className="firu-directory-more" aria-haspopup="menu" aria-expanded={menu?.pet.id === pet.id} aria-label={`Acciones de ${pet.name}`} onClick={event => setMenu({ pet, anchor: event.currentTarget })}><MoreHorizIcon /></button>
              </div>
            </li>
          ))}
        </ul>
        {!filtered.length && <p className="firu-directory-empty" role="status">{loading ? "Cargando mascotas…" : rows.length ? "Ninguna mascota coincide con los filtros." : "Aún no tienes mascotas registradas."}</p>}
        <div className="firu-directory-footer">
          <button type="button" onClick={onCreate}><AddIcon />Agregar mascota</button>
          <Link to="/owner-dashboard?pet=all"><MapOutlinedIcon />Ver todas en el mapa</Link>
        </div>
      </div>
      <Menu open={Boolean(menu)} anchorEl={menu?.anchor} onClose={() => setMenu(null)}>
        {menu && [
          <MenuItem key="route" component={Link} to={petRouteHref(menu.pet.id)}>Ver recorrido</MenuItem>,
          <MenuItem key="zone" component={Link} to={`/geofence?petId=${encodeURIComponent(menu.pet.id)}`}>Ver geocerca</MenuItem>,
        ]}
        <MenuItem onClick={() => runAction(onEdit)}>Editar</MenuItem>
        <MenuItem onClick={() => runAction(onShare)}>Compartir</MenuItem>
        <MenuItem onClick={() => runAction(onDelete)} sx={{ color: "error.main" }}>Eliminar</MenuItem>
      </Menu>
    </main>
  );
}
