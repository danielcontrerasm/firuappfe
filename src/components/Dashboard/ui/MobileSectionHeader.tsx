import React from "react";
import { Link } from "react-router-dom";
import ChevronLeftRoundedIcon from "@mui/icons-material/ChevronLeftRounded";
import FiruBrand from "./FiruBrand.tsx";
import "../mobileTracking.css";

export default function MobileSectionHeader({ action, backTo = "/owner-dashboard" }: { action?: React.ReactNode; backTo?: string }) {
  return (
    <header className="firu-section-topbar">
      <Link className="firu-section-back" to={backTo} aria-label="Volver al mapa">
        <ChevronLeftRoundedIcon />
      </Link>
      <FiruBrand horizontal />
      <div className="firu-section-action">{action}</div>
    </header>
  );
}
