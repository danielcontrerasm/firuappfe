import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import PetWalkRouteScreen from "./PetWalkRouteScreen.tsx";
import { changePetWalk, getPetWalkRoute } from "../../services/petWalks.ts";

const mockNavigate = jest.fn();
jest.mock("react-router-dom", () => ({
  useNavigate: () => mockNavigate,
  Link: ({ to, children, ...props }: any) => <a href={to} {...props}>{children}</a>,
}), { virtual: true });
jest.mock("../../services/petWalks.ts", () => ({ changePetWalk: jest.fn(), getPetWalkRoute: jest.fn() }));
jest.mock("../Pets/MobileRouteMap.tsx", () => ({ points, emptyCenter }: any) =>
  <output aria-label="Muestras en el mapa" data-center={emptyCenter.join(",")}>{points.map((p: any) => p.timestamp).join(",")}</output>);
jest.mock("../../services/usePetImage.ts", () => ({ usePetImage: () => undefined }));

const read = getPetWalkRoute as jest.Mock;
const finish = changePetWalk as jest.Mock;
const pet = { id: "db-4", apiId: "4", name: "Rocky", status: "active" as const };
const start = "2026-12-13T12:00:00Z";
const first = { timestamp: "2026-12-13T12:02:00Z", latitude: 6.24, longitude: -75.59 };
const last = { timestamp: "2026-12-13T12:03:00Z", latitude: 6.243, longitude: -75.59 };
const active = { walkId: 31, petId: 4, startedAt: start, completedAt: null, status: "IN_PROGRESS", canFinish: true, canViewRoute: true, points: [] };
const completed = { ...active, status: "COMPLETED", completedAt: "2026-12-13T12:05:30Z", canFinish: false, points: [first, last] };

beforeEach(() => {
  jest.useFakeTimers("modern");
  jest.setSystemTime(new Date("2026-12-13T12:03:01Z"));
  localStorage.setItem("token", "walk-user");
  read.mockReset();
  finish.mockReset();
  mockNavigate.mockReset();
});
afterEach(() => { jest.useRealTimers(); localStorage.clear(); });

async function refresh() {
  await act(async () => { jest.advanceTimersByTime(5000); });
}

test("refreshes the active collar route without dropping the session before its first fix", async () => {
  read.mockResolvedValueOnce(active).mockResolvedValueOnce({ ...active, points: [first] }).mockResolvedValue({ ...active, points: [first, last] });
  render(<PetWalkRouteScreen pet={pet} walkId={31} lastKnownCenter={[6.25, -75.6]} />);
  expect(await screen.findByText("Esperando la primera posición GPS del collar.")).toBeVisible();
  expect(screen.getByLabelText("Muestras en el mapa")).toBeEmptyDOMElement();
  expect(screen.getByLabelText("Muestras en el mapa")).toHaveAttribute("data-center", "6.25,-75.6");
  expect(screen.getByRole("button", { name: "Finalizar paseo" })).toBeEnabled();
  await refresh();
  expect(screen.getByLabelText("Muestras en el mapa")).toHaveTextContent(first.timestamp);
  await refresh();
  expect(screen.getByLabelText("Muestras en el mapa")).toHaveTextContent(`${first.timestamp},${last.timestamp}`);
  expect(read).toHaveBeenLastCalledWith("4", 31, "walk-user", expect.any(AbortSignal));
});

test("lets a temporary caregiver finish without location permission and opens the correct pet's history only after confirmation", async () => {
  read.mockResolvedValue({ ...active, canViewRoute: false });
  let confirm!: () => void;
  finish.mockReturnValue(new Promise<void>(resolve => { confirm = resolve; }));
  render(<PetWalkRouteScreen pet={pet} walkId={31} />);
  await screen.findByText(/permiso no incluye ver las ubicaciones/);
  expect(screen.queryByLabelText("Muestras en el mapa")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Finalizar paseo" }));
  expect(screen.getByRole("button", { name: "Finalizando…" })).toBeDisabled();
  expect(mockNavigate).not.toHaveBeenCalled();
  await act(async () => confirm());
  expect(finish).toHaveBeenCalledTimes(1);
  expect(finish).toHaveBeenCalledWith("4", "walk-user", 31);
  expect(mockNavigate).toHaveBeenCalledWith("/routes/recent?petId=4&tab=walks", { replace: true, state: { completedPetWalk: 31 } });
});

test("clears private GPS points when access expires and stops polling", async () => {
  read.mockResolvedValueOnce({ ...active, points: [first] }).mockRejectedValue({ response: { status: 403 } });
  render(<PetWalkRouteScreen pet={pet} walkId={31} />);
  expect(await screen.findByLabelText("Muestras en el mapa")).toHaveTextContent(first.timestamp);
  await refresh();
  expect(screen.getByText(/Tu acceso no permite/)).toBeVisible();
  expect(screen.queryByLabelText("Muestras en el mapa")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Finalizar paseo" })).not.toBeInTheDocument();
  await refresh();
  expect(read).toHaveBeenCalledTimes(2);
});

test("uses recorded start and end times in history and does not poll completed walks", async () => {
  read.mockResolvedValue(completed);
  render(<PetWalkRouteScreen pet={pet} walkId={31} />);
  expect(await screen.findByRole("heading", { name: "Paseo guardado" })).toBeVisible();
  expect(screen.getByText("05:30")).toBeVisible();
  expect(screen.getByRole("link", { name: "Volver al historial" })).toHaveAttribute("href", "/routes/recent?petId=4&tab=walks");
  expect(screen.queryByRole("button", { name: "Finalizar paseo" })).not.toBeInTheDocument();
  await refresh();
  expect(read).toHaveBeenCalledTimes(1);
});

test("ignores a late response from a previous pet or walk after switching sessions", async () => {
  let resolvePrevious!: (value: unknown) => void;
  read.mockReturnValueOnce(new Promise(resolve => { resolvePrevious = resolve; })).mockResolvedValue(completed);
  const { rerender } = render(<PetWalkRouteScreen pet={pet} walkId={30} />);
  await waitFor(() => expect(read).toHaveBeenCalledTimes(1));
  const signal = read.mock.calls[0][3];
  rerender(<PetWalkRouteScreen pet={pet} walkId={31} />);
  await screen.findByRole("heading", { name: "Paseo guardado" });
  await act(async () => resolvePrevious({ ...active, walkId: 30 }));
  expect(screen.getByRole("heading", { name: "Paseo guardado" })).toBeVisible();
  expect(signal.aborted).toBe(true);
});

test("does not announce a saved walk after a failed finish unless the server confirms completion", async () => {
  read.mockResolvedValueOnce(active).mockResolvedValue(completed);
  finish.mockRejectedValue(new Error("timeout"));
  render(<PetWalkRouteScreen pet={pet} walkId={31} />);
  fireEvent.click(await screen.findByRole("button", { name: "Finalizar paseo" }));
  await waitFor(() => expect(mockNavigate).toHaveBeenCalledWith("/routes/recent?petId=4&tab=walks", { replace: true, state: { completedPetWalk: 31 } }));
  expect(finish).toHaveBeenCalledTimes(1);
  expect(read).toHaveBeenCalledTimes(2);
});
