import React from "react";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import axios from "axios";
import PetsListPage from "./PetsListPage.tsx";
import { usePetImage } from "../../services/usePetImage.ts";

jest.mock("react-router-dom", () => {
  const React = require("react");
  return {
    Link: React.forwardRef(({ to, children, ...props }: any, ref: any) => <a ref={ref} href={to} {...props}>{children}</a>),
    useSearchParams: () => React.useState(() => new URLSearchParams(globalThis.location.search)),
  };
}, { virtual: true });
jest.mock("axios", () => ({ get: jest.fn(), put: jest.fn() }));
jest.mock("../../services/usePetImage.ts", () => ({
  petImageEndpoint: () => undefined,
  usePetImage: jest.fn(),
}));

test("mobile cards show the latest collar report, link to tracking and keep the pet actions", async () => {
  const previousMatchMedia = window.matchMedia;
  window.matchMedia = jest.fn().mockImplementation((query: string) => ({
    media: query,
    matches: query === "(max-width:899.95px)",
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  }));
  (axios.get as jest.Mock).mockImplementation((url: string) => Promise.resolve({
    data: url.endsWith("/locations")
      ? { locations: [
        { petId: 1, status: "inside_safe_zone", timestamp: new Date(Date.now() - 12000).toISOString() },
        { petId: 4, batteryPercent: 0, timestamp: new Date(Date.now() - 1380000).toISOString() },
        { petId: 4, batteryPercent: 89, timestamp: new Date(Date.now() - 1820000).toISOString() },
      ] }
      : [{ id: 1, name: "Luna", status: "ACTIVE" }, { id: 4, name: "Milo", race: "Beagle", status: "LOST" }],
  }));

  try {
    render(<PetsListPage />);
    const luna = await screen.findByRole("link", { name: "Ver a Luna en el mapa" });
    expect(axios.get).toHaveBeenCalledWith(expect.stringMatching(/\/api\/pets\/locations$/),
      expect.objectContaining({ params: { view: "compact" } }));
    expect(axios.get).toHaveBeenCalledWith(expect.stringMatching(/\/api\/pets$/),
      expect.objectContaining({ params: { view: "compact", context: "directory" } }));
    const milo = screen.getByRole("link", { name: "Ver a Milo en el mapa" });
    expect(luna).toHaveAttribute("href", "/owner-dashboard?pet=db-1");
    expect(within(luna).getByText("En zona segura")).toBeInTheDocument();
    expect(within(luna).getByText("—")).toBeInTheDocument();
    expect(within(milo).getByText("Se busca")).toBeInTheDocument();
    expect(within(milo).getByText("Hace 23 min")).toBeInTheDocument();
    expect(within(milo).getByText("0%")).toBeInTheDocument();
    expect(screen.getByText("1 en línea")).toBeInTheDocument();
    expect(screen.getByText("1 sin conexión")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver todas en el mapa" })).toHaveAttribute("href", "/owner-dashboard?pet=all");
    expect(screen.getByRole("link", { name: "Pasear con Milo" })).toHaveAttribute("href", "/owner-dashboard?pet=db-4");
    fireEvent.click(screen.getByRole("button", { name: "Acceso temporal de Milo" }));
    const access = await screen.findByRole("dialog");
    expect(within(access).getByText("Acceso temporal · Milo")).toBeInTheDocument();
    fireEvent.click(within(access).getByRole("button", { name: "Cerrar" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole("button", { name: "Filtrar mascotas" }));
    fireEvent.change(screen.getByLabelText("Estado"), { target: { value: "offline" } });
    expect(screen.queryByRole("link", { name: "Ver a Luna en el mapa" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Acciones de Milo" }));
    const menu = within(screen.getByRole("menu"));
    expect(menu.getByRole("menuitem", { name: "Ver recorrido" })).toHaveAttribute("href", "/owner-dashboard?pet=db-4&view=route");
    expect(menu.getByRole("menuitem", { name: "Ver geocerca" })).toHaveAttribute("href", "/geofence?petId=4");
    for (const action of ["Editar", "Compartir", "Eliminar"]) {
      expect(menu.getByRole("menuitem", { name: action })).toBeInTheDocument();
    }
    fireEvent.click(menu.getByRole("menuitem", { name: "Editar" }));
    expect(within(await screen.findByRole("dialog")).getByDisplayValue("Milo")).toBeInTheDocument();
  } finally {
    window.matchMedia = previousMatchMedia;
  }
});

test("a link from the map opens access for its pet once the directory has loaded", async () => {
  window.history.replaceState({}, "", "/pets?temporaryAccess=9");
  (axios.get as jest.Mock).mockResolvedValue({ data: [{ id: 2, name: "Luna" }, { id: 9, name: "Rocky" }] });
  try {
    render(<PetsListPage />);
    expect(within(await screen.findByRole("dialog")).getByText("Acceso temporal · Rocky")).toBeInTheDocument();
  } finally {
    window.history.replaceState({}, "", "/");
  }
});

test("a guest cannot open the invitation dialog from another owner's pet link", async () => {
  const claims = btoa(JSON.stringify({ sub: "guest@example.test" }));
  localStorage.setItem("token", `e30.${claims}.test`);
  window.history.replaceState({}, "", "/pets?temporaryAccess=9");
  (axios.get as jest.Mock).mockResolvedValue({ data: [{ id: 9, name: "Rocky", ownerEmail: "owner@example.test" }] });
  try {
    render(<PetsListPage />);
    expect(await screen.findByText(/Esta mascota no está disponible para gestionar accesos temporales/)).toBeVisible();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  } finally {
    localStorage.removeItem("token");
    window.history.replaceState({}, "", "/");
  }
});

const directoryPet = { id: 7, name: "Luna", age: 3, weight: 12, canManage: true, imageUrl: null };
const detail = { ...directoryPet, imei: "00123", terminalId: "00456" };

async function editRow(name: string) {
  const row = await screen.findByRole("row", { name: new RegExp(name) });
  await act(async () => { fireEvent.click(within(row).getByTestId("EditIcon")); });
}

test("directory honors canManage and fetches tracker data only for the selected edit", async () => {
  localStorage.setItem("token", "directory-test");
  (axios.get as jest.Mock).mockResolvedValueOnce({ data: [directoryPet, { id: 8, name: "Milo", canManage: false }] })
    .mockResolvedValueOnce({ data: detail });
  (axios.put as jest.Mock).mockResolvedValueOnce({ data: detail });
  try {
    render(<PetsListPage />);
    expect(await screen.findByText("Luna")).toBeVisible();
    expect(screen.queryByText("Milo")).toBeNull();
    expect(usePetImage).toHaveBeenCalledWith("7", null);
    expect(axios.get).toHaveBeenCalledTimes(1);
    await editRow("Luna");
    const dialog = within(await screen.findByRole("dialog"));
    expect(axios.get).toHaveBeenLastCalledWith(expect.stringMatching(/\/api\/pets\/7$/),
      expect.objectContaining({ headers: { Authorization: "Bearer directory-test" } }));
    expect(dialog.getByLabelText("IMEI")).toHaveValue("00123");
    expect(dialog.getByLabelText("Terminal ID")).toHaveValue("00456");
    fireEvent.click(dialog.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(axios.put).toHaveBeenCalledWith(expect.stringMatching(/\/api\/pets\/7$/),
      expect.objectContaining({ id: 7, imei: "00123", terminalId: "00456", age: 3, weight: 12 }),
      expect.objectContaining({ headers: { Authorization: "Bearer directory-test" } })));
  } finally {
    localStorage.removeItem("token");
  }
});

test.each([
  ["failed", () => Promise.reject(new Error("Unavailable"))],
  ["incomplete", () => Promise.resolve({ data: directoryPet })],
  ["mismatched", () => Promise.resolve({ data: { ...detail, id: 8 } })],
] as const)("a %s detail request cannot open an editor with missing tracker data", async (_, response) => {
  (axios.get as jest.Mock).mockResolvedValueOnce({ data: [directoryPet] }).mockImplementationOnce(response);
  render(<PetsListPage />);
  await editRow("Luna");
  expect(await screen.findByText(/No se pudo cargar la mascota para editarla/)).toBeVisible();
  expect(screen.queryByRole("dialog")).toBeNull();
});

test("a late detail response cannot replace a newer edit", async () => {
  let finishFirst!: (value: unknown) => void;
  const first = new Promise(resolve => { finishFirst = resolve; });
  const second = { ...directoryPet, id: 8, name: "Milo" };
  (axios.get as jest.Mock).mockResolvedValueOnce({ data: [directoryPet, second] })
    .mockReturnValueOnce(first).mockResolvedValueOnce({ data: { ...second, imei: null, terminalId: null } });
  render(<PetsListPage />);
  await editRow("Luna");
  await editRow("Milo");
  const dialog = within(await screen.findByRole("dialog"));
  await act(async () => finishFirst({ data: detail }));
  expect(dialog.getByLabelText("Name")).toHaveValue("Milo");
  expect(dialog.getByLabelText("IMEI")).toHaveValue("");
});
