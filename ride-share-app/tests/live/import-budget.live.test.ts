import { readFile } from "node:fs/promises";
import { afterEach, expect, it, vi } from "vitest";
import catalog from "../../fixtures/posts/catalog.json";
import fixtures from "../../fixtures/posts/posts.json";
import { aiOperationStorage, type AiOperationContext } from "../../lib/ai/operation-context";
import { parseRidePost } from "../../lib/ai/parse-ride-post";
import { createOpenAILocationFallback } from "../../lib/ai/openai-location-fallback";
import { checkRideDraft } from "../../lib/ai/check-ride-draft";
import { calculateFairPrice } from "../../lib/ai/fair-price-tool";
import { readScreenshot } from "../../lib/ai/read-screenshot";
import { estimatedAiCost } from "../../lib/ai/pricing";

// Exercise real provider transport without persisting test operations or contacting a database.
vi.mock("../../lib/ai/accounting", () => ({ recordProviderUsage: vi.fn() }));
afterEach(() => vi.restoreAllMocks());

const cases = [
  ...fixtures.filter(row => row.expected.classification === "offer").map(row => ({ name: row.name, text: row.text })),
  { name: "long Cyrillic post", text: "Нудам 3 места Скопје-Битола утре во 18:00, 500 ден по човек. ".padEnd(5000, " Дополнителна белешка.") },
  { name: "screenshot-selected post", text: "" },
];

it.each(cases)(
  "measures complete import: $name",
  async ({ name, text }) => {
    expect(Boolean(process.env.OPENAI_API_KEY)).toBe(true);
    const originalFetch = globalThis.fetch;
    const sizes: number[] = [];
    const replies: unknown[] = [];
    let imagePromptBytes = 0;
    let cost = 0,
      unknownCosts = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      sizes.push(Buffer.byteLength(String(init?.body), "utf8"));
      const request = JSON.parse(String(init?.body));
      if (request.text?.format?.name === "screenshot_posts") {
        for (const item of request.input ?? [])
          for (const part of item.content ?? []) {
            if (part.type === "input_image") part.image_url = "";
          }
        imagePromptBytes = Buffer.byteLength(JSON.stringify(request), "utf8");
        expect(imagePromptBytes).toBeLessThanOrEqual(4000);
      }
      const response = await originalFetch(input, init);
      const data = await response.clone().json();
      replies.push(data);
      const estimate = estimatedAiCost(data.model, data.usage?.input_tokens ?? null, data.usage?.input_tokens_details?.cached_tokens ?? null, data.usage?.output_tokens ?? null);
      if (estimate === null) unknownCosts++;
      else cost += estimate;
      return response;
    });
    const context: AiOperationContext = {
      operationId: "evaluation",
      userId: "evaluation",
      feature: "parse",
      calls: 0,
      closed: false,
      signal: AbortSignal.timeout(120000),
      deadlineAt: Date.now() + 120000,
    };
    if (!text) {
      const imageContext = { ...context, feature: "screenshot" as const };
      const bytes = await readFile(new URL("../../public/landing/post-bitola.png", import.meta.url));
      const result = await aiOperationStorage.run(imageContext, () =>
        readScreenshot({
          bytes,
          mimeType: "image/png",
        }),
      );
      text = result.posts.find(post => post.kind === "offer")!.text;
    }
    const imageSizes = sizes.splice(0);
    if (imageSizes.length) replies.splice(0, imageSizes.length);
    const pipeline = async () => {
      const parsed = await parseRidePost(text, { ...catalog, now: new Date("2026-09-20T10:00:00Z"), locationFallback: createOpenAILocationFallback() });
      expect(parsed.classification).toBe("offer");
      const checked = await checkRideDraft(parsed, {
        cities: catalog.cities,
        now: new Date("2026-09-20T10:00:00Z"),
        tools: {
          road_distance: async () => ({ distanceKm: 52 }),
          fair_price: async args => calculateFairPrice(args, { petrol: 100, diesel: 95 }),
          find_similar_rides: async () => ({ rides: [] }),
        },
      });
      return { parsed, checked };
    };
    const { parsed, checked } = await aiOperationStorage.run(context, pipeline);
    const hasRoute = parsed.draft.origin.cityId !== null && parsed.draft.destination.cityId !== null;
    console.log(
      JSON.stringify({
        name,
        sizes,
        imageSizes,
        imagePromptBytes,
        totalBytes: context.inputBytes,
        calls: context.calls,
        checker: checked.status,
        hasRoute,
        priceChecked: checked.trace.some(entry => entry.tool === "fair_price" && !("error" in entry.result)),
        estimatedUsd: unknownCosts ? null : cost,
        unknownCosts,
      }),
    );
    if (name !== "screenshot-selected post") expect(checked.status).toBe("checked");
    else if (checked.status === "unavailable") {
      // The pre-change live baseline also lacked checker evidence for this screenshot.
      expect(checked.parsed.draft.warnings.some(warning => warning.code === "needs_review")).toBe(true);
    }
    expect(context.inputBytes).toBeLessThanOrEqual(80000);
    // Replay identical provider responses without an operation budget. The bounded
    // pipeline must preserve the entire result, including incomplete-check warnings.
    let replayIndex = 0;
    vi.mocked(globalThis.fetch).mockImplementation(async () => {
      if (replayIndex >= replies.length) throw new Error("Unexpected replay call");
      return Response.json(replies[replayIndex++]);
    });
    expect(await pipeline()).toEqual({ parsed, checked });
    expect(replayIndex).toBe(replies.length);
  },
  120000,
);
