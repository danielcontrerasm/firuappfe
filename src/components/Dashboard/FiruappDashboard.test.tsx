import React, { useEffect } from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import axios from "axios";
import FiruappDashboard from "./FiruappDashboard.tsx";
import FiruappMapView from "./ui/FiruappMapView.tsx";
import { createDemoPetLocations, setDemoGeofenceEnabled } from "./ui/dashboardDemoData.ts";

jest.mock("axios", () => ({ get: jest.fn() }));
jest.mock("sockjs-client", () => jest.fn());
jest.mock("@stomp/stompjs", () => ({
  Client: class {
    activate() {}
    deactivate() {}
  },
}));
jest.mock("./ui/FiruappSidebar.tsx", () => () => null);
jest.mock("./ui/FiruappPetList.tsx", () => () => null);
jest.mock("./ui/FiruappMapView.tsx", () => ({ __esModule: true, default: jest.fn() }));
jest.mock("./MobileRouteScreen.tsx", () => ({ selectedPet }: { selectedPet: { name: string } }) =>
  <h1>Recorrido de {selectedPet.name}</h1>);
jest.mock("../Walks/PetWalkAction.tsx", () => ({ petId, petName }: { petId: string; petName: string }) =>
  <button data-pet-id={petId}>Comenzar paseo con {petName}</button>);
jest.mock("../../services/usePetImage.ts", () => ({ usePetImage: () => undefined }));
jest.mock("react-router-dom", () => {
  const React = require("react");
  return {
    useNavigate: () => jest.fn(),
    useSearchParams: () => React.useState(() => new URLSearchParams(globalThis.location.search)),
    useLocation: () => ({ pathname: "/owner-dashboard" }),
    Link: React.forwardRef(({ to, children, ...props }: any, ref: any) => <a href={to} ref={ref} {...props}>{children}</a>),
  };
}, { virtual: true });

const locations = [
  {
    id: 80133,
    petId: 1,
    latitude: 10.973074,
    longitude: -74.791997,
    petName: "Peluche",
    city: "Perímetro Urbano Barranquilla",
    address: "Carrera 30",
    timestamp: "2026-10-06T15:03:00.400963",
  },
  {
    id: 80134,
    petId: 4,
    latitude: 10.624448333333333,
    longitude: -74.923545,
    petName: "Rocky",
    city: "Sabanalarga",
    address: "Carrera 9",
    timestamp: "2026-11-01T16:26:34",
  },
];

// Isolate the dashboard's filtering from Leaflet and network requests.
const MapPreview = ({ pets, onLocationsChange, onSelectPet, petDataMode, showGeofences, mapStyle }: any) => {
  useEffect(() => {
    onLocationsChange(petDataMode === "mixed" ? [...locations, ...createDemoPetLocations()] : locations);
  }, [onLocationsChange, petDataMode]);

  return (
    <div data-testid="map-pets" data-geofences={showGeofences} data-map-style={mapStyle}>
      {pets.map((pet: any) => (
        <button key={pet.id} onClick={() => onSelectPet(pet.id)}>
          Select {pet.name}
        </button>
      ))}
    </div>
  );
};

beforeEach(() => {
  jest.useFakeTimers("modern");
  jest.setSystemTime(new Date(2026, 10, 1, 16, 28));
  (axios.get as jest.Mock).mockResolvedValue({
    data: [
      { id: 1, name: "Peluche", status: "active" },
      { id: 4, name: "Rocky", status: "active" },
    ],
  });
  (FiruappMapView as jest.Mock).mockImplementation(MapPreview);
});

afterEach(() => {
  jest.useRealTimers();
});

const expectBothPetsOnMap = () => {
  const map = within(screen.getByTestId("map-pets"));
  expect(map.getByRole("button", { name: "Select Peluche" })).toBeInTheDocument();
  expect(map.getByRole("button", { name: "Select Rocky" })).toBeInTheDocument();
};

test("keeps pets in both cities on the map after GPS data arrives and a pet is selected", async () => {
  render(<FiruappDashboard />);
  await screen.findByText("Perímetro Urbano Barranquilla · Carrera 30");
  expect(screen.getByRole("button", { name: "Comenzar paseo con Peluche" })).toHaveAttribute("data-pet-id", "1");

  expect(screen.getByRole("combobox")).toHaveTextContent("All cities");
  expectBothPetsOnMap();

  fireEvent.click(screen.getByRole("button", { name: "Select Rocky" }));
  await screen.findByText("Sabanalarga · Carrera 9");

  expect(screen.getByRole("combobox")).toHaveTextContent("All cities");
  expectBothPetsOnMap();
});

test("shows an old report as offline and counts only recent GPS reports", async () => {
  render(<FiruappDashboard />);
  await screen.findByText("Perímetro Urbano Barranquilla · Carrera 30");

  expect(screen.getAllByText("OFFLINE")).toHaveLength(2);
  expect(screen.queryByText("LIVE")).not.toBeInTheDocument();
  expect(within(screen.getByRole("group", { name: "GPS online" })).getByText("1")).toBeInTheDocument();
  expectBothPetsOnMap();

  fireEvent.click(screen.getByRole("button", { name: "Select Rocky" }));
  expect(screen.getByText("ONLINE")).toBeInTheDocument();

  act(() => {
    jest.advanceTimersByTime(4 * 60 * 1000);
  });

  expect(screen.getAllByText("OFFLINE")).toHaveLength(2);
  expect(within(screen.getByRole("group", { name: "GPS online" })).getByText("0")).toBeInTheDocument();
  expectBothPetsOnMap();
});

test("keeps lost status separate from GPS connectivity", async () => {
  (axios.get as jest.Mock).mockResolvedValue({
    data: [
      { id: 1, name: "Peluche", status: "active" },
      { id: 4, name: "Rocky", status: "lost" },
    ],
  });
  render(<FiruappDashboard />);
  await screen.findByText("Sabanalarga · Carrera 9");

  expect(screen.getByText("LOST")).toBeInTheDocument();
  expect(screen.getByText("ONLINE")).toBeInTheDocument();
  expect(within(screen.getByRole("group", { name: "GPS online" })).getByText("1")).toBeInTheDocument();

  act(() => {
    jest.advanceTimersByTime(4 * 60 * 1000);
  });

  expect(screen.getByText("LOST")).toBeInTheDocument();
  expect(screen.getAllByText("OFFLINE")).toHaveLength(2);
});

test("filters by an explicitly chosen GPS city and restores both pets with All cities", async () => {
  render(<FiruappDashboard />);
  await screen.findByText("Perímetro Urbano Barranquilla · Carrera 30");

  fireEvent.mouseDown(screen.getByRole("combobox"));
  fireEvent.click(screen.getByRole("option", { name: "Sabanalarga" }));

  const map = within(screen.getByTestId("map-pets"));
  expect(map.queryByRole("button", { name: "Select Peluche" })).not.toBeInTheDocument();
  expect(map.getByRole("button", { name: "Select Rocky" })).toBeInTheDocument();

  fireEvent.mouseDown(screen.getByRole("combobox"));
  fireEvent.click(screen.getByRole("option", { name: "All cities" }));

  expect(screen.getByRole("combobox")).toHaveTextContent("All cities");
  expectBothPetsOnMap();
});

test("adds labeled demo pets alongside real pets and removes their details when demo data is turned off", async () => {
  render(<FiruappDashboard />);
  await screen.findByText("Perímetro Urbano Barranquilla · Carrera 30");
  const controls = within(screen.getByRole("group", { name: "Dashboard controls" }));
  const demoButton = controls.getByRole("button", { name: "Demo Data" });
  expect(demoButton).toHaveAttribute("aria-pressed", "false");

  fireEvent.click(demoButton);
  expect(demoButton).toHaveAttribute("aria-pressed", "true");
  expectBothPetsOnMap();
  expect(screen.getByRole("button", { name: "Select Bella (Demo)" })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Select Rocky (Demo)" }));
  expect(screen.getByText("Medellín · Demo location")).toBeInTheDocument();
  expect(screen.getByText("18%")).toBeInTheDocument();
  expect(within(screen.getByRole("group", { name: "Pets" })).getByText("4")).toBeInTheDocument();

  fireEvent.click(demoButton);
  expectBothPetsOnMap();
  expect(screen.queryByRole("button", { name: "Select Rocky (Demo)" })).not.toBeInTheDocument();
  expect(screen.queryByText("Medellín · Demo location")).not.toBeInTheDocument();
  expect(within(screen.getByRole("group", { name: "Pets" })).getByText("2")).toBeInTheDocument();
});

test("top controls toggle geofences and select map styles", async () => {
  render(<FiruappDashboard />);
  await screen.findByText("Perímetro Urbano Barranquilla · Carrera 30");
  const controls = within(screen.getByRole("group", { name: "Dashboard controls" }));
  const geofences = controls.getByRole("button", { name: "Geofences" });
  expect(geofences).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(geofences);
  expect(geofences).toHaveAttribute("aria-pressed", "false");
  expect(screen.getByTestId("map-pets")).toHaveAttribute("data-geofences", "false");
  fireEvent.click(geofences);
  expect(screen.getByTestId("map-pets")).toHaveAttribute("data-geofences", "true");

  fireEvent.click(controls.getByRole("button", { name: "Maps" }));
  expect(screen.getByRole("menuitemradio", { name: "Clear map" })).toHaveAttribute("aria-checked", "true");
  fireEvent.click(screen.getByRole("menuitemradio", { name: "Detailed map" }));
  expect(screen.getByTestId("map-pets")).toHaveAttribute("data-map-style", "natural");

  fireEvent.click(controls.getByRole("button", { name: "Maps" }));
  fireEvent.click(screen.getByRole("menuitemradio", { name: "Clear map" }));
  expect(screen.getByTestId("map-pets")).toHaveAttribute("data-map-style", "clean");
  expectBothPetsOnMap();
});

const mockMobileViewport = () => {
  const previousMatchMedia = window.matchMedia;
  window.matchMedia = jest.fn().mockImplementation((query: string) => ({
    matches: query === "(max-width:899.95px)",
    media: query,
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  }));
  return () => { window.matchMedia = previousMatchMedia; };
};

test("keeps demo and map options available from the mobile list filters", async () => {
  const restoreMatchMedia = mockMobileViewport();
  try {
    render(<FiruappDashboard />);
    fireEvent.click(await screen.findByRole("button", { name: "Todas" }));
    fireEvent.click(screen.getByRole("button", { name: "Filtrar" }));
    const controls = within(screen.getByRole("group", { name: "Dashboard controls" }));
    fireEvent.click(controls.getByRole("button", { name: "Demo Data" }));
    await screen.findByRole("heading", { name: "Mis mascotas (4)" });
    const list = within(screen.getByRole("region", { name: "Mis mascotas" }));
    expect(list.getByRole("button", { name: /Bella \(Demo\)/ })).toBeInTheDocument();
    expect(list.getByRole("link", { name: "Ver recorrido de Bella (Demo)" })).toHaveAttribute("href", "/owner-dashboard?pet=mock-2&view=route");
    expect(list.getByRole("link", { name: "Ver geocerca de Bella (Demo)" })).toHaveAttribute("href", "/geofence?petId=mock-2");
    fireEvent.click(controls.getByRole("button", { name: "Geofences" }));
    fireEvent.click(controls.getByRole("button", { name: "Maps" }));
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Detailed map" }));
    fireEvent.click(list.getByRole("button", { name: /Bella \(Demo\)/ }));
    expect(screen.getByTestId("map-pets")).toHaveAttribute("data-geofences", "false");
    expect(screen.getByTestId("map-pets")).toHaveAttribute("data-map-style", "natural");
    expect(screen.getByText("En zona segura")).toBeInTheDocument();
    const tools = within(screen.getByRole("navigation", { name: "Seguimiento de Bella (Demo)" }));
    expect(tools.getByRole("link", { name: "Historial" })).toHaveAttribute("href", "/routes/recent?petId=mock-2");
    expect(tools.getByRole("link", { name: "Zona segura" })).toHaveAttribute("href", "/geofence?petId=mock-2");
  } finally {
    restoreMatchMedia();
  }
});

test("switches between last-known and live locations, trails, and all pets on mobile", async () => {
  const restoreMatchMedia = mockMobileViewport();
  try {
    render(<FiruappDashboard />);
    const picker = within(await screen.findByRole("navigation", { name: "Seleccionar mascota" }));
    await screen.findByRole("heading", { name: "Peluche" });
    const lastFix = await screen.findByRole("link", { name: "Ir al último punto" });
    expect(lastFix).toHaveAttribute("href", expect.stringContaining("10.973074%2C-74.791997"));
    expect(screen.getByText("Sin conexión")).toBeInTheDocument();

    fireEvent.click(picker.getByRole("button", { name: "Rocky" }));
    expect(screen.getByRole("link", { name: "Cómo llegar" })).toHaveAttribute("href", expect.stringContaining("10.624448"));
    expect(screen.getByRole("heading", { name: "Rocky" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Historial" })).toHaveAttribute("href", "/routes/recent?petId=4");
    expect(screen.getByRole("link", { name: "Zona segura" })).toHaveAttribute("href", "/geofence?petId=4");
    expect(screen.getByRole("link", { name: "Recorrido" })).toHaveAttribute("href", "/owner-dashboard?pet=db-4&view=route");
    fireEvent.click(picker.getByRole("button", { name: "Todas" }));
    expect((FiruappMapView as jest.Mock).mock.calls.at(-1)[0]).toMatchObject({ petDetail: false, showTrail: false });
    const list = within(screen.getByRole("region", { name: "Mis mascotas" }));
    expect(list.getByRole("link", { name: "Ver recorrido de Rocky" })).toHaveAttribute("href", "/owner-dashboard?pet=db-4&view=route");
    expect(list.getByRole("link", { name: "Ver geocerca de Rocky" })).toHaveAttribute("href", "/geofence?petId=4");
  } finally {
    restoreMatchMedia();
  }
});

test("opens the selected pet's route from a shared mobile link", async () => {
  const restoreViewport = mockMobileViewport();
  const previousUrl = window.location.href;
  try {
    window.history.replaceState(null, "", "/owner-dashboard?pet=db-4&view=route&date=2026-11-01");
    render(<FiruappDashboard />);
    expect(await screen.findByRole("heading", { name: "Recorrido de Rocky" })).toBeInTheDocument();
  } finally {
    window.history.replaceState(null, "", previousUrl);
    restoreViewport();
  }
});

test("shows the mobile demo pet online when its safe zone is disabled", async () => {
  const restoreMatchMedia = mockMobileViewport();
  const previousUrl = window.location.href;
  try {
    setDemoGeofenceEnabled("mock-2", false);
    window.history.replaceState(null, "", "/owner-dashboard?pet=mock-2");
    render(<FiruappDashboard />);
    await screen.findByText("Select Peluche");
    const sheet = within(await screen.findByRole("region", { name: "Ubicación de Bella (Demo)" }));
    expect(await sheet.findByText("En línea")).toBeInTheDocument();
    expect(sheet.queryByText("En zona segura")).not.toBeInTheDocument();
    expect(sheet.queryByRole("button", { name: /Comenzar paseo/ })).not.toBeInTheDocument();
  } finally {
    setDemoGeofenceEnabled("mock-2", true);
    window.history.replaceState(null, "", previousUrl);
    restoreMatchMedia();
  }
});

test("offers the mobile walk action for a shared pet without a GPS fix and removes it after access expires", async () => {
  const restoreViewport = mockMobileViewport();
  const previousUrl = window.location.href;
  const guest = { id: 2, email: "cuidador@example.test", role: "USER" };
  const sharedPet = { id: 8, name: "Nube", ownerId: 7, ownerEmail: "dueno@example.test" };
  let shared = true;
  localStorage.setItem("token", `test.${window.btoa(JSON.stringify(guest))}.test`);
  (axios.get as jest.Mock).mockImplementation(async (url: string) => {
    if (url.endsWith("/api/me")) return { data: guest };
    if (url.endsWith("/api/pets")) return { data: shared ? [sharedPet] : [] };
    return { data: [] };
  });
  try {
    window.history.replaceState(null, "", "/owner-dashboard?pet=db-8");
    render(<FiruappDashboard />);
    const action = await screen.findByRole("button", { name: "Comenzar paseo con Nube" });
    expect(action).toHaveAttribute("data-pet-id", "8");
    expect(screen.getByText("Ubicación no disponible")).toBeInTheDocument();
    const listed = (FiruappMapView as jest.Mock).mock.calls.at(-1)[0].pets;
    expect(listed.find((pet: any) => pet.apiId === "8").canManage).toBe(false);

    shared = false;
    await act(async () => { jest.advanceTimersByTime(30000); });
    expect(screen.queryByRole("button", { name: "Comenzar paseo con Nube" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Nube" })).not.toBeInTheDocument();
  } finally {
    localStorage.removeItem("token");
    window.history.replaceState(null, "", previousUrl);
    restoreViewport();
  }
});

test.each([
  { mapId: "db-4", name: "Rocky", routeId: "4" },
  { mapId: "mock-3", name: "Rocky (Demo)", routeId: "mock-3" },
])("restores $name on the mobile map when returning from a pet section", async ({ mapId, name, routeId }) => {
  const restoreMatchMedia = mockMobileViewport();
  const previousUrl = window.location.href;
  try {
    window.history.replaceState(null, "", `/owner-dashboard?pet=${mapId}`);
    render(<FiruappDashboard />);
    await screen.findByText("Select Peluche");
    await screen.findByRole("heading", { name });
    const tools = within(screen.getByRole("navigation", { name: `Seguimiento de ${name}` }));
    expect(tools.getByRole("link", { name: "Historial" })).toHaveAttribute("href", `/routes/recent?petId=${routeId}`);
    expect(tools.getByRole("link", { name: "Zona segura" })).toHaveAttribute("href", `/geofence?petId=${routeId}`);
  } finally {
    window.history.replaceState(null, "", previousUrl);
    restoreMatchMedia();
  }
});

test("compact guest access expires even if the previous location is still in the map", async () => {
  const guest = { id: 2, email: "guest@example.test", role: "USER" };
  const shared = { id: 1, name: "Peluche", canManage: false, imageUrl: null };
  let allowed = true;
  localStorage.setItem("token", `test.${btoa(JSON.stringify(guest))}.test`);
  (axios.get as jest.Mock).mockImplementation(async (url: string) =>
    ({ data: url.endsWith("/api/me") ? guest : allowed ? [shared] : [] }));
  try {
    render(<FiruappDashboard />);
    await screen.findByText("Perímetro Urbano Barranquilla · Carrera 30");
    expect((FiruappMapView as jest.Mock).mock.calls.at(-1)[0].pets).toEqual([
      expect.objectContaining({ apiId: "1", canManage: false, imageUrl: null }),
    ]);
    allowed = false;
    await act(async () => { jest.advanceTimersByTime(30000); });
    expect(screen.queryByText("Select Peluche")).toBeNull();
    expect(screen.queryByText("Perímetro Urbano Barranquilla · Carrera 30")).toBeNull();
  } finally {
    localStorage.removeItem("token");
  }
});

test("late admin profile preserves explicit restrictions without fetching the directory twice", async () => {
  localStorage.setItem("token", "admin");
  let finish!: () => void;
  const profile = new Promise(resolve => { finish = () => resolve({ data: { id: 42, role: "ADMIN" } }); });
  const rows = [{ id: 1, name: "Peluche", canManage: false }, { id: 4, name: "Rocky", ownerId: 7 }];
  const get = axios.get as jest.Mock;
  get.mockImplementation(async url => url.endsWith("/api/me") ? profile : { data: rows });
  try {
    render(<FiruappDashboard />);
    await act(async () => { finish(); });
    expectBothPetsOnMap();
    const listed = (FiruappMapView as jest.Mock).mock.calls.at(-1)[0].pets;
    expect(listed.map((pet: any) => pet.canManage)).toEqual([false, true]);
    expect(get.mock.calls.filter(([url]) => url.endsWith("/api/pets"))).toHaveLength(1);
  } finally {
    localStorage.removeItem("token");
  }
});
