import { z } from "zod";

import { createPublishableRideDraftSchema } from "./ride-draft";

export const rideSubmissionIntentSchema = z.enum(["save_draft", "publish"]);

const submissionIdSchema = z.uuid();

function nullableString(value: FormDataEntryValue | null) {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  return normalized.length > 0 ? normalized : null;
}

function nullableNumber(value: FormDataEntryValue | null) {
  const normalized = nullableString(value);
  if (normalized === null) return null;
  return Number(normalized);
}

export function readRideDraftFromFormData(formData: FormData, carIdOverride?: string) {
  return {
    source: formData.get("source"),
    importId: nullableString(formData.get("importId")),
    origin: {
      cityId: nullableNumber(formData.get("originCityId")),
      pickupPointId: nullableNumber(formData.get("originPickupPointId")),
      rawText: null,
    },
    destination: {
      cityId: nullableNumber(formData.get("destinationCityId")),
      pickupPointId: nullableNumber(formData.get("destinationPickupPointId")),
      rawText: null,
    },
    departureAt: nullableString(formData.get("departureAt")),
    distanceKm: nullableNumber(formData.get("distanceKm")),
    seatsTotal: nullableNumber(formData.get("seatsTotal")),
    carId: carIdOverride ?? nullableString(formData.get("carId")),
    car: {
      carModelId: nullableNumber(formData.get("carModelId")),
      make: nullableString(formData.get("carMake")),
      model: nullableString(formData.get("carModel")),
      fuelType: nullableString(formData.get("fuelType")),
      consumptionL100Km: nullableNumber(formData.get("consumptionL100Km")),
      color: nullableString(formData.get("carColor")),
      plateLast3: nullableString(formData.get("plateLast3")),
      seatsTotal: nullableNumber(formData.get("carSeatsTotal")),
    },
    pricePerSeatMkd: nullableNumber(formData.get("pricePerSeatMkd")),
    notes: nullableString(formData.get("notes")),
    tags: formData.getAll("tags"),
    genderPreference: nullableString(formData.get("genderPreference")),
    confidence: null,
    fieldConfidence: [],
    warnings: [],
  };
}

export function validateRideSubmission(formData: FormData, now = new Date(), carIdOverride?: string) {
  const metadata = z
    .object({
      intent: rideSubmissionIntentSchema,
      submissionId: submissionIdSchema,
      durationMinutes: z.number().int().min(1).max(1440).nullable(),
    })
    .safeParse({
      intent: formData.get("intent"),
      submissionId: formData.get("submissionId"),
      durationMinutes: nullableNumber(formData.get("durationMinutes")),
    });

  const draft = createPublishableRideDraftSchema({ now }).safeParse(readRideDraftFromFormData(formData, carIdOverride));

  return { draft, metadata };
}

export function issuesByPath(issues: z.core.$ZodIssue[]) {
  const errors: Record<string, string[]> = {};

  for (const issue of issues) {
    const path = issue.path.join(".") || "form";
    errors[path] ??= [];
    errors[path].push(issue.message);
  }

  return errors;
}

/** Keep validation notices stable so a language switch can retranslate existing errors. */
export function issueMessageKeys(issues: z.core.$ZodIssue[]) {
  const errors: Record<string, string[]> = {};
  for (const issue of issues) {
    const path = issue.path.join(".") || "form";
    const key =
      path.startsWith("origin") || path.startsWith("destination")
        ? "validation.city"
        : path === "departureAt"
          ? "validation.departure"
          : path.endsWith("seatsTotal")
            ? "validation.seats"
            : path === "pricePerSeatMkd"
              ? "validation.price"
              : path === "distanceKm"
                ? "validation.distance"
                : path === "durationMinutes"
                  ? "validation.duration"
                  : path.endsWith("consumptionL100Km")
                    ? "validation.consumption"
                    : path.endsWith("plateLast3")
                      ? "validation.plate"
                      : path === "notes"
                        ? "validation.notes"
                        : /car|make|model|fuel|color|mode/i.test(path)
                          ? "validation.car"
                          : "validation.generic";
    (errors[path] ??= []).push(key);
  }
  return errors;
}
