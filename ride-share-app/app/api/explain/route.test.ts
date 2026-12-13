import { afterEach, expect, it, vi } from "vitest";
import { createClient } from "@/lib/supabase/server";
import { POST } from "./route";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("@/lib/i18n/server", () => ({ getLocale: async () => "en" }));

afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllEnvs();
});

it("keeps the explanations sign-in response and does not read the body", async () => {
  vi.mocked(createClient).mockResolvedValue({
    auth: { getUser: async () => ({ data: { user: null } }) },
  } as unknown as Awaited<ReturnType<typeof createClient>>);
  const request = new Request("http://localhost/api/explain", { method: "POST" });
  const readBody = vi.spyOn(request, "json");
  const response = await POST(request);
  expect(response.status).toBe(401);
  expect(await response.json()).toEqual({ error: "Sign in before requesting explanations." });
  expect(readBody).not.toHaveBeenCalled();
});

it("accepts an empty batch for an approved student with a complete profile", async () => {
  vi.stubEnv("STUDENT_EMAIL_DOMAINS", "students.example");
  const from = vi.fn(() => ({
    select: () => ({
      eq: () => ({
        maybeSingle: async () => ({
          data: { full_name: "Student", photo_url: "/photo", university: "University" },
          error: null,
        }),
      }),
    }),
  }));
  vi.mocked(createClient).mockResolvedValue({
    auth: { getUser: async () => ({ data: { user: { id: "student", email: "student@students.example" } } }) },
    from,
  } as unknown as Awaited<ReturnType<typeof createClient>>);
  const response = await POST(
    new Request("http://localhost/api/explain", {
      method: "POST",
      body: JSON.stringify({
        rideIds: [],
        context: {
          originId: null,
          destinationId: null,
          departureAfter: null,
          departureBefore: null,
          requestedSeats: null,
          confidence: 1,
          warnings: [],
        },
      }),
    }),
  );
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ explanations: [] });
  expect(from.mock.calls).toEqual([["profiles"]]);
});
