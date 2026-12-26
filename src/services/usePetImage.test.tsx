import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { usePetImage } from "./usePetImage.ts";

function Preview({ imageUrl }: { imageUrl?: string | null }) {
  return <span>{usePetImage(8, imageUrl) || "empty"}</span>;
}

test("skips absent images and shares a single authenticated request for a protected photo", async () => {
  const originalFetch = globalThis.fetch;
  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;
  URL.revokeObjectURL = jest.fn();
  localStorage.setItem("token", "test-owner");
  URL.createObjectURL = jest.fn(() => "blob:pet8");
  globalThis.fetch = jest.fn().mockResolvedValue({
    ok: true, headers: { get: () => "image/jpeg" }, blob: async () => ({ size: 140 }),
  });
  try {
    const { rerender } = render(<Preview imageUrl={null} />);
    expect(globalThis.fetch).not.toHaveBeenCalled();
    const protectedPhoto = "/api/pets/8/image";
    rerender(<><Preview imageUrl={protectedPhoto} /><Preview /></>);
    expect(screen.queryByText(protectedPhoto)).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByText("blob:pet8")).toHaveLength(2));
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);
    expect(globalThis.fetch).toHaveBeenCalledWith(expect.stringMatching(/\/api\/pets\/8\/image$/),
      expect.objectContaining({ headers: { Authorization: "Bearer test-owner" } }));
    rerender(<Preview imageUrl={null} />);
    expect(screen.getByText("empty")).toBeInTheDocument();
    localStorage.setItem("token", "different-owner");
    (globalThis.fetch as jest.Mock).mockResolvedValueOnce({ ok: false });
    rerender(<Preview imageUrl={protectedPhoto} />);
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledTimes(2));
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:pet8");
    expect(screen.getByText("empty")).toBeInTheDocument();
  } finally {
    globalThis.fetch = originalFetch;
    URL.createObjectURL = originalCreate;
    URL.revokeObjectURL = originalRevoke;
    localStorage.removeItem("token");
  }
});
