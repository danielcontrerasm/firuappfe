import axios from "axios";
import { inviteTemporaryAccess } from "./temporaryAccess.ts";

jest.mock("axios", () => ({ post: jest.fn() }));

test("sends the expiry, recurring weekdays and individual permissions used to validate a temporary walker", async () => {
  (axios.post as jest.Mock).mockResolvedValue({ data: { id: 4 } });
  const endsAt = "2026-12-16T20:00:00Z";
  await inviteTemporaryAccess(7, {
    name: "Carmen", email: "carmen@example.test", role: "WALKER", startsAt: "2026-12-14T08:00:00Z", endsAt,
    permissions: ["ALERTS"], recurrence: { daysOfWeek: [1, 7], startTime: "08:00", endTime: "18:00" },
    createAccountIfMissing: true, sendCredentials: true,
  });
  expect(axios.post).toHaveBeenCalledWith(expect.stringMatching(/\/api\/pets\/7\/temporary-access$/),
    expect.objectContaining({
      expiresAt: endsAt, recurring: true, recurringDays: ["MONDAY", "SUNDAY"],
      recurringStartTime: "08:00", recurringEndTime: "18:00",
      canViewLocation: false, canViewAlerts: true, canViewHistory: false,
    }), undefined);
});
