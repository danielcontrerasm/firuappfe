import React from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import axios from "axios";
import DogWalksPage from "./DogWalksPage.tsx";

const mockNavigate = jest.fn();
jest.mock("react-router-dom", () => ({
  useNavigate: () => mockNavigate,
  Link: ({ to, children }: any) => <a href={to}>{children}</a>,
}), { virtual: true });
jest.mock("axios", () => Object.assign(jest.fn(), { get: jest.fn(), post: jest.fn() }));
jest.mock("react-leaflet", () => ({ MapContainer: () => null, TileLayer: () => null }));

test("a basic account can select its temporarily accessible pet and start the walk", async () => {
  const token = `header.${window.btoa(JSON.stringify({ id: 42 }))}.signature`;
  localStorage.setItem("token", token);
  (axios as unknown as jest.Mock).mockImplementation(async ({ url }) => {
    if (url.endsWith("/api/pets")) return { data: [{ id: 1, name: "Luna" }, { id: 8, name: "Rocky", ownerId: 7 }] };
    return { data: [] };
  });
  (axios.get as jest.Mock).mockImplementation(async url => ({
    data: url.endsWith("/api/me") ? { id: 42, role: "USER", plan: "BASIC" }
      : { walkId: null, startedAt: null, canFinish: false },
  }));
  (axios.post as jest.Mock).mockResolvedValue({ data: { walkId: 100, startedAt: new Date().toISOString(), canFinish: true } });

  try {
    render(<DogWalksPage />);
    const picker = await screen.findByRole("combobox", { name: "Mascota del paseo" });
    fireEvent.mouseDown(picker);
    fireEvent.click(await screen.findByRole("option", { name: "Rocky" }));
    fireEvent.click(await screen.findByRole("button", { name: "Comenzar paseo" }));

    expect(await screen.findByRole("button", { name: "Finalizar paseo" })).toBeInTheDocument();
    expect(mockNavigate).toHaveBeenCalledWith("/owner-dashboard?pet=db-8&walk=100");
    expect(axios.post).toHaveBeenCalledWith(expect.stringMatching(/\/api\/pets\/8\/walks\/start$/), null,
      expect.objectContaining({ headers: { Authorization: `Bearer ${token}` } }));
    expect(screen.queryByText("Paseadores disponibles")).not.toBeInTheDocument();
  } finally {
    localStorage.removeItem("token");
  }
});

describe("paseos de un paseador", () => {
  const walk = { id: 12, walkerProfileId: 4, walkRequestId: 8, petName: "Rocky", status: "IN_PROGRESS" };
  const change = jest.fn();
  let state: typeof walk & { stops?: { id: number; note: string }[] } = walk;

  beforeEach(() => {
    localStorage.setItem("token", "walker-token");
    state = walk;
    change.mockReset();
    (axios.get as jest.Mock).mockResolvedValue({ data: { id: 3, role: "WALKER", walkerProfileId: 4 } });
    (axios as unknown as jest.Mock).mockImplementation(async ({ method, url, data, headers }) => {
      const path = new URL(url).pathname;
      if (method === "POST") return { data: await change(path, data, headers) };
      if (path === "/api/dog-walks") return { data: [state] };
      if (path === "/api/dog-walks/12") return { data: state };
      return { data: [] };
    });
  });

  afterEach(() => {
    localStorage.removeItem("token");
    jest.useRealTimers();
  });

  async function openMap() {
    render(<DogWalksPage />);
    fireEvent.click(await screen.findByText("Ver mapa"));
    return screen.findByRole("dialog", { name: "Mapa del paseo #12" });
  }

  test("refleja la pausa confirmada y una reanudación remota durante la pausa", async () => {
    jest.useFakeTimers();
    const map = within(await openMap());
    change.mockResolvedValueOnce({ ...walk, status: "PAUSED" });
    fireEvent.click(map.getByText("Hacer una pausa"));
    expect(await map.findByText("Reanudar")).toBeEnabled();
    expect(change).toHaveBeenCalledWith("/api/dog-walks/12/pause", undefined, { Authorization: "Bearer walker-token" });
    expect(map.getByText("Enviar mi posición")).toBeDisabled();

    await act(async () => { jest.advanceTimersByTime(15000); });
    expect(map.getByText("Hacer una pausa")).toBeEnabled();
    expect(map.getByText("Enviar mi posición")).toBeEnabled();
  });

  test("al reabrir el mapa lee las paradas del servidor y permite reanudar", async () => {
    state = { ...walk, status: "PAUSED", stops: [{ id: 101, note: "Descanso" }] };
    change.mockResolvedValueOnce(walk);
    const map = within(await openMap());
    expect(map.getByText("Descanso")).toBeInTheDocument();
    fireEvent.click(map.getByText("Reanudar"));
    expect(await map.findByText("Hacer una pausa")).toBeEnabled();
    expect(change).toHaveBeenCalledWith("/api/dog-walks/12/resume", undefined, { Authorization: "Bearer walker-token" });
    expect(map.getByText("Descanso")).toBeInTheDocument();
  });

  test("un endpoint ausente no crea una pausa local", async () => {
    const map = within(await openMap());
    change.mockRejectedValueOnce({ response: { status: 404, data: { message: "Paseo no encontrado" } } });
    fireEvent.click(map.getByText("Hacer una pausa"));
    expect(await map.findByText("Paseo no encontrado")).toBeInTheDocument();
    expect(map.getByText("Hacer una pausa")).toBeEnabled();
    expect(map.getByText("Enviar mi posición")).toBeEnabled();
  });

  test("conserva la nota y reintenta sin duplicar una parada sin GPS", async () => {
    const map = within(await openMap());
    change.mockRejectedValueOnce(new Error("Sin conexión")).mockResolvedValueOnce({ id: 101, note: "Agua" });
    fireEvent.click(map.getByText("Registrar parada"));
    const dialog = within(await screen.findByRole("dialog", { name: "Registrar parada" }));
    fireEvent.change(dialog.getByLabelText("Nota de la parada"), { target: { value: "Agua" } });
    fireEvent.click(dialog.getByText("Guardar parada"));
    expect(await dialog.findByText("Sin conexión")).toBeInTheDocument();
    fireEvent.click(dialog.getByText("Guardar parada"));
    expect(await map.findByText("Agua")).toBeInTheDocument();
    expect(change.mock.calls[0][0]).toBe("/api/dog-walks/12/stops");
    expect(change.mock.calls[0][1]).toEqual({ clientRequestId: expect.any(String), note: "Agua" });
    expect(change.mock.calls[1]).toEqual(change.mock.calls[0]);
  });
});

test("guests can browse walkers without any profile request", async () => {
  localStorage.removeItem("token");
  (axios as unknown as jest.Mock).mockResolvedValue({ data: [{ id: 5, name: "Paseador público" }] });
  render(<DogWalksPage />);
  expect(await screen.findByText("Paseador público")).toBeInTheDocument();
  expect(axios.get).not.toHaveBeenCalled();
  expect(axios).toHaveBeenCalledTimes(1);
});
