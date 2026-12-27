import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import axios from "axios";
import WalkerDashboard from "./WalkerDashboard.tsx";

jest.mock("react-router-dom", () => ({ useNavigate: () => jest.fn() }), { virtual: true });
jest.mock("axios", () => Object.assign(jest.fn(), { get: jest.fn() }));

beforeEach(() => {
  (axios.get as jest.Mock).mockResolvedValue({ data: { id: 3, role: "WALKER" } });
});
jest.mock("react-leaflet", () => ({
  MapContainer: () => null, TileLayer: () => null, CircleMarker: () => null, Popup: () => null, Polyline: () => null,
}));

afterEach(() => {
  localStorage.removeItem("token");
  jest.useRealTimers();
});

test("no anuncia una reanudación ni un cierre si el backend los rechaza", async () => {
  localStorage.setItem("token", "walker-token");
  const walk = { id: 6, walkerProfileId: 4, walkRequestId: 9, status: "PAUSED" };
  (axios as unknown as jest.Mock).mockImplementation(async ({ method, url }) => {
    const path = new URL(url).pathname;
    if (method === "POST") throw Object.assign(new Error(), { response: { status: 403, data: { message: "Sin acceso " + path } } });
    return { data: path === "/api/dog-walks" ? [walk] : [] };
  });

  render(<WalkerDashboard />);
  fireEvent.click(await screen.findByText("Reanudar ruta"));
  expect(await screen.findByText("Sin acceso /api/dog-walks/6/resume")).toBeInTheDocument();
  expect(screen.getByText("Reanudar ruta")).toBeEnabled();
  fireEvent.click(screen.getByText("Cerrar ruta"));
  expect(await screen.findByText("Sin acceso /api/dog-walks/6/complete")).toBeInTheDocument();
  expect(screen.getByText("Reanudar ruta")).toBeEnabled();
});

test("una pausa y una reanudación en otro dispositivo se reflejan en el panel", async () => {
  jest.useFakeTimers();
  localStorage.setItem("token", "walker-token");
  const walk = { id: 6, walkerProfileId: 4, walkRequestId: 9, status: "IN_PROGRESS" };
  (axios as unknown as jest.Mock).mockImplementation(async ({ method, url }) => {
    const path = new URL(url).pathname;
    if (method === "POST" && path.endsWith("/pause")) return { data: { ...walk, status: "PAUSED" } };
    if (path === "/api/dog-walks/6") return { data: walk };
    if (path === "/api/dog-walks") return { data: [
      { id: 5, walkerProfileId: null, walkRequestId: null, status: "IN_PROGRESS" }, walk,
    ] };
    return { data: [] };
  });

  render(<WalkerDashboard />);
  await act(async () => { await Promise.resolve(); });
  fireEvent.click(screen.getByText("Pausar ruta"));
  expect(await screen.findByText("Reanudar ruta")).toBeEnabled();
  await act(async () => { jest.advanceTimersByTime(15000); });
  expect(screen.getByText("Pausar ruta")).toBeEnabled();
});
