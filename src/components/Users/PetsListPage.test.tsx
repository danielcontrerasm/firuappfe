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

test("compact mobile rows show the correct collar reading and open actions for the tapped pet", async () => {
  const previousMatchMedia = window.matchMedia;
  window.matchMedia = jest.fn().mockImplementation((query: string) => ({
    media: query,
    matches: query === "(max-width:899.95px)",
    addEventListener: jest.fn(),
    removeEventListener: jest.fn(),
  }));
  (axios.get as jest.Mock).mockImplementation((url: string) => Promise.resolve({
    data: url.endsWith("/locations")
      ? [{ petId: 4, batteryPercent: 0 }]
      : [{ id: 1, name: "Luna", status: "ACTIVE" }, { id: 4, name: "Milo", race: "Beagle", status: "LOST" }],
  }));

  try {
    render(<PetsListPage />);
    const luna = await screen.findByRole("button", { name: "Acciones de Luna" });
    const milo = screen.getByRole("button", { name: "Acciones de Milo" });
    expect(within(luna).getByText("Registrada")).toBeInTheDocument();
    expect(within(luna).getByText("—")).toBeInTheDocument();
    expect(within(milo).getByText("Se busca")).toBeInTheDocument();
    expect(within(milo).getByText("0%")).toBeInTheDocument();
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ver recorrido de Milo" })).toHaveAttribute("href", "/routes/recent?petId=4");
    expect(screen.getByRole("link", { name: "Ver geocerca de Luna" })).toHaveAttribute("href", "/geofence?petId=1");

    fireEvent.click(milo);
    const menu = within(screen.getByRole("menu"));
    for (const action of ["Editar", "Compartir", "Acceso temporal", "Eliminar"]) {
      expect(menu.getByRole("menuitem", { name: action })).toBeInTheDocument();
    }
    fireEvent.click(menu.getByRole("menuitem", { name: "Editar" }));
    expect(within(await screen.findByRole("dialog")).getByDisplayValue("Milo")).toBeInTheDocument();
  } finally {
    window.matchMedia = previousMatchMedia;
  }
});
