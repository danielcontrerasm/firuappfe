import React from "react";
import { Avatar } from "@mui/material";
import { Link } from "react-router-dom";
import RouteOutlinedIcon from "@mui/icons-material/RouteOutlined";
import RadarOutlinedIcon from "@mui/icons-material/RadarOutlined";
import BatteryFullOutlinedIcon from "@mui/icons-material/BatteryFullOutlined";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import { usePetImage } from "../../services/usePetImage.ts";
import { petRouteHref, petSectionHref } from "./petTrackingLinks.ts";

interface PetPhotoProps {
  petId: string;
  name: string;
  imageUrl?: string | null;
}

export function MobilePetPhoto({ petId, name, imageUrl }: PetPhotoProps) {
  const src = usePetImage(petId, imageUrl);
  return <Avatar src={src} alt="" className="firu-pet-photo">{name.charAt(0)}</Avatar>;
}

const statusLabels = {
  lost: "Se busca",
  online: "En seguimiento",
  offline: "Sin conexión",
  active: "Registrada",
};

type MobilePetRowProps = PetPhotoProps & React.ButtonHTMLAttributes<HTMLButtonElement> & {
  breed?: string;
  status: keyof typeof statusLabels;
  battery?: number;
};

export default function MobilePetRow({ petId, name, imageUrl, breed, status, battery, ...buttonProps }: MobilePetRowProps) {
  return (
    <div className="firu-pet-list-item">
      <button type="button" className="firu-mobile-pet-row" {...buttonProps}>
        <MobilePetPhoto petId={petId} name={name} imageUrl={imageUrl} />
        <span className="firu-pet-name"><strong>{name}</strong><small>{breed || "Mascota"}</small></span>
        <span className={`firu-status-badge is-${status}`}><i />{statusLabels[status]}</span>
        <span className="firu-battery"><BatteryFullOutlinedIcon />{battery == null ? "—" : `${battery}%`}</span>
        <ChevronRightIcon />
      </button>
      <div className="firu-pet-links">
        <Link to={petRouteHref(petId)} aria-label={`Ver recorrido de ${name}`}><RouteOutlinedIcon />Ver recorrido</Link>
        <Link to={petSectionHref("/geofence", petId)} aria-label={`Ver geocerca de ${name}`}><RadarOutlinedIcon />Ver geocerca</Link>
      </div>
    </div>
  );
}
