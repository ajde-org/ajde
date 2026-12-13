import "server-only";
import { AsyncLocalStorage } from "node:async_hooks";
import type { AiFeature } from "./admission";
import { recordProviderUsage } from "./accounting";

export type AiOperationContext = {
  operationId: string;
  userId: string;
  feature: AiFeature;
  deadlineAt: number;
  expiresAtMonotonic?: number;
  signal: AbortSignal;
  calls: number;
  inputBytes?: number;
  closed: boolean;
};
export const aiOperationStorage = new AsyncLocalStorage<AiOperationContext>();
export const MAX_PROVIDER_CALLS: Record<AiFeature, number> = {
  search: 3,
  parse: 8,
  screenshot: 1,
  interpret: 1,
  chat_assist: 1,
  translate_notes: 1,
};
// Cumulative UTF-8 provider payload per action, including schemas, catalog and tool history.
// Screenshot has a separate binary upload and one bounded vision call.
const ACTION_INPUT_BYTES: Record<Exclude<AiFeature, "screenshot">, number> = {
  // Full-catalog, two-fallback, five-checker fixtures need up to 72 KB; 40 KB truncates valid checks.
  search: 46000,
  parse: 80000,
  interpret: 80000,
  chat_assist: 180000,
  translate_notes: 32000,
};
export function aiOperationExpired(context: AiOperationContext) {
  return context.expiresAtMonotonic === undefined ? Date.now() >= context.deadlineAt : performance.now() >= context.expiresAtMonotonic;
}

export function aiRequestSignal(signal?: AbortSignal | null) {
  const context = aiOperationStorage.getStore();
  const signals = [context?.signal, signal].filter((value): value is AbortSignal => Boolean(value));
  return signals.length ? AbortSignal.any(signals) : undefined;
}

/** Shared by SDK and direct HTTP calls, including nested location fallbacks. */
export const aiProviderFetch: typeof fetch = async (input, init) => {
  const context = aiOperationStorage.getStore();
  if (!context && process.env.NODE_ENV === "production") throw new Error("AI operation context required");
  if (process.env.AI_KILL_SWITCH === "true") throw new Error("AI temporarily disabled");
  const signal = aiRequestSignal(init?.signal);
  signal?.throwIfAborted();
  if (context) {
    if (context.closed || aiOperationExpired(context)) throw new Error("AI operation deadline exceeded");
    if (context.calls >= MAX_PROVIDER_CALLS[context.feature]) throw new Error("AI model round limit exceeded");
  }
  // Bound serialized catalogs and accumulated tool history as well as user input.
  const body = init?.body;
  const maxBytes = context?.feature === "screenshot" ? 6 * 1024 * 1024 : 256 * 1024;
  if (typeof body !== "string" || Buffer.byteLength(body, "utf8") > maxBytes) throw new Error("AI input too large");
  if (context) {
    if (context.feature !== "screenshot") {
      const total = (context.inputBytes ?? 0) + Buffer.byteLength(body, "utf8");
      if (total > ACTION_INPUT_BYTES[context.feature]) throw new Error("AI operation input limit exceeded");
      context.inputBytes = total;
    }
    context.calls++;
  }
  const started = Date.now();
  let model: string | null = null;
  try {
    const value = JSON.parse(body);
    if (typeof value.model === "string") model = value.model.slice(0, 160);
  } catch {
    /* Provider validates malformed JSON. */
  }
  try {
    const response = await fetch(input, { ...init, signal });
    if (context) {
      let payload: unknown;
      try {
        payload = await response.clone().json();
      } catch {
        /* Billable usage remains unknown. */
      }
      const status = payload && typeof payload === "object" && "status" in payload ? payload.status : undefined;
      const outcome = !response.ok ? "provider_error" : status === "completed" ? "completed" : status === "incomplete" ? "incomplete" : "unknown";
      await recordProviderUsage(context, model, payload, Date.now() - started, outcome);
    }
    return response;
  } catch (error) {
    if (context)
      await recordProviderUsage(
        context,
        model,
        undefined,
        Date.now() - started,
        signal?.aborted ? (aiOperationExpired(context) || signal.reason?.name === "TimeoutError" ? "timeout" : "cancelled") : "provider_error",
      );
    throw error;
  }
};
