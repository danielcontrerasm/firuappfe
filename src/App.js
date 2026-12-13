import React from "react";
import { Routes, Route, Navigate, useLocation } from "react-router-dom";
import Login from "./components/Auth/Login";
import WelcomeScreen from "./components/Auth/WelcomeScreen";
import Register from "./components/Auth/Register";
import CustomGeofence from "./components/Pets/CustomGeofence";
import DashboardLayout from "./components/Dashboard/DashboardLayout";
import MultiPetRouteView from "./components/Pets/MultiPetRouteView";
import FiruappDashboard from "./components/Dashboard/FiruappDashboard.tsx";/* Second version glass colors list on map  */
import LostPetsWallPage from "./components/Dashboard/LostPetsWallPage.tsx";
import UsersListPage from "./components/Users/UsersListPage.tsx";
import SensorsListPage from "./components/Users/SensorsListPage.tsx";
import PetsListPage from "./components/Users/PetsListPage.tsx";
import VolunteerGroupsPage from "./components/Users/VolunteerGroupsPage.tsx";
import ProfilePage from "./components/Dashboard/ProfilePage.tsx";
import AlertsPage from "./components/Dashboard/AlertsPage.tsx";
import DogWalksPage from "./components/Walks/DogWalksPage.tsx";
import WalkerDashboard from "./components/Dashboard/WalkerDashboard.tsx";
import { isCurrentUserAdmin } from "./services/auth.ts";
import { PlanProvider, usePlan } from "./context/PlanContext.tsx";
import MobileNavigation from "./components/Dashboard/ui/MobileNavigation.tsx";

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

function App() {
  console.log("App loaded ✅");
  return (
    <PlanProvider>
      <>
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
        <AppNavigation />
      </>
    </PlanProvider>
  );
}

export default App;
