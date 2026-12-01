import { timingEn } from "./timing-en";
import { errorsEn } from "./errors-en";
import { carColorsEn } from "./car-colors-en";
import { onboardingEn } from "./onboarding-en";
import { detailEn } from "./detail-en";
import { discoveryEn } from "./discovery-en";
import { aboutEn } from "./about-en";
import { authEn } from "./auth-en";
import { offerEn } from "./offer-en";
import { rideFormEn } from "./ride-form-en";
import { importFlowEn } from "./import-flow-en";
import { tripsEn } from "./trips-en";
import { profileFlowEn } from "./profile-flow-en";
import { chatEn } from "./chat-en";
import { sharingEn } from "./sharing-en";
import { explanationsEn } from "./explanations-en";

export const en = {
  "ai.timeLater": "on {dateTime}",
  "ai.retryTimeToday": "{time}",
  "ai.retryTimeTomorrow": "tomorrow at {time}",
  "ai.timeToday": "at {time}",
  "ai.timeTomorrow": "tomorrow at {time}",
  "ai.allowanceLow":
    "Your AI allowance is running low. If you pause now, it will be full again {time}.",
  "ai.screenshotLow": "Warning: You have almost used all the available AI image-parsing requests.",
  "ai.screenshotRetryAt": "You’ve used all your AI image-parsing requests. Please retry {time}. In the meantime, you can enter ride details manually.",
  "ai.chatLow": "Warning: You have almost used all the available AI chat requests.",
  "ai.chatRetryAt": "You’ve used all your AI chat requests. Please retry {time}. You can still read and send chat messages.",
  "ai.searchLow": "Warning: You have almost used all the available AI search requests.",
  "ai.searchRetryAt": "You’ve used all your AI search requests. Please retry {time}. You can still use the search filters.",
  "ai.screenshotReady": "You can read another screenshot now.",
  "ai.formFillLow": "Warning: You have almost used all the available AI form-filling requests.",
  "ai.formFillRetryAt": "You’ve used all your AI form-filling requests. Please retry {time}. In the meantime, you can enter your ride details manually.",
  "ai.draftLow": "Warning: You have almost used all the available AI requests for creating rides from free-flow text.",
  "ai.draftRetryAt": "You’ve used all your AI requests for creating rides from free-flow text. Please retry {time}. In the meantime, you can enter your ride details manually.",
  "ai.draftReady": "You can create another review draft now.",
  "ai.retryReady": "You can try this AI action again now.",
  "ai.retryAt": "You have used the available AI requests. Try again {time}. In the meantime, manual ride entry, search filters, and chat messages remain available.",
  ...timingEn,
  ...carColorsEn,
  ...errorsEn,
  ...rideFormEn,
  ...importFlowEn,
  ...tripsEn,
  ...profileFlowEn,
  ...chatEn,
  ...sharingEn,
  ...explanationsEn,
  ...offerEn,
  ...detailEn,
  ...discoveryEn,
  ...onboardingEn,
  ...aboutEn,
  ...authEn,
  "app.title": "Student Ride Share",
  "app.description":
    "Share rides and real travel costs with students across North Macedonia.",
  "nav.home": "ajde home",
  "nav.skip": "Skip to content",
  "nav.main": "Main navigation",
  "nav.find": "Find a ride",
  "nav.offer": "Offer a ride",
  "nav.trips": "My trips",
  "nav.profile": "Profile",
  "nav.signIn": "Sign in",
  "nav.signUp": "Sign up",
  "nav.signOut": "Sign out",
  "nav.open": "Open menu",
  "nav.close": "Close menu",
  "nav.footer": "Footer",
  "nav.about": "About",
  "nav.copyright": "© {year} ajde. Made in Skopje.",
  "locale.label": "Language",
  "locale.switch": "Switch language",
  "locale.saving": "Changing language…",
  "locale.failed": "Could not change language. Please try again.",
  "date.today": "Today",
  "date.tomorrow": "Tomorrow",
  "date.weekend": "Weekend",
  "date.any": "Any day",
  "date.chooseDate": "Choose a departure date",
  "date.previousMonth": "Previous month",
  "date.nextMonth": "Next month",
  "date.chooseTime": "Choose time",
  "date.chooseDateTime": "Choose date and time",
  "date.departureDateTime": "Choose departure date and time",
  "date.limit": "Choose a future time within 90 days, in Skopje time.",
  "date.time": "Time",
  "date.hour": "Hour",
  "date.minute": "Minute",
  "date.done": "Done",
  "date.chooseATime": "Choose a time",
  "date.dayFirst": "Pick a day first",
  "date.summary": "{date} · {time}",
  "landing.title": "A little closer, together",
  "landing.quickerCheaper": "Quicker. Cheaper.",
  "landing.greener": "Greener.",
  "landing.rideHome": "Your ride home.",
  "landing.intro":
    "Fill the empty seats on your way home. Split the fuel, meet other students, and leave a smaller footprint on every trip.",
  "landing.where": "Where to?",
  "landing.from": "From",
  "landing.to": "To",
  "landing.leaving": "Leaving from",
  "landing.going": "Going to",
  "landing.loadingCities": "Loading cities…",
  "landing.swap": "Swap departure and destination",
  "landing.sharedSaving": "A shared trip saves about 21 kg of CO₂.",
  "landing.statistics": "Community trip statistics",
  "landing.statisticsUnavailable":
    "Trip statistics are temporarily unavailable.",
  "landing.statisticsLoading": "Loading trip statistics…",
  "landing.co2": "Est. CO₂ saved",
  "landing.fuel": "Est. fuel saved",
  "landing.participants": "Unique participants",
  "landing.completed": "Shared trips completed",
  "landing.lake": "Lake Ohrid",
  "landing.skopje": "Skopje",
  "landing.ohrid": "Ohrid",
  "landing.pickedUp": "+2 riders picked up",
  "common.saving": "Saving…",
  "common.loading": "Loading…",

  "common.notFound": "Page not found",
  "common.notFoundBody": "This page does not exist or is no longer available.",
  "loading.rides": "Loading rides…",
  "loading.ride": "Loading ride…",
  "loading.form": "Loading form…",
  "loading.profile": "Loading profile…",
  "loading.chat": "Loading ride room…",
  "loading.itinerary": "Loading shared itinerary…",
  "loading.offer": "Loading ride form…",
  "loading.login": "Loading sign in…",
  "landing.excluded.one":
    "{count} completed shared trip excluded from savings estimates because vehicle or distance data is missing or unsupported.",
  "landing.excluded.other":
    "{count} completed shared trips excluded from savings estimates because vehicle or distance data is missing or unsupported.",
  "warning.postMissingTime":
    "The post did not include a departure time; choose it manually.",
  "warning.parserConfidence":
    "The parser has low confidence in this result; review every field carefully.",
  "warning.stubRoute":
    "The stub could not identify both cities; confirm the route manually.",
  "warning.stubDate":
    "Relative dates require the live parser; choose the exact departure time.",
  "warning.negotiablePrice":
    "The post says the price is negotiable; enter a per-seat amount.",
  "warning.wholeCarPrice":
    "The post gives a whole-car price; enter the intended per-seat amount.",
  "warning.canonicalCity":
    "The {field} did not match a canonical city; choose it manually.",
  "warning.pickupCity":
    "The {field} pickup did not belong to its city; choose it manually.",
  "warning.unresolvedPlace":
    "The {field} place could not be resolved; choose it manually.",
  "warning.unlinkedPickup":
    "The {field} pickup could not be linked to a city; choose it manually.",
  "warning.origin": "origin",
  "warning.destination": "destination",
  "warning.duplicates":
    "Found {count} ride offers on the same route within three hours. These are possible duplicates; review the matches before publishing.",
  "warning.fairPrice":
    "Per-seat price {price} MKD is {level} versus calculated {estimate} MKD. Basis: {distance} km, {seats} available seats, {fuel}{fuelDefault}, {consumption} L/100 km{consumptionDefault}, {fuelPrice} MKD/L; tolls excluded. Review your price.",
  "warning.priceHigh": "high",
  "warning.petrol": "petrol",
  "warning.diesel": "diesel",
  "warning.priceLow": "low",
  "warning.default": " (default)",
} as const;

export type MessageKey = keyof typeof en;
export type Messages = { [Key in MessageKey]: string };
