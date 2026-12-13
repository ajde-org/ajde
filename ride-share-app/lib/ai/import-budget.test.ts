import { afterEach, expect, it, vi } from "vitest";
import catalog from "../../fixtures/posts/catalog.json";
import { aiOperationStorage, type AiOperationContext } from "./operation-context";
import { parseRidePost, stubParseRidePost } from "./parse-ride-post";
import { createOpenAILocationFallback } from "./openai-location-fallback";
import { checkRideDraft } from "./check-ride-draft";
import { calculateFairPrice } from "./fair-price-tool";

vi.mock("./accounting", () => ({ recordProviderUsage: vi.fn() }));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it.each([100, 5000])("completes both fallbacks and five checker rounds with a %i-character Cyrillic post", async length => {
  vi.stubEnv("OPENAI_API_KEY", "test-only");
  const text = "Нудам превоз утре во 18:00. ".padEnd(length, "ж");
  const draft = stubParseRidePost(text.slice(0, 100));
  draft.classification = "offer";
  draft.draft.origin = { cityId: 1, pickupPointId: null, rawText: "unknown origin spelling" };
  draft.draft.destination = { cityId: 7, pickupPointId: null, rawText: "unknown destination spelling" };
  draft.draft.departureAt = "2026-12-01T17:00:00Z";
  draft.draft.seatsTotal = 3;
  draft.draft.warnings = [];
  let locations = 0,
    rounds = 0;
  const sizes: number[] = [];
  const transport = vi.fn(async (_url: unknown, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    sizes.push(Buffer.byteLength(String(init.body), "utf8"));
    let value: unknown = draft;
    let output: unknown[] | undefined;
    if (body.text.format.name === "location_resolution") {
      value = { matched: true, kind: "city", candidate_id: ++locations === 1 ? 1 : 7, confidence: 0.99 };
    } else if (body.text.format.name === "ride_check") {
      rounds++;
      if (rounds < 5) {
        const name = rounds === 2 ? "fair_price" : rounds === 3 ? "find_similar_rides" : "road_distance";
        const args =
          name === "fair_price"
            ? { distanceKm: 52, availableSeats: 3, fuelType: null, consumptionL100Km: null }
            : name === "find_similar_rides"
              ? { originCityId: 1, destinationCityId: 7, departureAt: draft.draft.departureAt }
              : { originCityId: 1, destinationCityId: 7 };
        output = [
          { type: "reasoning", id: `reason-${rounds}`, summary: [], encrypted_content: "x".repeat(1000) },
          { type: "function_call", call_id: `call-${rounds}`, name, arguments: JSON.stringify(args) },
        ];
      } else {
        expect(body.tool_choice).toBe("none");
        value = { findings: [] };
      }
    }
    return Response.json({
      id: `response-${sizes.length}`,
      object: "response",
      status: "completed",
      output: output ?? [{ type: "message", id: "message", role: "assistant", status: "completed", content: [{ type: "output_text", text: JSON.stringify(value), annotations: [] }] }],
    });
  });
  vi.stubGlobal("fetch", transport);
  const context: AiOperationContext = { operationId: "test", userId: "test", feature: "parse", calls: 0, closed: false, deadlineAt: Date.now() + 120000, signal: new AbortController().signal };
  await aiOperationStorage.run(context, async () => {
    const parsed = await parseRidePost(text, { ...catalog, locationFallback: createOpenAILocationFallback() });
    const result = await checkRideDraft(parsed, {
      cities: catalog.cities,
      tools: {
        road_distance: async () => ({ distanceKm: 52 }),
        fair_price: async args => calculateFairPrice(args, { petrol: 100, diesel: 95 }),
        find_similar_rides: async () => ({ rides: [] }),
      },
    });
    console.log(JSON.stringify({ length, sizes, totalBytes: context.inputBytes, status: result.status }));
    expect(result.status).toBe("checked");
    expect(result.parsed.draft.distanceKm).toBe(52);
    expect(result.trace.some(entry => entry.tool === "fair_price" && !("error" in entry.result))).toBe(true);
    expect(context.inputBytes).toBeGreaterThan(40000);
    expect(context.inputBytes).toBeLessThanOrEqual(80000);
  });
  expect(locations).toBe(2);
  expect(rounds).toBe(5);
  expect(transport).toHaveBeenCalledTimes(8);
});
