import React, { Suspense, useSyncExternalStore } from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import { lazyPage } from "./components/lazyPage.tsx";
import Login from "./components/Auth/Login";
import WelcomeScreen from "./components/Auth/WelcomeScreen";
import DashboardLayout from "./components/Dashboard/DashboardLayout";
import FiruappDashboard from "./components/Dashboard/FiruappDashboard.tsx";
import PetsListPage from "./components/Users/PetsListPage.tsx";
import { getStoredAuthToken, isCurrentUserAdmin, watchSession } from "./services/auth.ts";
import { PlanProvider, usePlan } from "./context/PlanContext.tsx";
import MobileNavigation from "./components/Dashboard/ui/MobileNavigation.tsx";

// Keep the dashboard and directory in the entry bundle so their initial
// reads run alongside PlanProvider without waiting for another download.
const Register = lazyPage(() => import("./components/Auth/Register"));
const CustomGeofence = lazyPage(() => import("./components/Pets/CustomGeofence"));
const MultiPetRouteView = lazyPage(() => import("./components/Pets/MultiPetRouteView"));
const LostPetsWallPage = lazyPage(() => import("./components/Dashboard/LostPetsWallPage.tsx"));
const UsersListPage = lazyPage(() => import("./components/Users/UsersListPage.tsx"));
const SensorsListPage = lazyPage(() => import("./components/Users/SensorsListPage.tsx"));
const VolunteerGroupsPage = lazyPage(() => import("./components/Users/VolunteerGroupsPage.tsx"));
const ProfilePage = lazyPage(() => import("./components/Dashboard/ProfilePage.tsx"));
const AlertsPage = lazyPage(() => import("./components/Dashboard/AlertsPage.tsx"));
const DogWalksPage = lazyPage(() => import("./components/Walks/DogWalksPage.tsx"));
const WalkerDashboard = lazyPage(() => import("./components/Dashboard/WalkerDashboard.tsx"));

const AdminOnlyRoute = ({ children }) => {
  const { isAdmin, loading } = usePlan();
  if (loading) {
    return <div aria-busy="true" />;
  }
  if (!isAdmin && !isCurrentUserAdmin()) {
    return <Navigate to="/owner-dashboard" replace />;
  }

  return children;
};


function RecentRouteRedirect() {
  const { search } = useLocation();
  return <Navigate to={{ pathname: "/routes/recent", search }} replace />;
}

function AppNavigation() {
  const { pathname } = useLocation();
  if (["/", "/login", "/register"].includes(pathname)) return null;
  return <MobileNavigation />;
}

function Session({ children }) {
  // Logout in this tab navigates without a storage event. Other tabs notify us directly.
  useLocation();
  const token = useSyncExternalStore(watchSession, getStoredAuthToken, () => null);
  return <PlanProvider key={token}>{children}</PlanProvider>;
}

function App() {
  return (
    <Session>
      <Suspense fallback={<div role="status" aria-busy="true">Cargando…</div>}>
        <Routes>
          {/* Default routes */}
          <Route path="/" element={<WelcomeScreen />} />

          {/* Public routes */}
          <Route path="/login" element={<Login />} />
          <Route path="/register" element={<Register />} />

          <Route path="/owner-dashboard" element={<FiruappDashboard />} />
          <Route path="/walker-dashboard" element={<WalkerDashboard />} />

          {/* Protected routes with sidebar layout */}
          <Route element={<DashboardLayout />}>
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/more" element={<Navigate to="/profile" replace />} />
            <Route path="/alerts" element={<AlertsPage />} />
            <Route path="/walks" element={<DogWalksPage />} />
            <Route path="/geofence" element={<CustomGeofence />} />
            <Route path="/route" element={<RecentRouteRedirect />} />
            <Route path="/routes/recent" element={<MultiPetRouteView />} />
            <Route path="/users" element={<AdminOnlyRoute><UsersListPage /></AdminOnlyRoute>} />
            <Route path="/pets" element={<PetsListPage />} />
            <Route path="/sensors" element={<AdminOnlyRoute><SensorsListPage /></AdminOnlyRoute>} />
            <Route path="/volunteers" element={<VolunteerGroupsPage />} />
            <Route path="/lost-pets" element={<LostPetsWallPage />} />
          </Route>

          {/* Catch-all */}
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </Suspense>
      <AppNavigation />
    </Session>
  );
}

export default App;
