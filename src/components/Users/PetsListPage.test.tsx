import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import axios from "axios";
import PetsListPage from "./PetsListPage.tsx";

jest.mock("react-router-dom", () => ({
  Link: ({ to, children, ...props }: any) => <a href={to} {...props}>{children}</a>,
}), { virtual: true });
jest.mock("axios", () => ({ get: jest.fn() }));
jest.mock("../../services/usePetImage.ts", () => ({
  petImageEndpoint: () => undefined,
  usePetImage: () => undefined,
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

    fireEvent.click(screen.getByRole("button", { name: "Filtrar mascotas" }));
    fireEvent.change(screen.getByLabelText("Estado"), { target: { value: "offline" } });
    expect(screen.queryByRole("link", { name: "Ver a Luna en el mapa" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Acciones de Milo" }));
    const menu = within(screen.getByRole("menu"));
    expect(menu.getByRole("menuitem", { name: "Ver recorrido" })).toHaveAttribute("href", "/routes/recent?petId=4");
    expect(menu.getByRole("menuitem", { name: "Ver geocerca" })).toHaveAttribute("href", "/geofence?petId=4");
    for (const action of ["Editar", "Compartir", "Acceso temporal", "Eliminar"]) {
      expect(menu.getByRole("menuitem", { name: action })).toBeInTheDocument();
    }
    fireEvent.click(menu.getByRole("menuitem", { name: "Editar" }));
    expect(within(await screen.findByRole("dialog")).getByDisplayValue("Milo")).toBeInTheDocument();
  } finally {
    window.matchMedia = previousMatchMedia;
  }
});
