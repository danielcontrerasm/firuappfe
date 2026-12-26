import axios from "axios";
import { getDashboardGeofences, setGeofenceEnabled } from "./geofences.ts";

jest.mock("axios", () => ({ get: jest.fn(), put: jest.fn() }));

test("a dashboard read waits for a pending zone update and sends the session header once", async () => {
  let finish!: (value: unknown) => void;
  (axios.put as jest.Mock).mockReturnValue(new Promise(resolve => { finish = resolve; }));
  (axios.get as jest.Mock).mockResolvedValue({ data: [] });
  const writing = setGeofenceEnabled("4", 8, false, "user");
  const { signal } = new AbortController();
  const reading = getDashboardGeofences("user", signal);
  expect(axios.get).not.toHaveBeenCalled();
  finish({ data: { petId: 4, id: 8, enabled: false } });
  await Promise.all([writing, reading]);
  expect(axios.get).toHaveBeenCalledTimes(1);
  expect(axios.get).toHaveBeenCalledWith(expect.stringMatching(/\/api\/geofences\/dashboard$/),
    { headers: { Authorization: "Bearer user" }, signal, timeout: 15000 });
});
