// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@/lib/i18n/testing";
import { afterEach, expect, it, vi } from "vitest";
import { parseRideFilters } from "@/lib/rides/ride-filters";
import { NaturalLanguageSearch } from "./natural-language-search";
import { RideFilters } from "./ride-filters";

const push = vi.fn<(url: string) => void>();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));

afterEach(() => {
  cleanup();
  push.mockClear();
  vi.unstubAllGlobals();
});

const cities = [{ id: 1, name_en: "Skopje", name_mk: "Скопје" }];

function searchControls(params: URLSearchParams) {
  const currentParams = params.toString();
  const naturalQuery = params.get("q") ?? "";
  return (
    <>
      <NaturalLanguageSearch currentParams={currentParams} initialQuery={naturalQuery} />
      <RideFilters
        cities={cities}
        filters={parseRideFilters(Object.fromEntries(params))}
        currentParams={currentParams}
        naturalQuery={naturalQuery}
        searched={params.get("search") === "1"}
        interpretationParam={params.get("interpretation") ?? undefined}
        genderUnavailable={false}
      />
    </>
  );
}

it("reopens the collapsed filters with the next low-confidence search's suggestions", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      Response.json({
        result: {
          originId: null,
          destinationId: 1,
          departureAfter: null,
          departureBefore: null,
          dateFrom: "2026-09-25",
          timeAfter: "16:00",
          requestedSeats: null,
          confidence: 0.3,
          warnings: [],
        },
      }),
    ),
  );
  const { container, rerender } = render(searchControls(new URLSearchParams("q=from+Skopje&search=1&review=1&origin=1")));
  const panel = () => container.querySelector("details")!;
  expect(panel().open).toBe(true);
  fireEvent.click(panel().querySelector("summary")!);
  expect(panel().open).toBe(false);

  fireEvent.change(screen.getByRole("textbox", { name: "Describe the ride you need" }), { target: { value: "Skopje Friday after 4" } });
  fireEvent.click(screen.getByRole("button", { name: "Search" }));
  await waitFor(() => expect(push).toHaveBeenCalledTimes(1));
  const url = new URL(push.mock.calls[0][0], "https://example.test");
  expect(url.pathname).toBe("/rides");
  expect(url.searchParams.get("review")).toBe("1");
  expect(url.searchParams.has("manual")).toBe(false);

  rerender(searchControls(url.searchParams));
  expect(panel().open).toBe(true);
  expect(Object.fromEntries(new FormData(panel().querySelector("form")!))).toMatchObject({
    origin: "",
    destination: "1",
    date: "2026-09-25",
    timeAfter: "16:00",
  });
});

it("keeps the filters closed for a search with no review flag", () => {
  const { container } = render(searchControls(new URLSearchParams("q=Skopje&search=1&destination=1")));
  expect(container.querySelector("details")!.open).toBe(false);
});
