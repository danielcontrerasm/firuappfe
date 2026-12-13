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
import { petMapHref, petSectionHref } from "../../Pets/petTrackingLinks.ts";

export default function MobileNavigation({ trackingPet, petId }: { trackingPet?: Pet; petId?: string | null }) {
  const { pathname, search } = useLocation();
  const params = new URLSearchParams(search);
  const selectedId = petId || trackingPet?.apiId || trackingPet?.id || params.get("petId") || params.get("pet");
  const showHistory = Boolean(selectedId && selectedId !== "all") || pathname === "/routes/recent";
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
        if (selectedId && to === "/owner-dashboard") href = petMapHref(selectedId);
        if (to === "/routes/recent" || to === "/geofence") href = petSectionHref(to, selectedId);
        return (
          <Link key={to} to={href} className={active ? "is-active" : ""} aria-current={active ? "page" : false}>
            <Icon /><span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
