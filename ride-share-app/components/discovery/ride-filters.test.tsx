// @vitest-environment jsdom
import { cleanup, render } from "@/lib/i18n/testing";
import { afterEach, describe, expect, it } from "vitest";
import { RideFilters } from "./ride-filters";
import type { RideFilters as Filters } from "@/lib/rides/ride-filters";

afterEach(cleanup);

const noFilters: Filters = {
  origin: null,
  destination: null,
  date: null,
  dateTo: null,
  timeAfter: null,
  timeBefore: null,
  departureAfter: null,
  departureBefore: null,
  sameGenderOnly: false,
};

const cities = [{ id: 1, name_en: "Skopje", name_mk: "Скопје" }];

function renderFilters(currentParams: string, filtersOpen: boolean, filters = noFilters) {
  return render(
    <RideFilters cities={cities} filters={filters} filtersOpen={filtersOpen}
      currentParams={currentParams} naturalQuery="" searched interpretationParam={undefined}
      genderUnavailable={false} />,
  );
}

describe("RideFilters details panel", () => {
  it("reopens the panel when a new search remounts it after the user collapsed it", () => {
    const first = renderFilters("q=old&search=1&review=1", true);
    const panel = first.container.querySelector("details")!;
    expect(panel.hasAttribute("open")).toBe(true);
    // Simulate the user collapsing the panel, then a second low-confidence search
    // navigating with a review flag: the details element must be remounted, not reused.
    panel.removeAttribute("open");

    const second = renderFilters("q=new&search=1&review=1", true);
    const reopened = second.container.querySelector("details")!;
    expect(reopened).not.toBe(panel);
    expect(reopened.hasAttribute("open")).toBe(true);
  });

  it("keeps the panel closed for a confident search without the review flag", () => {
    const { container } = renderFilters("q=ok&search=1", false);
    expect(container.querySelector("details")!.hasAttribute("open")).toBe(false);
  });
});
