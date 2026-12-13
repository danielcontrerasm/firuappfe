import React from "react";
import { Link, useLocation } from "react-router-dom";
import PlaceIcon from "@mui/icons-material/Place";
import PlaceOutlinedIcon from "@mui/icons-material/PlaceOutlined";
import PetsOutlinedIcon from "@mui/icons-material/PetsOutlined";
import CalendarTodayOutlinedIcon from "@mui/icons-material/CalendarTodayOutlined";
import FavoriteBorderIcon from "@mui/icons-material/FavoriteBorder";
import NotificationsNoneIcon from "@mui/icons-material/NotificationsNone";
import MoreHorizIcon from "@mui/icons-material/MoreHoriz";
import type { Pet } from "./FiruappStyles.ts";

export default function MobileNavigation({ trackingPet }: { trackingPet?: Pet }) {
  const { pathname } = useLocation();
  const showHistory = Boolean(trackingPet) || pathname === "/routes/recent";
  const tabs = [
    { to: "/owner-dashboard", label: "Mapa", Icon: trackingPet ? PlaceIcon : PlaceOutlinedIcon },
    showHistory
      ? { to: "/routes/recent", label: "Historial", Icon: CalendarTodayOutlinedIcon }
      : { to: "/pets", label: "Mascotas", Icon: PetsOutlinedIcon },
    { to: "/geofence", label: "Zonas", Icon: FavoriteBorderIcon },
    { to: "/alerts", label: "Alertas", Icon: NotificationsNoneIcon },
    { to: "/profile", label: "Más", Icon: MoreHorizIcon },
  ];
  return (
    <nav className="firu-mobile-nav" aria-label="Navegación principal">
      {tabs.map(({ to, label, Icon }) => {
        const active = pathname === to || (label === "Más" && !tabs.some(tab => tab.to === pathname));
        let href = to;
        if (trackingPet && to === "/routes/recent") {
          href = trackingPet.apiId ? `${to}?petId=${encodeURIComponent(trackingPet.apiId)}`
            : `/owner-dashboard?pet=${encodeURIComponent(trackingPet.id)}&view=route`;
        }
        return (
          <Link key={to} to={href} className={active ? "is-active" : ""} aria-current={active ? "page" : false}
            aria-label={trackingPet && label === "Mapa" ? "Mapa, volver a la lista de mascotas" : undefined}>
            <Icon /><span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
