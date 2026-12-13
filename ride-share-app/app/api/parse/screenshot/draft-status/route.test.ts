import { beforeEach, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ user: { id: "owner" } as { id: string } | null, rpc: vi.fn(), result: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: mocks.rpc, auth: { getUser: async () => ({ data: { user: mocks.user } }) } }) }));
import { GET } from "./route";
const id = "95000000-0000-4000-8000-000000000021";
beforeEach(() => {
  vi.resetAllMocks();
  mocks.user = { id: "owner" };
  mocks.rpc.mockReturnValue({ abortSignal: mocks.result });
  mocks.result.mockResolvedValue({ data: { available: true, expired: false }, error: null });
});
it.each([
  { available: true, expired: false },
  { available: false, expired: false },
  { available: false, expired: true },
])("returns database-owned availability: %j", async status => {
  mocks.result.mockResolvedValue({ data: status, error: null });
  const response = await GET(new Request(`http://localhost/api/parse/screenshot/draft-status?requestId=${id}`));
  expect(await response.json()).toEqual(status);
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("screenshot_draft_status", { p_request_id: id });
});
it("authenticates and validates before accessing private metadata", async () => {
  mocks.user = null;
  expect((await GET(new Request(`http://localhost/?requestId=${id}`))).status).toBe(401);
  mocks.user = { id: "owner" };
  expect((await GET(new Request("http://localhost/?requestId=invalid"))).status).toBe(400);
  expect(mocks.rpc).not.toHaveBeenCalled();
});
it("does not mistake a store outage for a consumed attempt", async () => {
  mocks.result.mockResolvedValue({ data: null, error: new Error("offline") });
  const response = await GET(new Request(`http://localhost/?requestId=${id}`));
  expect(response.status).toBe(503);
  expect(await response.json()).not.toHaveProperty("available");
});
