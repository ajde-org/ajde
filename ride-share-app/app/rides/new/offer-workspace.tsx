"use client";
import { AiRetryNotice, useAiRecovery } from "@/components/ai-recovery";

import { emptyOfferDraft, offerInterpretationSchema } from "@/lib/rides/offer-interpretation";
import { translateDraftWarning } from "@/lib/i18n/draft-warning";
import { formatNumber } from "@/lib/i18n/format";
import { useI18n } from "@/lib/i18n/provider";
import { offerRecoverySchema, validateRecoveredTab } from "@/lib/rides/offer-recovery";
import { applyOfferTrip, createOfferTab, editOfferTab, type OfferTab } from "@/lib/rides/offer-tabs";
import { type OfferValues } from "@/lib/rides/offer-values";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type FormEvent } from "react";
import { createRide, type CreateRideFormState } from "./actions";
import { OfferDistance, offerDistanceMessage, type UpdateOfferTab } from "./offer-distance";
import { RideForm, type Car, type RideFormProps } from "./ride-form";

export type OfferWorkspaceProps = Omit<RideFormProps, "values" | "onChange" | "onSubmit" | "state" | "pending" | "onCarSaved" | "onCarSaving"> & { userId: string };
const idle: CreateRideFormState = { status: "idle", message: "", fieldErrors: {} };

const subscribeHydration = () => () => {};
type Snapshot = { tabs: OfferTab[]; activeId: string; filled: boolean };
type OfferNotice =
  | "offer.restored"
  | "offer.restoreFailed"
  | "offer.draftDeleted"
  | "offer.draftsCleared"
  | "offer.draftsRestored"
  | "offer.previousRestored"
  | "offer.descriptionChanged"
  | "offer.formChanged"
  | "offer.interpretFailed"
  | "offer.filled";

/** A blank tab seeded from the page's draft, preselecting the driver's car when that is unambiguous. */
function freshTab(props: OfferWorkspaceProps, id: string) {
  const draft = !props.initialDraft.carId && !props.initialDraft.car && props.cars.length === 1 ? { ...props.initialDraft, carId: props.cars[0].id } : props.initialDraft;
  const tab = createOfferTab(draft, id);
  if (!draft.carId && !draft.car && props.cars.length > 1) tab.values.carMode = "existing";
  return tab;
}
export function OfferWorkspace(props: OfferWorkspaceProps) {
  const { t } = useI18n();
  const hydrated = useSyncExternalStore(
    subscribeHydration,
    () => true,
    () => false,
  );
  return hydrated ? <WorkspaceSession key={`${props.userId}:${props.initialDraft.importId ?? "native"}`} {...props} /> : <p role="status">{t("offer.restoring")}</p>;
}

function WorkspaceSession(props: OfferWorkspaceProps) {
  const { locale, t } = useI18n();
  const router = useRouter();
  const [cars, setCars] = useState(props.cars);
  const [savingCar, setSavingCar] = useState(false);
  const storageKey = `ride-offers:v1:${props.userId}:${props.initialDraft.importId ?? "native"}`;
  const [initial] = useState(() => {
    const fresh = { tabs: [freshTab(props, props.submissionId)], activeId: props.submissionId, text: "", filled: false, message: null as OfferNotice | null };
    try {
      const raw = sessionStorage.getItem(storageKey);
      if (!raw) return fresh;
      const recovered = offerRecoverySchema.parse(JSON.parse(raw));
      if (recovered.userId !== props.userId) throw new Error("Different account");
      return { ...recovered, tabs: recovered.tabs.map(tab => validateRecoveredTab(tab, props)), message: "offer.restored" as OfferNotice };
    } catch {
      return { ...fresh, message: "offer.restoreFailed" as OfferNotice };
    }
  });
  const [tabs, setTabs] = useState(initial.tabs);
  const [activeId, setActiveId] = useState(initial.activeId);
  const [text, setText] = useState(initial.text);
  const [undo, setUndo] = useState<Record<string, OfferTab>>({});
  const [message, setMessage] = useState(initial.message);
  const [storageMessage, setStorageMessage] = useState<"offer.savedSession" | "offer.sessionUnavailable" | null>(null);
  const [publishNotice, setPublishNotice] = useState<"draft" | "published" | null>(null);
  const [interpreting, setInterpreting] = useState(false);
  const [filled, setFilled] = useState(initial.filled);
  const [retry, setRetry] = useState(false);
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);
  const [states, setStates] = useState<Record<string, CreateRideFormState>>({});
  const [publishing, setPublishing] = useState<string[]>([]);
  const locks = useRef(new Set<string>());
  const interpretationEpoch = useRef(0);
  const recovery = useAiRecovery();
  const tabsRef = useRef(tabs);
  useLayoutEffect(() => {
    tabsRef.current = tabs;
  }, [tabs]);
  const drafts = useMemo(() => tabs.filter(item => !item.publishedId), [tabs]);
  const tab = drafts.find(item => item.id === activeId) ?? drafts[0];
  const update: UpdateOfferTab = useCallback((id, transform) => {
    setTabs(previous => previous.map(item => (item.id === id ? transform(item) : item)));
  }, []);
  useEffect(() => {
    let status: "offer.savedSession" | "offer.sessionUnavailable";
    try {
      if (!drafts.length) sessionStorage.removeItem(storageKey);
      else sessionStorage.setItem(storageKey, JSON.stringify({ version: 1, userId: props.userId, tabs: drafts, activeId: tab.id, text, filled }));
      status = "offer.savedSession";
    } catch {
      status = "offer.sessionUnavailable";
    }
    // This effect synchronizes browser storage and reports the external write result.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStorageMessage(status);
    if (!drafts.length) router.replace("/dashboard/trips?view=driver");
  }, [storageKey, props.userId, drafts, tab, text, filled, router]);

  function change(values: OfferValues) {
    if (values.originCityId !== tab.values.originCityId || values.destinationCityId !== tab.values.destinationCityId) {
      setStates(previous => {
        const state = previous[tab.id];
        if (!state || state.status !== "error") return previous;
        if (!state.fieldErrors["origin.cityId"] && !state.fieldErrors["destination.cityId"]) return previous;
        const fieldErrors = { ...state.fieldErrors };
        // City validation checks the pair, so either selection invalidates both errors.
        delete fieldErrors["origin.cityId"];
        delete fieldErrors["destination.cityId"];
        return { ...previous, [tab.id]: Object.keys(fieldErrors).length ? { ...state, fieldErrors } : idle };
      });
    }
    update(tab.id, previous => (previous.publishedId ? previous : editOfferTab(previous, values)));
  }
  function carSaved(car: Car) {
    setCars(previous => [...previous.filter(item => item.id !== car.id), car]);
    update(tab.id, previous => editOfferTab(previous, { ...previous.values, carMode: "existing", existingCarId: car.id }));
  }
  /** Removes unpublished drafts while keeping a copy so the driver can undo. */
  function replaceDrafts(next: OfferTab[], notice: OfferNotice) {
    setSnapshot({ tabs: drafts, activeId: tab.id, filled });
    setTabs(previous => [...previous.filter(item => item.publishedId), ...next]);
    setActiveId(next[0]?.id ?? "");
    setMessage(notice);
    setPublishNotice(null);
    setRetry(false);
  }
  function deleteDraft(id: string) {
    const index = drafts.findIndex(item => item.id === id);
    const remaining = drafts.filter(item => item.id !== id);
    replaceDrafts(remaining, "offer.draftDeleted");
    if (id === tab.id) setActiveId(remaining[Math.min(index, remaining.length - 1)].id);
    else setActiveId(tab.id);
  }
  function startOver() {
    interpretationEpoch.current += 1;
    replaceDrafts([freshTab(props, crypto.randomUUID())], "offer.draftsCleared");
    setFilled(false);
    setUndo({});
    descriptionRef.current?.focus();
  }
  function restoreSnapshot() {
    if (!snapshot) return;
    interpretationEpoch.current += 1;
    setTabs(previous => [...previous.filter(item => item.publishedId), ...snapshot.tabs]);
    setActiveId(snapshot.activeId);
    setFilled(snapshot.filled);
    setSnapshot(null);
    setMessage("offer.draftsRestored");
  }
  async function fill() {
    const requestId = recovery.start();
    if (!requestId) return;
    const target = tab;
    const epoch = ++interpretationEpoch.current;
    setInterpreting(true);
    setMessage(null);
    setPublishNotice(null);
    setRetry(false);
    setSnapshot(null);
    let failure: OfferNotice = "offer.interpretFailed";
    try {
      const response = await fetch("/api/rides/interpret", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": requestId },
        body: JSON.stringify({ text, mode: "create" }),
        signal: AbortSignal.timeout(25000),
      });
      recovery.observe(response);
      const body = await response.json();
      if (!response.ok && recovery.accept(body)) {
        setRetry(true);
        return;
      }
      if (!response.ok) throw new Error("Interpretation failed");
      const result = offerInterpretationSchema.parse(body);
      if (epoch !== interpretationEpoch.current) {
        failure = "offer.descriptionChanged";
        throw new Error("Description changed");
      }
      const current = tabsRef.current.find(item => item.id === target.id);
      if (!current || current.revision !== target.revision || current.publishedId || locks.current.has(target.id)) {
        failure = "offer.formChanged";
        throw new Error("Form changed");
      }
      setUndo(previous => ({ ...previous, [target.id]: current }));
      const extra = result.trips.slice(1).map(trip => applyOfferTrip(createOfferTab(emptyOfferDraft(), crypto.randomUUID()), trip));
      setTabs(previous => [...previous.map(item => (item.id === target.id && item.revision === target.revision && !item.publishedId ? applyOfferTrip(item, result.trips[0]) : item)), ...extra]);
      setFilled(true);
      setMessage("offer.filled");
    } catch {
      setMessage(failure);
      setRetry(true);
    } finally {
      recovery.finish();
      setInterpreting(false);
    }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const id = tab.id;
    if (locks.current.has(id) || tab.publishedId || savingCar) return;
    locks.current.add(id);
    const submitter = (event.nativeEvent as SubmitEvent).submitter;
    const intent = submitter instanceof HTMLButtonElement && submitter.value === "save_draft" ? "save_draft" : "publish";
    const data = new FormData(event.currentTarget);
    data.set("intent", intent);
    setPublishing(previous => [...previous, id]);
    try {
      const result = await createRide(idle, data);
      setStates(previous => ({ ...previous, [id]: result }));
      if (result.status === "success" && result.rideId) {
        interpretationEpoch.current += 1;
        setSnapshot(null);
        update(id, previous => ({ ...previous, publishedId: result.rideId!, revision: previous.revision + 1 }));
        setPublishNotice(intent === "save_draft" ? "draft" : "published");
        setMessage(null);
      }
    } catch {
      setStates(previous => ({ ...previous, [id]: { ...idle, status: "error", message: "offer.publishFailed" } }));
    } finally {
      locks.current.delete(id);
      setPublishing(previous => previous.filter(value => value !== id));
    }
  }
  function label(item: OfferTab, index: number) {
    const originCity = props.cities.find(city => String(city.id) === item.values.originCityId);
    const destinationCity = props.cities.find(city => String(city.id) === item.values.destinationCityId);
    const origin = locale === "mk" ? originCity?.name_mk : originCity?.name_en;
    const destination = locale === "mk" ? destinationCity?.name_mk : destinationCity?.name_en;
    return t("offer.tabLabel", {
      origin: origin ?? t("offer.rideNumber", { number: index + 1 }),
      destination: destination ?? t("offer.chooseDestination"),
      departure: item.values.departureLocal.replace("T", " "),
    });
  }
  if (!tab) return <p role="status">{t("offer.allSaved")}</p>;
  // Imported/checker prose describes an earlier snapshot. The route lookup owns
  // distance in this form, so only its current result can describe the estimate.
  const warnings = tab.warnings.filter(warning => warning.field !== "distanceKm");
  const distance = Number(tab.values.distanceKm);
  const hasRoutingEstimate = tab.distanceMode === "resolved" && Number.isFinite(distance) && distance > 0;
  return (
    <div className="space-y-5">
      {drafts.map(item => (
        <OfferDistance
          key={item.id}
          tab={item}
          origin={props.cities.find(city => String(city.id) === item.values.originCityId)?.name_en}
          destination={props.cities.find(city => String(city.id) === item.values.destinationCityId)?.name_en}
          update={update}
        />
      ))}
      <div className="rounded-xl bg-slate-50 p-4">
        <div className="flex items-center gap-2">
          <label htmlFor="offer-description" className="text-sm font-semibold text-slate-900">
            {t("offer.describe")}
          </label>
          <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2 py-0.5 text-[.6875rem] font-semibold text-brand-700" aria-hidden="true">
            <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 2l1.9 5.6L19.5 9.5l-5.6 1.9L12 17l-1.9-5.6L4.5 9.5l5.6-1.9L12 2zM19 14l.9 2.6 2.6.9-2.6.9L19 21l-.9-2.6-2.6-.9 2.6-.9L19 14z" />
            </svg>
            AI
          </span>
        </div>
        <textarea
          id="offer-description"
          ref={descriptionRef}
          rows={2}
          className="field mt-2 resize-y bg-white font-normal"
          maxLength={6000}
          placeholder={t("offer.placeholder")}
          aria-describedby="offer-description-hint"
          value={text}
          onChange={event => {
            setText(event.target.value);
            interpretationEpoch.current += 1;
          }}
        />
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <p id="offer-description-hint" className="text-[.8125rem] text-slate-500">
            {filled ? t("offer.reviewBeforePublish") : t("offer.describeHint")}
          </p>
          {filled ? (
            <button className="btn-secondary min-h-11 px-3 py-2 text-[.8125rem] disabled:opacity-50" type="button" disabled={savingCar || interpreting || publishing.length > 0} onClick={startOver}>
              {t("offer.startOver")}
            </button>
          ) : (
            <button
              className="btn-secondary min-h-11 px-3 py-2 text-[.8125rem] disabled:opacity-50"
              type="button"
              disabled={savingCar || interpreting || recovery.blocked || !text.trim() || publishing.length > 0}
              onClick={() => {
                void fill();
              }}
            >
              {interpreting ? t("offer.filling") : t("offer.fill")}
            </button>
          )}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-xl border border-brand-200 bg-white p-3 sm:flex-nowrap">
          <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-50 text-brand-700" aria-hidden="true">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3v12" />
              <path d="m7 10 5 5 5-5" />
              <path d="M5 21h14" />
            </svg>
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-slate-900">{t("offer.importTitle")}</p>
            <p className="text-[.8125rem] text-slate-500">{t("offer.importHint")}</p>
          </div>
          <Link href="/rides/import" className="btn-secondary min-h-11 w-full border-brand-200 px-4 py-2 text-[.8125rem] text-brand-800 hover:bg-brand-50 sm:w-auto">
            {t("offer.importLink")}
          </Link>
        </div>
      </div>
      <AiRetryNotice action="formFill" recovery={recovery} />
      {message && (
        <p role="status">
          {t(message)}
          {snapshot && (
            <>
              {" "}
              <button type="button" className="font-semibold underline" onClick={restoreSnapshot}>
                {t("offer.undo")}
              </button>
            </>
          )}
        </p>
      )}
      {publishNotice && <p role="status">{t(publishNotice === "draft" ? "offer.savedContinue" : "offer.publishedContinue")}</p>}
      {retry && (
        <button
          type="button"
          className="btn-secondary"
          disabled={savingCar || interpreting || recovery.blocked || publishing.length > 0 || Boolean(tab.publishedId)}
          onClick={() => {
            void fill();
          }}
        >
          {t("offer.retry")}
        </button>
      )}
      <div role="tablist" aria-label={t("offer.draftTabs")} className={drafts.length === 1 ? "sr-only" : "flex flex-wrap gap-2"}>
        {drafts.map((item, index) => (
          <div
            key={item.id}
            role="presentation"
            className={`inline-flex min-w-0 max-w-full items-center rounded-full border ${item.id === tab.id ? "bg-brand-600 border-brand-600 text-white" : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"}`}
          >
            <button
              type="button"
              role="tab"
              id={`tab-${item.id}`}
              aria-controls={`panel-${item.id}`}
              aria-selected={item.id === tab.id}
              tabIndex={drafts.length > 1 && item.id === tab.id ? 0 : -1}
              disabled={savingCar}
              className={`min-w-0 rounded-full py-2 text-left text-sm font-semibold break-words ${drafts.length > 1 ? "pl-4 pr-1" : "px-4"}`}
              onClick={() => setActiveId(item.id)}
              onKeyDown={event => {
                const next =
                  event.key === "ArrowRight"
                    ? (index + 1) % drafts.length
                    : event.key === "ArrowLeft"
                      ? (index + drafts.length - 1) % drafts.length
                      : event.key === "Home"
                        ? 0
                        : event.key === "End"
                          ? drafts.length - 1
                          : -1;
                if (next >= 0) {
                  event.preventDefault();
                  setActiveId(drafts[next].id);
                  document.getElementById(`tab-${drafts[next].id}`)?.focus();
                }
              }}
            >
              {label(item, index)}
            </button>
            {drafts.length > 1 && (
              <button
                type="button"
                aria-label={t("offer.deleteDraft", { label: label(item, index) })}
                title={t("offer.deleteDraftTitle")}
                disabled={savingCar || publishing.includes(item.id)}
                onClick={() => deleteDraft(item.id)}
                className={`mr-1.5 grid size-8 min-h-0 shrink-0 place-items-center rounded-full disabled:opacity-40 ${item.id === tab.id ? "hover:bg-white/20" : "hover:bg-slate-200"}`}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true">
                  <path d="M6 6l12 12M18 6 6 18" />
                </svg>
              </button>
            )}
          </div>
        ))}
      </div>
      <section role="tabpanel" id={`panel-${tab.id}`} aria-labelledby={`tab-${tab.id}`}>
        {undo[tab.id] && (
          <button
            type="button"
            className="btn-secondary mb-4"
            disabled={savingCar || publishing.includes(tab.id)}
            onClick={() => {
              const previous = undo[tab.id];
              update(tab.id, current => (current.publishedId ? current : { ...previous, revision: current.revision + 1, distanceEpoch: current.distanceEpoch + 1 }));
              setUndo(current => {
                const next = { ...current };
                delete next[tab.id];
                return next;
              });
              setMessage("offer.previousRestored");
            }}
          >
            {t("offer.undoFill")}
          </button>
        )}
        {(warnings.length > 0 || hasRoutingEstimate) && (
          <div role="status" className="mb-4 rounded-xl bg-amber-50 p-3">
            <p>{t("offer.reviewDetails")}</p>
            <ul>
              {warnings.map((warning, i) => (
                <li key={i}>{translateDraftWarning(warning, locale, t)}</li>
              ))}
              {hasRoutingEstimate ? <li>{t("warning.routingEstimate", { distance: formatNumber(locale, distance) })}</li> : null}
            </ul>
          </div>
        )}
        {tab.distanceMessage && (
          <p role="status" className="mb-3">
            {offerDistanceMessage(tab.distanceMessage, t)}{" "}
            {(tab.distanceMode === "error" || tab.distanceMessage === "offer.distanceUnavailable" || tab.distanceMessage.startsWith("Arrival estimate unavailable")) && (
              <button
                type="button"
                className="underline"
                onClick={() => update(tab.id, previous => ({ ...previous, distanceMode: previous.distanceMode === "manual" ? "manual" : "auto", distanceEpoch: previous.distanceEpoch + 1 }))}
              >
                {t("offer.retryDistance")}
              </button>
            )}
          </p>
        )}
        <fieldset disabled={savingCar || publishing.includes(tab.id)} className="min-w-0">
          <RideForm
            {...props}
            cars={cars}
            onCarSaved={carSaved}
            onCarSaving={setSavingCar}
            key={tab.id}
            submissionId={tab.id}
            initialDraft={{ ...emptyOfferDraft(), source: tab.source, importId: tab.importId }}
            estimatedDurationMinutes={tab.estimatedDurationMinutes ?? null}
            isImportedDraft={tab.source === "imported"}
            values={tab.values}
            onChange={change}
            onSubmit={submit}
            pending={publishing.includes(tab.id)}
            state={states[tab.id] ?? idle}
          />
        </fieldset>
      </section>
      {storageMessage && (
        <p role="status" className="text-[.75rem] text-slate-500">
          {t(storageMessage)}
        </p>
      )}
      <p className="text-xs text-slate-500">
        <a href="https://project-osrm.org/" className="underline">
          {t("offer.routingCredit")}
        </a>{" "}
        <a href="https://www.openstreetmap.org/copyright" className="underline">
          {t("offer.mapCredit")}
        </a>{" "}
        <a href="https://www.openstreetmap.org/fixthemap" className="underline">
          {t("offer.fixMap")}
        </a>
        . {t("offer.estimateCaveat")}
      </p>
    </div>
  );
}
