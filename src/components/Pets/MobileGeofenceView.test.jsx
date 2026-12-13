import React, { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import MobileGeofenceView, { GeofenceSwitch } from "./MobileGeofenceView";

jest.mock("../Dashboard/ui/MobileNavigation.tsx", () => () => null);
jest.mock("../Dashboard/ui/MobileSectionHeader.tsx", () => () => null);

const casa = { id: 5, petId: "2", petName: "Luna", name: "Casa", type: "circle", radiusMeters: 200 };
const pet = { id: "2", name: "Luna" };

test("a keyboard or pointer toggle keeps the zone and its preview independent", () => {
  const onDelete = jest.fn();
  function ZoneList() {
    const [enabled, setEnabled] = useState(true);
    return <MobileGeofenceView petId={pet.id} pets={[pet]} selectedPet={pet} zones={[{ ...casa, enabled }]}
      onDelete={onDelete} onToggle={(_zone, next) => setEnabled(next)} renderMap={() => <div>Área de Casa</div>} />;
  }
  render(<ZoneList />);
  const toggle = screen.getByRole("switch", { name: "Zona segura Casa de Luna" });
  const row = screen.getByRole("button", { name: "Ver Casa en el mapa" });
  row.focus();
  userEvent.tab();
  expect(toggle).toHaveFocus();
  userEvent.keyboard("[Space]");
  expect(toggle).not.toBeChecked();
  expect(row).toHaveTextContent("Inactiva");
  expect(row).toHaveAttribute("aria-expanded", "false");
  userEvent.click(row);
  expect(screen.getByText("Área de Casa")).toBeVisible();
  userEvent.click(toggle);
  expect(toggle).toBeChecked();
  expect(row).toHaveAttribute("aria-expanded", "true");
  expect(onDelete).not.toHaveBeenCalled();
});

test("exposes pending and rejected saves next to the affected switch", () => {
  const onToggle = jest.fn();
  const { rerender } = render(<GeofenceSwitch zone={{ ...casa, togglePending: true }} onToggle={onToggle} />);
  const toggle = screen.getByRole("switch");
  expect(toggle).toBeDisabled();
  expect(toggle).toHaveAccessibleDescription("Guardando cambio…");
  userEvent.click(toggle);
  expect(onToggle).not.toHaveBeenCalled();
  rerender(<GeofenceSwitch zone={{ ...casa, toggleError: "No se pudo guardar." }} onToggle={onToggle} />);
  expect(toggle).toBeEnabled();
  expect(toggle).toBeChecked();
  expect(screen.getByRole("alert")).toHaveTextContent("No se pudo guardar.");
});
