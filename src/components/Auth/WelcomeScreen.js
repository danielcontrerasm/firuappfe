import React, { useEffect, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import { useMediaQuery } from "@mui/material";
import FiruBrand from "../Dashboard/ui/FiruBrand.tsx";
import "./WelcomeScreen.css";

const welcomePhoto = "/welcome-retriever.jpg";

export default function WelcomeScreen() {
  const isMobile = useMediaQuery("(max-width:899.95px)", { noSsr: true });
  const navigate = useNavigate();
  const [photoReady, setPhotoReady] = useState(false);

  useEffect(() => {
    if (!isMobile) return;
    const delay = photoReady ? 2800 : 6500;
    const timer = window.setTimeout(() => navigate("/login", { replace: true }), delay);
    return () => window.clearTimeout(timer);
  }, [isMobile, photoReady, navigate]);

  if (!isMobile) return <Navigate to="/login" replace />;

  return (
    <main style={{ "--welcome-background": `url(${welcomePhoto})` }}>
      <Link className="firu-welcome-screen" to="/login" replace aria-label="FiruApp. Continuar al inicio de sesión">
        <img
          className="firu-welcome-photo"
          src={welcomePhoto}
          alt=""
          fetchPriority="high"
          onLoad={() => setPhotoReady(true)}
          onError={() => navigate("/login", { replace: true })}
        />
        <div className="firu-welcome-heading">
          <FiruBrand stacked />
          <p>Siempre cerca de lo<br />que más amas</p>
        </div>
      </Link>
    </main>
  );
}
