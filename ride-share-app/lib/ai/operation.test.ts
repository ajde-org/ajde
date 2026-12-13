import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/supabase/database.types";
const mocks = vi.hoisted(() => ({ admit: vi.fn() }));
vi.mock("./admission", () => ({ admitAiOperation: mocks.admit }));
vi.mock("./accounting", () => ({ recordAiEvent: vi.fn(), recordProviderUsage: vi.fn() }));
import { runAiOperation, aiOperationFailure, AiOperationError, withAiAllowance } from "./operation";
import { aiProviderFetch, aiOperationStorage } from "./operation-context";
import { recordAiEvent } from "./accounting";
const options = { supabase: {} as SupabaseClient<Database>, userId: "member", feature: "parse" as const };
const operationId = "94000000-0000-4000-8000-000000000001";
beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("OPENAI_API_KEY", "test-only");
  vi.stubEnv("AJDE_OPENAI_API_KEY", "");
  mocks.admit.mockResolvedValue({ admitted: true, operationId, admittedAt: new Date().toISOString(), deadlineAt: new Date(Date.now() + 120_000).toISOString() });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("shared AI operation", () => {
  it("rejects expired screenshot drafts without starting provider work or claiming redemption", async () => {
    mocks.admit.mockResolvedValue({ admitted: false, reason: "screenshot_expired" });
    const work = vi.fn();
    const handler = withAiAllowance(async () => {
      try {
        await runAiOperation({ ...options, screenshotRequestId: operationId }, work);
      } catch (error) {
        return aiOperationFailure(error)!;
      }
      return Response.json({});
    });
    const response = await handler(new Request("http://localhost"));
    expect(response.status).toBe(410);
    expect(await response.json()).toMatchObject({ code: "screenshot_expired" });
    expect(response.headers.has("X-AI-Draft-Redeemed")).toBe(false);
    expect(work).not.toHaveBeenCalled();
  });
  it.each(["success", "failure", "timeout", "cancelled", "denied"])("reports screenshot redemption on %s only after admission", async result => {
    const controller = new AbortController();
    if (result === "denied") mocks.admit.mockResolvedValue({ admitted: false, reason: "storage_unavailable" });
    if (result === "timeout")
      mocks.admit.mockResolvedValue({ admitted: true, operationId, admittedAt: new Date(Date.now() - 2000).toISOString(), deadlineAt: new Date(Date.now() - 1000).toISOString() });
    const clock = result === "timeout" ? vi.spyOn(performance, "now").mockReturnValueOnce(0).mockReturnValueOnce(2000) : null;
    const handler = withAiAllowance(async () => {
      try {
        return await runAiOperation({ ...options, screenshotRequestId: operationId, signal: controller.signal }, async () => {
          if (result === "failure") throw new Error("provider failed");
          if (result === "cancelled") controller.abort();
          return Response.json({ ok: true });
        });
      } catch (error) {
        return aiOperationFailure(error) ?? Response.json({}, { status: 502 });
      }
    });
    const response = await handler(new Request("http://localhost"));
    clock?.mockRestore();
    expect(response.headers.get("X-AI-Draft-Redeemed")).toBe(result === "denied" ? null : "1");
    expect(response.status).toBe(result === "success" ? 200 : result === "denied" ? 503 : result === "failure" ? 502 : 504);
  });
  it.each(["missing_key", "invalid_request_id", "disabled"] as const)("records %s separately from allowance denials", async reason => {
    if (reason === "missing_key") vi.stubEnv("OPENAI_API_KEY", "");
    if (reason === "disabled") vi.stubEnv("AI_KILL_SWITCH", "true");
    const work = vi.fn();
    await expect(runAiOperation({ ...options, ...(reason === "invalid_request_id" ? { requestId: "invalid" } : {}) }, work)).rejects.toMatchObject({ failure: { reason } });
    expect(recordAiEvent).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({
        outcome: reason === "disabled" ? "disabled" : "failed",
        reason,
      }),
    );
    expect(mocks.admit).not.toHaveBeenCalled();
    expect(work).not.toHaveBeenCalled();
  });
  it("does no paid work after an allowance denial", async () => {
    const reason = "allowance_limit";
    mocks.admit.mockResolvedValue({ admitted: false, reason, retryAt: "2026-11-15T12:00:00Z", retryAfterSeconds: 27 });
    const work = vi.fn();
    let failure: unknown;
    try {
      await runAiOperation(options, work);
    } catch (error) {
      failure = error;
    }
    const response = aiOperationFailure(failure)!;
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("27");
    expect(await response.json()).toMatchObject({ code: "rate_limit", reason, retryAfterSeconds: 27 });
    expect(work).not.toHaveBeenCalled();
  });
  it("uses a retryable service error for storage failure", async () => {
    mocks.admit.mockResolvedValue({ admitted: false, reason: "storage_unavailable" });
    await expect(runAiOperation(options, vi.fn())).rejects.toMatchObject({ failure: { reason: "storage_unavailable" } });
    expect(aiOperationFailure(new AiOperationError({ admitted: false, reason: "storage_unavailable" }))?.status).toBe(503);
  });
  it.each(["success", "failure"])("admits once on %s without refunding", async outcome => {
    const work = vi.fn(async () => {
      expect(aiOperationStorage.getStore()).toMatchObject({ operationId, feature: "parse", userId: "member" });
      if (outcome === "failure") throw new Error("provider failed");
      return "done";
    });
    if (outcome === "success") expect(await runAiOperation(options, work)).toBe("done");
    else await expect(runAiOperation(options, work)).rejects.toThrow("provider failed");
    expect(mocks.admit).toHaveBeenCalledTimes(1);

    expect(aiOperationStorage.getStore()).toBeUndefined();
  });
  it("checks required configuration and kill switch before admission", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    await expect(runAiOperation(options, vi.fn())).rejects.toMatchObject({ failure: { reason: "missing_key" } });
    vi.stubEnv("OPENAI_API_KEY", "test-only");
    vi.stubEnv("AI_KILL_SWITCH", "true");
    await expect(runAiOperation(options, vi.fn())).rejects.toMatchObject({ failure: { reason: "disabled" } });
    expect(mocks.admit).not.toHaveBeenCalled();
  });
  it("accepts the project OpenAI key as configuration", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    vi.stubEnv("AJDE_OPENAI_API_KEY", "project-test-only");
    await expect(runAiOperation(options, async () => "done")).resolves.toBe("done");
    expect(mocks.admit).toHaveBeenCalledTimes(1);
  });
  it("aborts nested fetches at the overall deadline", async () => {
    vi.useFakeTimers();
    let settle!: () => void;
    const work = runAiOperation(options, async context => {
      await new Promise<void>(resolve => {
        settle = resolve;
      });
      expect(context.signal.aborted).toBe(true);
      await expect(aiProviderFetch("https://api.openai.com/v1/responses", { body: "{}" })).rejects.toThrow();
    });
    await vi.advanceTimersByTimeAsync(120_001);

    const rejected = expect(work).rejects.toMatchObject({ failure: { reason: "timeout" } });
    settle();
    await rejected;
  });
  it("honors cancellation and prevents later paid work using the same context", async () => {
    const controller = new AbortController();
    let context: ReturnType<typeof aiOperationStorage.getStore>;
    await expect(
      runAiOperation({ ...options, signal: controller.signal }, async current => {
        context = current;
        controller.abort();
        await aiProviderFetch("https://api.openai.com/v1/responses", { body: "{}" });
      }),
    ).rejects.toMatchObject({ failure: { reason: "timeout" } });
    expect(context!.closed).toBe(true);
  });
  it("enforces database-relative duration despite clock skew", async () => {
    vi.useFakeTimers();
    const databaseNow = Date.now() - 600_000;
    mocks.admit.mockResolvedValue({ admitted: true, operationId, admittedAt: new Date(databaseNow).toISOString(), deadlineAt: new Date(databaseNow + 120_000).toISOString() });
    expect(
      await runAiOperation(options, async context => {
        expect(context.signal.aborted).toBe(false);
        return "allowed";
      }),
    ).toBe("allowed");
  });
  it("counts SDK and direct HTTP rounds against one operation and bounds work", async () => {
    const transport = vi.fn().mockResolvedValue(Response.json({ usage: {} }));
    vi.stubGlobal("fetch", transport);
    await runAiOperation({ ...options, feature: "search" }, async () => {
      for (let i = 0; i < 3; i++) await aiProviderFetch("https://api.openai.com/v1/responses", { body: "{}" });
      await expect(aiProviderFetch("https://api.openai.com/v1/responses", { body: "{}" })).rejects.toThrow("round limit");
    });
    expect(transport).toHaveBeenCalledTimes(3);
    expect(mocks.admit).toHaveBeenCalledTimes(1);
  });
  it("rejects duplicate actions before provider work", async () => {
    mocks.admit.mockResolvedValue({ admitted: false, reason: "conflict" });
    const work = vi.fn();
    await expect(runAiOperation({ ...options, requestId: operationId }, work)).rejects.toMatchObject({ failure: { reason: "conflict" } });
    expect(mocks.admit).toHaveBeenCalledExactlyOnceWith(options.supabase, options.feature, operationId, undefined);
    expect(work).not.toHaveBeenCalled();
  });
  it.each([undefined, operationId])("bounds UTF-8 parse input, including included drafts (%s)", async screenshotRequestId => {
    const transport = vi.fn().mockResolvedValue(Response.json({}));
    vi.stubGlobal("fetch", transport);
    await runAiOperation({ ...options, screenshotRequestId }, async context => {
      // Two JSON strings totaling exactly 80,000 UTF-8 bytes, despite fewer JS characters.
      const body = JSON.stringify("ж".repeat(19999));
      expect(Buffer.byteLength(body, "utf8")).toBe(40000);
      await aiProviderFetch("https://example.com", { body });
      await aiProviderFetch("https://example.com", { body });
      expect(context.inputBytes).toBe(80000);
      await expect(aiProviderFetch("https://example.com", { body: "{}" })).rejects.toThrow("input limit");
      expect(context.inputBytes).toBe(80000);
      expect(context.calls).toBe(2);
    });
    expect(transport).toHaveBeenCalledTimes(2);
  });
  it("blocks a single oversized parse request before transport", async () => {
    const transport = vi.fn();
    vi.stubGlobal("fetch", transport);
    await expect(runAiOperation(options, () => aiProviderFetch("https://example.com", { body: JSON.stringify("x".repeat(79999)) }))).rejects.toThrow("input limit");
    expect(transport).not.toHaveBeenCalled();
  });
  it("bounds accumulated search input before dispatch", async () => {
    const transport = vi.fn().mockResolvedValue(Response.json({}));
    vi.stubGlobal("fetch", transport);
    await runAiOperation({ ...options, feature: "search" }, async () => {
      const init = { body: JSON.stringify({ text: "x".repeat(24000) }) };
      await aiProviderFetch("https://example.com", init);
      await expect(aiProviderFetch("https://example.com", init)).rejects.toThrow("input limit");
    });
    expect(transport).toHaveBeenCalledTimes(1);
  });
});
