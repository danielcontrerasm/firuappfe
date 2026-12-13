import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { petMapHref } from "../../Pets/petTrackingLinks.ts";
import MobileNavigation from "./MobileNavigation.tsx";
import MobileSectionHeader from "./MobileSectionHeader.tsx";

// The installed router-dom has no legacy main entry for CRA's Jest resolver.
jest.mock("react-router-dom", () => {
  global.TextEncoder = require("util").TextEncoder;
  return jest.requireActual("react-router");
}, { virtual: true });

function SectionNavigation() {
  const { pathname, search } = useLocation();
  const petId = new URLSearchParams(search).get("petId");
  return (
    <>
      <output aria-label="Página actual">{pathname}{search}</output>
      <MobileSectionHeader backTo={petMapHref(petId)} />
      <MobileNavigation petId={petId} />
    </>
  );
}

test.each([
  { start: "/routes/recent", next: "Zonas", section: "/geofence", id: "4", mapId: "db-4" },
  { start: "/geofence", next: "Historial", section: "/routes/recent", id: "mock-2", mapId: "mock-2" },
])("keeps pet $id when opening $next and returning to the map", ({ start, next, section, id, mapId }) => {
  render(<MemoryRouter initialEntries={[`${start}?petId=${id}`]}><SectionNavigation /></MemoryRouter>);

  fireEvent.click(screen.getByRole("link", { name: next }));
  expect(screen.getByLabelText("Página actual")).toHaveTextContent(`${section}?petId=${id}`);
  expect(screen.getByRole("link", { name: next })).toHaveAttribute("aria-current", "page");
  const mapHref = `/owner-dashboard?pet=${mapId}`;
  expect(screen.getByRole("link", { name: "Mapa" })).toHaveAttribute("href", mapHref);
  fireEvent.click(screen.getByRole("link", { name: "Volver al mapa" }));
  expect(screen.getByLabelText("Página actual")).toHaveTextContent(mapHref);
});

test("keeps the selected pet when global navigation reads it from the URL", () => {
  render(<MemoryRouter initialEntries={["/owner-dashboard?pet=db-8"]}><MobileNavigation /></MemoryRouter>);

  expect(screen.getByRole("link", { name: "Mapa" })).toHaveAttribute("href", "/owner-dashboard?pet=db-8");
  expect(screen.getByRole("link", { name: "Historial" })).toHaveAttribute("href", "/routes/recent?petId=db-8");
  expect(screen.getByRole("link", { name: "Zonas" })).toHaveAttribute("href", "/geofence?petId=db-8");
});
