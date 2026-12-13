import { afterEach, beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const db = vi.hoisted(() => ({ userId: "driver" as string | null, grant: true, rpc: vi.fn(), userRpc: vi.fn(), error: false, profileError: false }));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: db.userId ? { id: db.userId, email: "test@students.finki.ukim.mk" } : null } }) },
    from: (table: string) =>
      table === "profiles"
        ? {
            select: () => ({
              eq: () => ({ maybeSingle: async () => ({ data: { full_name: "Test", photo_url: "photo", university: "UKIM" }, error: db.profileError ? { message: "private DB error" } : null }) }),
            }),
          }
        : {
            select: async () => ({
              data: [
                { id: 1, name_en: "Skopje", name_mk: "Скопје", lat: 41.99646, lng: 21.43141 },
                { id: 3, name_en: "Bitola", name_mk: "Битола", lat: 41.03226, lng: 21.33553 },
              ],
              error: db.error ? { message: "offline" } : null,
            }),
          },
    rpc: db.userRpc,
  }),
}));
// The routing permit is server-only (AJDE-56): db.rpc is the service-role client's RPC.
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => ({
      select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) }),
      upsert: async () => ({ error: null }),
    }),
    rpc: db.rpc,
  }),
}));
import { POST } from "./route";
const request = (body: unknown = { originCity: "Skopje", destinationCity: "Bitola" }) => new Request("http://localhost/api/rides/distance", { method: "POST", body: JSON.stringify(body) });
beforeEach(() => {
  db.userId = "driver";
  db.grant = true;
  db.error = false;
  db.profileError = false;
  db.userRpc.mockReset();
  db.rpc.mockReset().mockImplementation(async () => ({ data: { status: db.grant ? "granted" : "busy" }, error: null }));
  vi.unstubAllGlobals();
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  vi.useRealTimers();
});
it("accepts two city-name strings, resolves catalog coordinates and returns road kilometres", async () => {
  const transport = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ code: "Ok", routes: [{ distance: 174255.6, duration: 9000 }] }));
  vi.stubGlobal("fetch", transport);
  const response = await POST(request());
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ distanceKm: 174.3, durationMinutes: 150 });
  expect(transport.mock.calls[0][0]).toContain("21.43141,41.99646;21.33553,41.03226");
});

it.each([
  { originCity: "Atlantis", destinationCity: "Bitola" },
  { originCity: "Skopje", destinationCity: "Skopje" },
  { originCity: "", destinationCity: "Bitola" },
  { originCity: 1, destinationCity: 3 },
])("rejects invalid city inputs before calling the provider", async body => {
  const transport = vi.fn();
  vi.stubGlobal("fetch", transport);
  expect((await POST(request(body))).status).toBe(400);
  expect(transport).not.toHaveBeenCalled();
  expect(db.rpc).not.toHaveBeenCalled();
});

it("requires authentication and an application-wide routing permit", async () => {
  const transport = vi.fn();
  vi.stubGlobal("fetch", transport);
  db.userId = null;
  expect((await POST(request())).status).toBe(401);
  expect(db.rpc).not.toHaveBeenCalled();
  db.userId = "driver";
  db.grant = false;
  expect((await POST(request())).status).toBe(429);
  expect(transport).not.toHaveBeenCalled();
});

it.each([
  { code: "NoRoute", routes: [] },
  { code: "Ok", routes: [{ distance: -20 }] },
  { code: "Ok", routes: [{ distance: "174255" }] },
])("treats unusable provider output as a failure", async body => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json(body)),
  );
  expect((await POST(request())).status).toBe(502);
});

it("handles timeouts without returning a guessed distance", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      throw new DOMException("Timeout", "TimeoutError");
    }),
  );
  const result = await POST(request());
  expect(result.status).toBe(502);
  expect(await result.json()).not.toHaveProperty("distanceKm");
});

it.each([undefined, "false", "invalid", "true"])("keeps existing road estimates available with pipeline flag %s", async flag => {
  vi.stubEnv("AI_IMPORT_PIPELINE_ENABLED", flag);
  const transport = vi.fn<typeof fetch>().mockResolvedValue(Response.json({ code: "Ok", routes: [{ distance: 174255.6, duration: 9000 }] }));
  vi.stubGlobal("fetch", transport);
  const response = await POST(request({ originCity: "  SKOPJE ", destinationCity: "Битола" }));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ distanceKm: 174.3, durationMinutes: 150 });
  expect(db.rpc).toHaveBeenCalledWith("try_ride_routing_request", { p_user_id: "driver" });
  expect(db.userRpc).not.toHaveBeenCalled();
  expect(transport.mock.calls[0][1]).toMatchObject({
    headers: { "User-Agent": "StudentRideShare/1.0 (non-commercial ride offer demo)" },
    cache: "no-store",
  });
});

it("preserves the routing permit denial retry body and header", async () => {
  db.grant = false;
  const transport = vi.fn();
  vi.stubGlobal("fetch", transport);
  const response = await POST(request());
  expect(response.status).toBe(429);
  expect(response.headers.get("Retry-After")).toBe("2");
  expect(await response.json()).toEqual({ error: "Waiting for the routing service.", retryAfterMs: 1300 });
  expect(transport).not.toHaveBeenCalled();
});

it("preserves the unavailable response when the student profile cannot be verified", async () => {
  db.profileError = true;
  const body = request();
  const readBody = vi.spyOn(body, "json");
  const response = await POST(body);
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: "Profile access could not be verified." });
  expect(readBody).not.toHaveBeenCalled();
  expect(db.rpc).not.toHaveBeenCalled();
});

it("does not request routing when canonical cities are unavailable", async () => {
  db.error = true;
  const transport = vi.fn();
  vi.stubGlobal("fetch", transport);
  const response = await POST(request());
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: "Cities are unavailable. Enter km manually." });
  expect(db.rpc).not.toHaveBeenCalled();
  expect(transport).not.toHaveBeenCalled();
});

it("does not contact the provider when the routing permit service fails", async () => {
  db.rpc.mockResolvedValue({ data: null, error: { message: "offline" } });
  const transport = vi.fn();
  vi.stubGlobal("fetch", transport);
  const response = await POST(request());
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: "Routing is unavailable. Enter km manually." });
  expect(transport).not.toHaveBeenCalled();
});

it.each(["network", "http", "json"])("returns the existing manual-entry error for %s transport failure", async failure => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      if (failure === "network") throw new TypeError("network unavailable");
      return failure === "http" ? new Response("unavailable", { status: 503 }) : new Response("invalid json");
    }),
  );
  const response = await POST(request());
  expect(response.status).toBe(502);
  expect(await response.json()).toEqual({ error: "Road distance is unavailable. Enter km manually." });
});

it("aborts routing after the existing eight-second request limit", async () => {
  vi.useFakeTimers();
  vi.spyOn(AbortSignal, "timeout").mockImplementation(milliseconds => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(new DOMException("Timeout", "TimeoutError")), milliseconds);
    return controller.signal;
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(
      (_input: unknown, init?: RequestInit) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => reject(init.signal?.reason));
        }),
    ),
  );
  let completed = false;
  const pending = POST(request()).then(response => {
    completed = true;
    return response;
  });
  await vi.advanceTimersByTimeAsync(7999);
  expect(completed).toBe(false);
  await vi.advanceTimersByTimeAsync(1);
  const response = await pending;
  expect(response.status).toBe(502);
  expect(await response.json()).toEqual({ error: "Road distance is unavailable. Enter km manually." });
});

it("tells the client to stop retrying once the user is over the per-user lookup limit", async () => {
  const transport = vi.fn();
  vi.stubGlobal("fetch", transport);
  db.rpc.mockResolvedValue({ data: { status: "user_limit", retry_after_ms: 90_000 }, error: null });
  const response = await POST(request());
  expect(response.status).toBe(429);
  expect(response.headers.get("Retry-After")).toBe("90");
  expect(await response.json()).toEqual({ error: "Too many distance lookups. Enter km manually or try again later.", code: "user_limit", retryAfterMs: 90_000 });
  expect(transport).not.toHaveBeenCalled();
});

it("returns a busy 429 without the user-limit code while the global slot is taken", async () => {
  db.grant = false;
  const response = await POST(request());
  expect(response.status).toBe(429);
  expect(await response.json()).not.toHaveProperty("code");
});
