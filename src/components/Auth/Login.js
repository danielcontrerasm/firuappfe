import React, { useState } from "react";
import axios from "axios";
import { useLocation } from "react-router-dom";
import {
  Box,
  Button,
  TextField,
  Typography,
  Paper,
  CircularProgress,
  Stack,
  Chip,
  InputAdornment,
  IconButton,
  Alert,
  useMediaQuery,
} from "@mui/material";
import GpsFixedIcon from "@mui/icons-material/GpsFixed";
import ShieldOutlinedIcon from "@mui/icons-material/ShieldOutlined";
import RadarIcon from "@mui/icons-material/Radar";
import MailOutlineIcon from "@mui/icons-material/MailOutline";
import LockOutlinedIcon from "@mui/icons-material/LockOutlined";
import VisibilityOutlinedIcon from "@mui/icons-material/VisibilityOutlined";
import VisibilityOffOutlinedIcon from "@mui/icons-material/VisibilityOffOutlined";
import FiruBrand from "../Dashboard/ui/FiruBrand.tsx";
import { buildApiUrl } from "../../config/runtime";
import { petRouteHref, petWalkHref } from "../Pets/petTrackingLinks.ts";
import "./Login.css";

const Login = () => {
  const isMobile = useMediaQuery("(max-width:899.95px)");
  const { state } = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try {
      const res = await axios.post(buildApiUrl("/api/auth/login"), {
        email,
        password,
      });
      localStorage.setItem("token", res.data.token);
      sessionStorage.setItem("firuapp-guide-pending", "true");
      let destination = "/owner-dashboard";
      if (typeof state?.routePet === "string" && state.routePet) {
        destination = Number.isSafeInteger(state.walkId) && state.walkId > 0
          ? petWalkHref(state.routePet, state.walkId)
          : petRouteHref(state.routePet, state.routeDate);
      }
      window.location.href = destination;
    } catch (error) {
      setError("No pudimos iniciar sesión. Revisa tus datos e inténtalo de nuevo.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Box
      className="firu-auth-page firu-login-page"
      sx={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        p: { xs: 2, md: 4 },
        background:
          "radial-gradient(circle at top right, rgba(6,182,212,0.16), transparent 34%), linear-gradient(180deg, #f4f8fb 0%, #eefbf8 100%)",
        color: "#102033",
      }}
    >
      <Box
        sx={{
          width: "100%",
          maxWidth: 1040,
          display: "grid",
          gridTemplateColumns: { xs: "1fr", md: "1.05fr 0.95fr" },
          gap: { xs: 2.5, md: 4 },
          alignItems: "center",
        }}
      >
        <Box sx={{ display: { xs: "none", md: "block" } }}>
          <Typography variant="overline" sx={{ color: "#64748b", fontWeight: 900, letterSpacing: 2 }}>
            FiruApp Command Center
          </Typography>
          <Typography
            variant="h2"
            sx={{
              mt: 1,
              maxWidth: 520,
              color: "#0f172a",
              fontWeight: 950,
              letterSpacing: -1.4,
              fontSize: { md: 52, lg: 60 },
            }}
          >
            Track every pet from one calm dashboard.
          </Typography>
          <Typography variant="body1" sx={{ mt: 1.5, maxWidth: 520, color: "#64748b", lineHeight: 1.7 }}>
            Monitor live locations, safe zones, routes, alerts, and owner workflows with one focused interface.
          </Typography>
          <Stack direction="row" spacing={1} flexWrap="wrap" useFlexGap sx={{ mt: 3 }}>
            <Chip icon={<GpsFixedIcon />} label="Live GPS" sx={{ bgcolor: "#ecfeff", color: "#0e7490", fontWeight: 900, border: "1px solid #a5f3fc" }} />
            <Chip icon={<RadarIcon />} label="Geofences" sx={{ bgcolor: "#ecfdf5", color: "#047857", fontWeight: 900, border: "1px solid #a7f3d0" }} />
            <Chip icon={<ShieldOutlinedIcon />} label="Lost pet alerts" sx={{ bgcolor: "#fff7ed", color: "#c2410c", fontWeight: 900, border: "1px solid #fed7aa" }} />
          </Stack>
        </Box>

        <Paper
          className="firu-auth-card"
          elevation={0}
          sx={{
            width: "100%",
            maxWidth: 430,
            justifySelf: "center",
            p: { xs: 3, md: 4 },
            borderRadius: 5,
            textAlign: "left",
            background: "rgba(255,255,255,0.9)",
            border: "1px solid rgba(226,232,240,0.95)",
            boxShadow: "0 24px 70px rgba(15,23,42,0.14)",
            backdropFilter: "blur(18px)",
          }}
        >
          <Box className="firu-login-heading" sx={{ textAlign: "center", mb: 3 }}>
            <FiruBrand stacked />
            <Typography component="h1" variant="h4" sx={{ mt: 1, color: "#0f172a", fontWeight: 950 }}>
              {isMobile ? "Inicia sesión en tu cuenta" : "Bienvenido a FiruApp"}
            </Typography>
            <Typography className="firu-login-subtitle firu-desktop-only" variant="body2" sx={{ mt: 0.75, color: "#64748b" }}>
              Cuida a quienes más amas.
            </Typography>
          </Box>

          <Box
            className="firu-desktop-only"
            sx={{
              mb: 2.5,
              p: 1.5,
              borderRadius: 3,
              backgroundColor: "#f8fafc",
              border: "1px solid #cbd5e1",
            }}
          >
            <Typography variant="body2" sx={{ color: "#334155", textAlign: "center" }}>
              Demo user: <strong>demo</strong> | Password: <strong>demo</strong>
            </Typography>
          </Box>

          {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
          <form onSubmit={handleSubmit}>
            <TextField
              fullWidth
              label={isMobile ? undefined : "Correo electrónico"}
              placeholder={isMobile ? "Correo electrónico" : undefined}
              inputProps={{ "aria-label": "Correo electrónico", inputMode: "email", autoCapitalize: "none" }}
              autoComplete="username"
              required
              InputProps={{ startAdornment: <InputAdornment position="start"><MailOutlineIcon /></InputAdornment> }}
              variant="outlined"
              margin="normal"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              sx={{ "& .MuiOutlinedInput-root": { borderRadius: 3, bgcolor: "#f8fafc" } }}
            />
            <TextField
              fullWidth
              label={isMobile ? undefined : "Contraseña"}
              placeholder={isMobile ? "Contraseña" : undefined}
              inputProps={{ "aria-label": "Contraseña" }}
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              required
              InputProps={{ startAdornment: <InputAdornment position="start"><LockOutlinedIcon /></InputAdornment>, endAdornment: <InputAdornment position="end"><IconButton aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"} onClick={() => setShowPassword(!showPassword)} edge="end">{showPassword ? <VisibilityOffOutlinedIcon /> : <VisibilityOutlinedIcon />}</IconButton></InputAdornment> }}
              variant="outlined"
              margin="normal"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              sx={{ "& .MuiOutlinedInput-root": { borderRadius: 3, bgcolor: "#f8fafc" } }}
            />

            <Button
              className="firu-login-submit"
              type="submit"
              variant="contained"
              fullWidth
              sx={{
                mt: 2.5,
                mb: 1,
                bgcolor: "#0f172a",
                "&:hover": { bgcolor: "#111827" },
                color: "#fff",
                fontWeight: 900,
                borderRadius: 3,
                textTransform: "none",
                height: 48,
                boxShadow: "0 14px 30px rgba(15,23,42,0.22)",
              }}
              disabled={loading}
            >
              {loading ? <CircularProgress size={24} color="inherit" /> : "Iniciar sesión"}
            </Button>
          </form>

          <Typography className="firu-desktop-only" variant="body2" sx={{ mt: 2, color: "#64748b", textAlign: "center" }}>
            ¿Aún no tienes cuenta?{" "}
            <a href="/register" style={{ color: "#0e7490", fontWeight: 900, textDecoration: "none" }}>
              Regístrate
            </a>
          </Typography>
          {isMobile && (
            <div className="firu-login-register">
              <div className="firu-login-divider" aria-hidden="true">o</div>
              <Button variant="contained" fullWidth href="/register">Crear una cuenta</Button>
            </div>
          )}
        </Paper>
      </Box>
      {isMobile && <img className="firu-login-landscape" src="/login-park.jpg" width="1080" height="360" alt="" />}
    </Box>
  );
};

export default Login;
