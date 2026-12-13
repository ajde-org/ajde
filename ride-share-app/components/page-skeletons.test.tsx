import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";
import { I18nProvider } from "@/lib/i18n/provider";
import { en } from "@/lib/i18n/messages/en";
import { mk } from "@/lib/i18n/messages/mk";
import { TripsHeading } from "@/app/dashboard/trips/trip-views";
import { OnboardingSkeleton, ProfileSkeleton, RideDetailSkeleton, RideFeedSkeleton } from "./page-skeletons";

it.each(["en", "mk"] as const)("renders the ride loading screen in %s before hydration", locale => {
  const messages = locale === "mk" ? mk : en;
  const html = renderToString(
    <I18nProvider locale={locale} messages={messages}>
      <RideFeedSkeleton />
    </I18nProvider>,
  );
  expect(html).toContain(messages["discovery.title"]);
  expect(html).not.toContain(messages["discovery.intro"]);
  expect(html).toContain(messages["loading.rides"]);
  if (locale === "mk") expect(html).not.toContain(en["discovery.title"]);
});

it.each([
  { Skeleton: OnboardingSkeleton, label: "loading.form" },
  { Skeleton: ProfileSkeleton, label: "loading.profile" },
  { Skeleton: RideDetailSkeleton, label: "loading.ride" },
] as const)("announces $label and hides decorative placeholders", ({ Skeleton, label }) => {
  const html = renderToString(
    <I18nProvider locale="mk" messages={mk}>
      <Skeleton />
    </I18nProvider>,
  );
  expect(html).toContain('aria-busy="true"');
  expect(html).toContain(`<p role="status" class="sr-only">${mk[label]}</p>`);
  expect(html).toContain('aria-hidden="true"');
});

it("does not show a passenger action before the trip view is known", () => {
  const html = renderToString(
    <I18nProvider locale="en" messages={en}>
      <TripsHeading />
    </I18nProvider>,
  );
  expect(html).toContain(en["trips.title"]);
  expect(html).not.toContain("href=");
});
