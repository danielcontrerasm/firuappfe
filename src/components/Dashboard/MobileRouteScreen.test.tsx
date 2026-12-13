import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import axios from "axios";
import MobileRouteScreen from "./MobileRouteScreen.tsx";
import { loadRouteDay } from "./mobileRouteDay.ts";

const mockNavigate = jest.fn();
jest.mock("axios", () => ({ get: jest.fn() }));
jest.mock("react-leaflet", () => ({}));
jest.mock("../Pets/MobileRouteMap.tsx", () => ({ currentIndex }: { currentIndex: number }) => <output data-testid="route-pin">{currentIndex}</output>);
jest.mock("../../services/usePetImage.ts", () => ({ usePetImage: () => undefined }));
jest.mock("react-router-dom", () => ({
  useSearchParams: () => [new URLSearchParams("date=2026-12-01")],
  useNavigate: () => mockNavigate,
  Link: ({ to, children, ...props }: any) => <a href={to} {...props}>{children}</a>,
}), { virtual: true });

const day = "2026-12-01";
const pets = [{ id: "db-4", apiId: "4", name: "Rocky", status: "active" as const }];
const samples = ["08:00", "08:12", "08:28"].map((time, index) => ({
  id: index, petId: 4, latitude: 6.2 + index * .002, longitude: -75.58, timestamp: `${day}T${time}:00`,
}));
beforeEach(() => {
  jest.useFakeTimers("modern");
  jest.setSystemTime(new Date(2026, 11, 2, 12));
  (axios.get as jest.Mock).mockReset();
});
afterEach(() => jest.useRealTimers());

test("plays, scrubs, and switches dates for the same pet", async () => {
  (axios.get as jest.Mock).mockResolvedValue({ data: [samples[2], samples[0], samples[1]] });
  render(<MobileRouteScreen pets={pets} selectedPet={pets[0]} />);
  expect(await screen.findByText("28 min")).toBeVisible();
  expect(screen.getByRole("link", { name: "Historial" })).toHaveAttribute("href", "/routes/recent?petId=4");
  expect(screen.getByTestId("route-pin")).toHaveTextContent("2");
  fireEvent.change(screen.getByLabelText("Velocidad de reproducción"), { target: { value: "2" } });
  fireEvent.click(screen.getByRole("button", { name: "Reproducir" }));
  expect(screen.getByTestId("route-pin")).toHaveTextContent("0");
  act(() => { jest.advanceTimersByTime(500); });
  expect(screen.getByTestId("route-pin")).toHaveTextContent("1");
  fireEvent.change(screen.getByRole("slider"), { target: { value: "0" } });
  expect(screen.getByRole("button", { name: "Reproducir" })).toBeEnabled();
  expect(screen.getByTestId("route-pin")).toHaveTextContent("0");
  fireEvent.change(screen.getByLabelText("Fecha del recorrido"), { target: { value: "2026-11-30" } });
  expect(mockNavigate).toHaveBeenCalledWith("/owner-dashboard?pet=db-4&view=route&date=2026-11-30", { replace: true });
});

test("does not play or claim a journey on a day with only one fix", async () => {
  (axios.get as jest.Mock).mockResolvedValue({ data: [samples[1]] });
  render(<MobileRouteScreen pets={pets} selectedPet={pets[0]} />);
  expect(await screen.findByText(/Solo hay una posición/)).toBeVisible();
  expect(screen.getByRole("button", { name: "Reproducir" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Ajustar mapa al recorrido" })).toBeEnabled();
});

test("continues after a capped response and deduplicates the inclusive boundary", async () => {
  const page = Array.from({ length: 720 }, (_, i) => ({
    ...samples[0], id: i, timestamp: `${day}T00:${String(Math.floor(i / 60)).padStart(2, "0")}:${String(i % 60).padStart(2, "0")}`,
  }));
  (axios.get as jest.Mock).mockResolvedValueOnce({ data: page }).mockResolvedValueOnce({ data: [
    page[719], { ...samples[1], id: 1000 }, { ...samples[2], petId: 99 },
  ] });
  const points = await loadRouteDay("4", day, new AbortController().signal);
  expect(axios.get).toHaveBeenCalledTimes(2);
  expect(new URL((axios.get as jest.Mock).mock.calls[1][0], "https://example.test").searchParams.get("from")).toBe(page[719].timestamp);
  expect(points).toHaveLength(721);
  expect(points[720].timestamp).toBe(samples[1].timestamp);
});

test("keeps distinct fixes in older grouped routes with one parent ID", async () => {
  (axios.get as jest.Mock).mockResolvedValue({ data: [{ id: 7, petId: 4, coordinates: samples.map(({ id, ...point }) => point) }] });
  const points = await loadRouteDay("4", day, new AbortController().signal);
  expect(points.map(point => point.timestamp)).toEqual(samples.map(point => point.timestamp));
});
