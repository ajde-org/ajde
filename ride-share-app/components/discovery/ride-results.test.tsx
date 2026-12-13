// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import { en } from "@/lib/i18n/messages/en";
import { mk } from "@/lib/i18n/messages/mk";
import type { RideView } from "@/lib/rides/ride-view";
import type { SearchQueryResult } from "@/lib/ai/search-query-schema";
import { RideResults } from "./ride-results";
import { StrictMode } from "react";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

vi.mock("@/components/ride-card", () => ({ RideCard: ({ explanation }: { explanation?: string }) => <p>{explanation ?? "Ride facts remain available"}</p> }));
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
it.each(["network", "http", "invalid"])("retries an unchanged explanation key after a %s failure and caches success", async failure => {
  const id = "94000000-0000-4000-8000-000000000001";
  const rides = [{ id }] as RideView[];
  const context: SearchQueryResult = { originId: 1, destinationId: 2, departureAfter: null, departureBefore: null, requestedSeats: null, confidence: 1, warnings: [] };
  const fetcher = vi.fn();
  if (failure === "network") fetcher.mockRejectedValueOnce(new Error("offline"));
  else fetcher.mockResolvedValueOnce(Response.json({}, { status: failure === "http" ? 503 : 200 }));
  fetcher.mockResolvedValueOnce(Response.json({ explanations: [{ rideId: id, explanation: "Matches your route." }] }));
  vi.stubGlobal("fetch", fetcher);
  const content = (searchContext: SearchQueryResult | null) => (
    <StrictMode>
      <I18nProvider locale="en" messages={en}>
        <RideResults rides={rides} searchContext={searchContext} />
      </I18nProvider>
    </StrictMode>
  );
  const view = render(content(context));
  const retryButton = await screen.findByRole("button", { name: "Try again" });
  const directory = process.env.AI_RECOVERY_FIXTURE_DIR;
  if (directory) {
    mkdirSync(directory, { recursive: true });
    writeFileSync(
      join(directory, "explanation-retry.html"),
      `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body><main class="mx-auto max-w-3xl p-4">${view.container.innerHTML}</main></body></html>`,
    );
  }
  fireEvent.click(retryButton);
  await screen.findByText("Matches your route.");
  view.rerender(content(null));
  view.rerender(content({ ...context }));
  await screen.findByText("Matches your route.");
  expect(fetcher).toHaveBeenCalledTimes(2);
  expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
});
it("invalidates old-language explanations and ignores their late response after switching", async () => {
  const id = "94000000-0000-4000-8000-000000000001";
  const rides = [{ id }] as RideView[];
  const context: SearchQueryResult = { originId: 1, destinationId: 2, departureAfter: null, departureBefore: null, requestedSeats: null, confidence: 1, warnings: [] };
  let finishEnglish!: (response: Response) => void;
  const fetcher = vi
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise<Response>(resolve => {
          finishEnglish = resolve;
        }),
    )
    .mockResolvedValueOnce(Response.json({ explanations: [{ rideId: id, explanation: "Одговара на рутата Скопје до Битола." }] }));
  vi.stubGlobal("fetch", fetcher);
  const content = <RideResults rides={rides} searchContext={context} />;
  const view = render(
    <I18nProvider locale="en" messages={en}>
      {content}
    </I18nProvider>,
  );
  await waitFor(() => expect(fetcher).toHaveBeenCalledTimes(1));
  view.rerender(
    <I18nProvider locale="mk" messages={mk}>
      {content}
    </I18nProvider>,
  );
  await screen.findByText("Одговара на рутата Скопје до Битола.");
  await act(async () => finishEnglish(Response.json({ explanations: [{ rideId: id, explanation: "Old English explanation for Skopje." }] })));
  expect(screen.queryByText("Old English explanation for Skopje.")).toBeNull();
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it("shares pending explanation work across equivalent rerenders and Strict Mode without retrying denials", async () => {
  const id = "94000000-0000-4000-8000-000000000001";
  const context: SearchQueryResult = { originId: 1, destinationId: 2, departureAfter: null, departureBefore: null, requestedSeats: null, confidence: 1, warnings: [] };
  let finish!: (response: Response) => void;
  const fetcher = vi.fn().mockImplementation(
    () =>
      new Promise<Response>(resolve => {
        finish = resolve;
      }),
  );
  vi.stubGlobal("fetch", fetcher);
  const content = () => (
    <StrictMode>
      <I18nProvider locale="en" messages={en}>
        <RideResults rides={[{ id }] as RideView[]} searchContext={{ ...context }} />
      </I18nProvider>
    </StrictMode>
  );
  const view = render(content());
  view.rerender(content());
  expect(fetcher).toHaveBeenCalledTimes(1);
  await act(async () => finish(Response.json({ code: "rate_limit" }, { status: 429 })));
  view.rerender(content());
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(screen.getByText("Ride facts remain available")).toBeTruthy();
});
