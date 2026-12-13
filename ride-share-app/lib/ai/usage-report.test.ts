import { expect, it } from "vitest";
import { buildAiUsageReport, preserveAiReviewLog, type AiReportData } from "./usage-report";
const now = new Date("2026-11-14T12:00:00Z");
const options = { days: 7, generatedAt: now };
function data(): AiReportData {
  return {
    operations: [{ id: "private-operation", user_id: "private-user-id", feature: "parse", policy_group: "explicit", admitted_at: "2026-11-13T12:00:00Z" }],
    usage: [
      {
        operation_id: "private-operation",
        feature: "parse",
        outcome: "completed",
        estimated_cost_usd: 0.01,
        input_tokens: 1000,
        cached_input_tokens: 500,
        output_tokens: 100,
        recorded_at: "2026-11-13T12:00:10Z",
      },
    ],
    events: [
      { operation_id: "private-operation", user_id: "private-user-id", feature: "parse", outcome: "completed", reason: null, duration_ms: 10000, recorded_at: "2026-11-13T12:00:10Z" },
      { operation_id: null, user_id: "private-user-id", feature: "screenshot", outcome: "denied", reason: "screenshot_limit", duration_ms: 10, recorded_at: "2026-11-13T13:00:00Z" },
    ],
    policies: [
      {
        policy_group: "explicit",
        effective_at: "2026-10-01T12:00:00Z",
        configuration: { hourly_limit: 30, screenshot_hourly_limit: 10, burst_capacity: 4, burst_refill_seconds: 10, concurrent_limit: 2 },
      },
    ],
  };
}
it("aggregates actions, costs, denials and latency without exposing user or operation IDs", () => {
  const report = buildAiUsageReport(data(), options);
  expect(report).toContain("Estimated spend: $0.010000");
  expect(report).toContain("| parse | explicit | 1 | 1 | $0.010000 | $0.010000 | 10000 |");
  expect(report).toContain("| screenshot | screenshot_limit | 1 |");
  expect(report).toContain("distinct users hitting limits: 1");
  expect(report).not.toContain("private-user-id");
  expect(report).not.toContain("private-operation");
  expect(report).toContain("comparison data is insufficient");
});
it("leaves unknown usage and missing-operation measurements unknown, never zero-priced", () => {
  const fixture = data();
  fixture.usage[0].estimated_cost_usd = null;
  let report = buildAiUsageReport(fixture, options);
  expect(report).toContain("Estimated spend: unknown total; known subtotal $0.000000");
  expect(report).toContain("unknown-cost calls: 1");
  fixture.usage = [];
  report = buildAiUsageReport(fixture, options);
  expect(report).toContain("admitted operations without recorded usage: 1");
  expect(report).toContain("unknown / insufficient data");
});
it("separates configuration and invalid-input failures from kill-switch rejections and operation latency", () => {
  const fixture = data();
  for (const reason of ["missing_key", "invalid_request_id", "disabled"]) {
    fixture.events.push({
      operation_id: null,
      user_id: "private-user-id",
      feature: "parse",
      outcome: reason === "disabled" ? "disabled" : "failed",
      reason,
      duration_ms: 1,
      recorded_at: "2026-11-13T12:00:10Z",
    });
  }
  const report = buildAiUsageReport(fixture, options);
  expect(report).toContain("Kill-switch rejections: 1; missing API key: 1; invalid request ID: 1.");
  expect(report).toContain("Denials: 1; distinct users hitting limits: 1; limiter-store errors: 0.");
  expect(report).toContain("| parse | explicit | 1 | 1 | $0.010000 | $0.010000 | 10000 |");
});
it("uses separate provider-attempt and admitted-terminal denominators in each recorded period", () => {
  const fixture = data();
  const [attempt] = fixture.usage;
  for (const outcome of ["provider_error", "incomplete", "timeout", "cancelled", "unknown"]) {
    fixture.usage.push({ ...attempt, outcome });
  }
  const [event] = fixture.events;
  fixture.events.push(
    { ...event, outcome: "failed", operation_id: "private-earlier-operation" },
    { ...event, outcome: "timeout", operation_id: "private-timed-out-operation" },
    { ...event, outcome: "cancelled", operation_id: "private-cancelled-operation" },
    { ...event, outcome: "failed", operation_id: null, reason: "missing_key" },
  );
  const prior = "2026-11-07T11:59:59Z";
  fixture.usage.push({ ...attempt, recorded_at: prior, outcome: "provider_error" });
  fixture.events.push({ ...event, recorded_at: prior, outcome: "completed" });

  const report = buildAiUsageReport(fixture, options);
  expect(report).toContain("| Current | 1 / 6 (16.7%) | 1 / 4 (25.0%) | 1 | 1 |");
  expect(report).toContain("| Previous | 1 / 1 (100.0%) | 0 / 1 (0.0%) | 0 | 0 |");
  expect(report).not.toContain("private-earlier-operation");
});
it("labels zero recorded attempts and terminal events as no data, not zero percent", () => {
  const fixture = data();
  fixture.usage = [];
  fixture.events = fixture.events.filter(row => row.operation_id === null);
  const report = buildAiUsageReport(fixture, options);
  expect(report).toContain("| Current | 0 / 0 (no recorded data) | 0 / 0 (no recorded data) | 0 | 0 |");
  expect(report).toContain("| Previous | 0 / 0 (no recorded data) | 0 / 0 (no recorded data) | 0 | 0 |");
});
it("compares only covered equal periods and includes policy effective dates", () => {
  const fixture = data();
  fixture.operations.push({ ...fixture.operations[0], id: "private-prior-operation", admitted_at: "2026-11-05T12:00:00Z" });
  const report = buildAiUsageReport(fixture, { ...options, collectionStartedAt: new Date("2026-10-01T12:00:00Z") });
  expect(report).toContain("collection start covers both periods");
  expect(report).toContain("Admission change: 0.0%");
  expect(report).toContain("2026-10-01T12:00:00.000Z");
});
it("preserves the review log exactly across repeated regenerations", () => {
  const first = buildAiUsageReport(data(), options).replace("No review recorded yet.", "2026-11-14: No change; legitimate use below limits. Next review: 2026-11-28.");
  const second = buildAiUsageReport(data(), { ...options, previous: first });
  const third = buildAiUsageReport(data(), { ...options, previous: second });
  expect(preserveAiReviewLog(third)).toBe(preserveAiReviewLog(first));
  expect(third).toContain("No change; legitimate use below limits");
});
it.each(["manual notes without markers", "<!-- AI_REVIEW_LOG_START -->missing end"])("refuses to overwrite ambiguous existing review notes", previous => {
  expect(() => buildAiUsageReport(data(), { ...options, previous })).toThrow("preserve the existing report");
});
