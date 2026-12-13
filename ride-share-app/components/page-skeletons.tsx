"use client";
import { useI18n } from "@/lib/i18n/provider";
import type { MessageKey } from "@/lib/i18n/messages/en";
import type { ReactNode } from "react";

// Route-level loading states. They mirror each page's container and card layout so content
// swaps in without a jump, and never paint their own background (the body gradient shows through).

export function Bone({ className = "" }: { className?: string }) {
  return <div className={`skeleton ${className}`} />;
}

function SkeletonMain({ label, className, bodyClassName, children }: { label: Extract<MessageKey, `loading.${string}`>; className: string; bodyClassName?: string; children: ReactNode }) {
  const { t } = useI18n();
  // w-full: <main> sits directly in the flex-column body, where mx-auto alone would shrink it to its content.
  return (
    <main id="main-content" aria-busy="true" className={`w-full ${className}`}>
      <p role="status" className="sr-only">
        {t(label)}
      </p>
      <div aria-hidden="true" className={bodyClassName}>
        {children}
      </div>
    </main>
  );
}

function Heading({ subtitle = true }: { subtitle?: boolean }) {
  return (
    <>
      <Bone className="h-12 w-72 max-w-full rounded-xl sm:h-14" />
      {subtitle ? <Bone className="mt-4 h-5 w-96 max-w-full" /> : null}
    </>
  );
}

export function RideCardSkeleton() {
  return (
    <div className="surface-card p-5 sm:p-6">
      <div className="flex items-center gap-3">
        <Bone className="size-12 rounded-full sm:size-14" />
        <div className="flex-1">
          <Bone className="h-4 w-40" />
          <Bone className="mt-2 h-3 w-28" />
        </div>
      </div>
      <div className="mt-6 flex justify-between">
        <Bone className="h-4 w-36" />
        <Bone className="h-7 w-24" />
      </div>
      <Bone className="mt-5 h-32 rounded-2xl" />
      <div className="mt-5 flex items-end justify-between border-t border-slate-100 pt-4">
        <Bone className="h-9 w-28" />
        <Bone className="h-[52px] w-36 rounded-[.9rem]" />
      </div>
    </div>
  );
}

export function RideFeedSkeleton() {
  const { t } = useI18n();
  return (
    <SkeletonMain label="loading.rides" className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:py-14">
      <h1 className="page-heading">{t("discovery.title")}</h1>
      <Bone className="mt-10 h-5 w-64" />
      <div className="mt-4 flex gap-4">
        <Bone className="h-[52px] flex-1 rounded-xl" />
        <Bone className="h-[52px] w-28 rounded-[.9rem]" />
      </div>
      <Bone className="mt-6 h-16 rounded-[1.25rem]" />
      <Bone className="mt-8 h-7 w-48" />
      <Bone className="mt-2 h-4 w-56" />
      <div className="mt-7 grid gap-7 lg:grid-cols-2">
        {[0, 1, 2, 3].map(card => (
          <RideCardSkeleton key={card} />
        ))}
      </div>
    </SkeletonMain>
  );
}

export function RideDetailSkeleton() {
  return (
    <SkeletonMain label="loading.ride" className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <div className="flex h-6 items-center">
        <Bone className="h-4 w-28" />
      </div>
      <div className="mt-5 grid gap-6 lg:grid-cols-[1fr_350px]">
        <div className="surface-card min-w-0 self-start overflow-hidden">
          <div className="p-6 sm:p-8">
            <div className="flex items-center justify-between gap-3">
              <Bone className="h-4 w-48 max-w-[65%]" />
              <Bone className="h-6 w-20 rounded-full" />
            </div>
            <Bone className="mt-4 h-[30px] w-2/3 sm:h-9" />
          </div>
          <div className="space-y-4 px-6 pb-6 sm:px-8 sm:pb-8">
            {["w-36", "w-44"].map(width => (
              <div key={width} className="flex items-center gap-3">
                <Bone className="h-4 w-12" />
                <Bone className="size-3 rounded-full" />
                <Bone className={`h-5 ${width} max-w-[60%]`} />
              </div>
            ))}
          </div>
          <div className="flex items-center justify-between gap-5 bg-slate-50 px-6 py-5 sm:px-8">
            <Bone className="h-8 w-32" />
            <Bone className="h-8 w-24" />
          </div>
          <div className="space-y-6 p-6 sm:p-8">
            <div>
              <Bone className="h-4 w-24" />
              <div className="mt-2 flex gap-2">
                <Bone className="h-6 w-20 rounded-full" />
                <Bone className="h-6 w-24 rounded-full" />
              </div>
            </div>
            <div>
              <Bone className="h-4 w-24" />
              <Bone className="mt-2 h-4 w-4/5" />
            </div>
          </div>
        </div>
        <div className="space-y-5">
          <div className="surface-card p-6">
            <div className="flex items-center gap-4">
              <Bone className="size-16 shrink-0 rounded-full" />
              <div className="min-w-0 space-y-2">
                <Bone className="h-5 w-36 max-w-full" />
                <Bone className="h-4 w-28 max-w-full" />
                <Bone className="h-5 w-20 rounded-full" />
              </div>
            </div>
            <Bone className="mt-4 h-4 w-16" />
            <div className="mt-4 border-t border-slate-100 pt-4">
              <Bone className="h-4 w-36" />
              <Bone className="mt-2 h-4 w-28" />
              <div className="mt-4 flex h-11 items-center">
                <Bone className="h-4 w-32" />
              </div>
            </div>
          </div>
          <div className="surface-card p-5">
            <Bone className="h-6 w-32" />
            <Bone className="mt-4 h-4 w-24" />
            <Bone className="mt-1.5 h-24 rounded-xl" />
            <Bone className="mt-4 h-4 w-4/5" />
            <Bone className="mt-4 h-[52px] rounded-[.9rem]" />
          </div>
        </div>
      </div>
    </SkeletonMain>
  );
}

export function FormPageSkeleton({ width = "max-w-4xl", fields = 6, title, subtitle, backLink = true }: { width?: string; fields?: number; title?: string; subtitle?: string; backLink?: boolean }) {
  return (
    <SkeletonMain label="loading.form" className="px-4 py-10 sm:px-6">
      <div className={`mx-auto ${width}`}>
        {backLink ? <Bone className="mb-8 h-4 w-24" /> : null}
        <div>
          {title ? (
            <>
              <h1 className="page-heading">{title}</h1>
              {subtitle ? <p className="mt-3 max-w-2xl text-slate-600">{subtitle}</p> : null}
            </>
          ) : (
            <Heading />
          )}
        </div>
        <div className="surface-card mt-8 p-5 sm:p-8">
          {Array.from({ length: fields }, (_, index) => (
            <div key={index} className={index ? "mt-6" : ""}>
              <Bone className="h-4 w-32" />
              <Bone className="mt-2 h-[52px] rounded-[.9rem]" />
            </div>
          ))}
          <Bone className="mt-8 h-[52px] w-44 rounded-[.9rem]" />
        </div>
      </div>
    </SkeletonMain>
  );
}

export function OnboardingSkeleton() {
  return (
    <SkeletonMain label="loading.form" className="mx-auto max-w-5xl px-4 py-8 sm:px-6" bodyClassName="grid gap-8 lg:grid-cols-[0.7fr_1.3fr] lg:gap-14">
      <div>
        <Bone className="mt-4 h-9 w-64 max-w-full" />
        <Bone className="mt-5 h-5 w-full max-w-md" />
        <Bone className="mt-2 h-5 w-4/5" />
        <div className="mt-7 flex flex-wrap gap-4 lg:flex-col lg:gap-5">
          {["w-24", "w-28"].map(width => (
            <div key={width} className="flex items-center gap-3">
              <Bone className="size-7 rounded-full" />
              <Bone className={`h-4 ${width}`} />
            </div>
          ))}
        </div>
        <div className="mt-8 hidden lg:block">
          <Bone className="h-4 w-full" />
          <Bone className="mt-2 h-4 w-4/5" />
        </div>
      </div>
      <div className="surface-card min-w-0 p-6 sm:p-8">
        <Bone className="h-8 w-64 max-w-full" />
        <Bone className="mt-2 h-5 w-4/5" />
        <div className="mt-7 space-y-6">
          <div className="flex flex-col gap-4 rounded-2xl bg-slate-50 p-4 sm:flex-row sm:items-center">
            <Bone className="size-20 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1">
              <Bone className="h-5 w-24" />
              <Bone className="mt-2 h-4 w-4/5" />
              <Bone className="mt-3 h-11 w-32" />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <FieldSkeleton />
            <FieldSkeleton />
          </div>
          <FieldSkeleton />
          <FieldSkeleton />
          <div>
            <Bone className="h-5 w-24" />
            <Bone className="mt-2 h-24 rounded-xl" />
          </div>
          <div className="border-t border-slate-100 pt-6">
            <Bone className="h-7 w-40" />
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              {[0, 1, 2, 3].map(field => (
                <FieldSkeleton key={field} />
              ))}
            </div>
          </div>
          <FieldSkeleton />
          <Bone className="h-[52px] rounded-[.9rem]" />
        </div>
      </div>
    </SkeletonMain>
  );
}

export function ProfileSkeleton() {
  return (
    <SkeletonMain label="loading.profile" className="px-5 py-8 sm:py-12">
      <div className="mx-auto max-w-4xl">
        <div className="flex h-11 items-center">
          <Bone className="h-4 w-28" />
        </div>
        <div className="surface-card mt-16">
          <div className="px-5 pb-5 sm:px-6 sm:pb-6">
            <div className="flex justify-center">
              <Bone className="-mt-14 size-28 rounded-full ring-[6px] ring-white sm:-mt-16 sm:size-32" />
            </div>
            <Bone className="mx-auto mt-4 h-9 w-64 max-w-full sm:h-10" />
            <Bone className="mx-auto mt-2 h-[26px] w-48 max-w-full" />
            <div className="mt-4 grid grid-cols-2 overflow-hidden rounded-2xl bg-brand-50">
              {["w-24", "w-20"].map(width => (
                <div key={width} className="p-4">
                  <Bone className={`mx-auto h-4 ${width} max-w-full`} />
                  <Bone className="mx-auto mt-1 h-7 w-12" />
                </div>
              ))}
            </div>
            <div className="mt-5 grid gap-5 border-t border-slate-200 pt-5">
              <div>
                <Bone className="h-7 w-20" />
                <Bone className="mt-2 h-4 w-full" />
                <Bone className="mt-2 h-4 w-4/5" />
              </div>
              <div>
                <Bone className="h-7 w-28" />
                <div className="mt-3 flex items-center gap-3">
                  <Bone className="size-9 rounded-full" />
                  <Bone className="h-4 w-40" />
                </div>
              </div>
              <div>
                <Bone className="h-7 w-24" />
                <Bone className="mt-2 h-4 w-40" />
              </div>
            </div>
          </div>
        </div>
        <div className="mx-auto mt-6 flex max-w-2xl items-center gap-3">
          <Bone className="size-9 shrink-0 rounded-full" />
          <Bone className="h-4 w-4/5" />
        </div>
      </div>
    </SkeletonMain>
  );
}

export function ChatSkeleton() {
  return (
    <SkeletonMain
      label="loading.chat"
      bodyClassName="flex min-h-0 flex-1 flex-col"
      className="mx-auto flex h-[calc(100svh-var(--header-h))] min-h-[32rem] w-full max-w-6xl flex-col px-3 pb-3 pt-4 sm:px-6 sm:pb-6"
    >
      <div className="flex min-h-0 flex-1 flex-col gap-3 lg:grid lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-5">
        <div className="surface-card flex shrink-0 flex-col gap-3 p-4 lg:order-last lg:gap-5 lg:p-5">
          <Bone className="h-4 w-32" />
          <div className="flex gap-2 lg:flex-col">
            <Bone className="h-10 w-40 rounded-full lg:w-full lg:rounded-xl" />
            <Bone className="h-10 w-40 rounded-full lg:w-full lg:rounded-xl" />
          </div>
          <Bone className="h-4 w-48" />
        </div>
        <div className="surface-card flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="border-b border-slate-100 px-5 py-4">
            <Bone className="h-6 w-32" />
          </div>
          <div className="flex-1 space-y-3 p-5">
            {["w-3/5", "ml-auto w-2/5", "w-2/3", "ml-auto w-1/3"].map(width => (
              <Bone key={width} className={`h-14 rounded-2xl ${width}`} />
            ))}
          </div>
          <div className="flex gap-2 border-t border-slate-100 p-4">
            <Bone className="h-[52px] flex-1 rounded-[.9rem]" />
            <Bone className="h-[52px] w-36 rounded-[.9rem]" />
          </div>
        </div>
      </div>
    </SkeletonMain>
  );
}
export function SplitCardSkeleton({ label }: { label: Extract<MessageKey, `loading.${string}`> }) {
  return (
    <SkeletonMain label={label} className="mx-auto grid max-w-5xl gap-10 px-4 py-8 sm:px-6 sm:py-14 lg:grid-cols-[1fr_1.05fr] lg:items-center lg:gap-16">
      <div>
        <Bone className="h-4 w-36" />
        <Bone className="mt-4 h-12 w-full max-w-sm" />
        <Bone className="mt-3 h-12 w-3/4 max-w-xs" />
      </div>
      <div className="surface-card p-6 sm:p-9">
        <Bone className="h-12 rounded-full" />
        <Bone className="mt-7 h-8 w-56" />
        <Bone className="mt-4 h-4 w-full" />
        <Bone className="mt-8 h-[52px] rounded-[.9rem]" />
        <Bone className="mt-4 h-[52px] rounded-[.9rem]" />
      </div>
    </SkeletonMain>
  );
}

export function ItinerarySkeleton() {
  return (
    <SkeletonMain label="loading.itinerary" className="mx-auto w-full max-w-xl px-4 py-12">
      <Bone className="h-9 w-64" />
      <Bone className="mt-3 h-4 w-full" />
      <div className="surface-card mt-6 p-6">
        <Bone className="h-7 w-48" />
        <Bone className="mt-5 h-4 w-40" />
        <Bone className="mt-2 h-4 w-56" />
        <Bone className="mt-5 h-12 w-48" />
      </div>
    </SkeletonMain>
  );
}

function FieldSkeleton({ label = "w-24", className = "", children }: { label?: string; className?: string; children?: ReactNode }) {
  return (
    <div className={className}>
      <Bone className={`h-5 ${label}`} />
      <Bone className="mt-2 h-[59px] rounded-xl" />
      {children}
    </div>
  );
}

function CollapsedSectionSkeleton({ width, className = "mt-5" }: { width: string; className?: string }) {
  return (
    <div className={`flex h-[53px] items-center border-t border-slate-100 ${className}`}>
      <Bone className={`h-5 ${width}`} />
    </div>
  );
}

/**
 * Mirrors app/rides/new for a driver with one saved car: heading, the AI description box with the
 * import prompt, then the ride form. Heights match the rendered page so content swaps in without a jump.
 */
export function OfferRideSkeleton({ heading }: { heading: ReactNode }) {
  return (
    <SkeletonMain label="loading.offer" className="px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-4xl">
        {heading}
        <div className="surface-card mt-8 p-4 sm:p-6">
          <div className="rounded-xl bg-slate-50 p-4">
            <Bone className="h-[23px] w-44" />
            <Bone className="mt-2 h-[84px] rounded-[.9rem]" />
            <div className="mt-[15px] flex items-center justify-between gap-2">
              <Bone className="h-4 w-72 max-w-[60%]" />
              <Bone className="h-11 w-24 rounded-[.9rem]" />
            </div>
            <Bone className="mt-3 h-[118px] rounded-xl sm:h-[70px]" />
          </div>
          <div className="mt-[67px]">
            <Bone className="h-[38px] w-32" />
            <div className="mt-[17px] grid gap-4 sm:grid-cols-2">
              <FieldSkeleton label="w-12" />
              <FieldSkeleton label="w-8" />
            </div>
            <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
              <FieldSkeleton className="col-span-2" label="w-20" />
              <FieldSkeleton label="w-28" />
              <FieldSkeleton label="w-32">
                <Bone className="mt-1 h-[39px]" />
              </FieldSkeleton>
            </div>
            <Bone className="mt-4 h-[19px] w-56" />
            <CollapsedSectionSkeleton className="mt-4" width="w-64" />
          </div>
          <div className="mt-5 flex h-[133px] flex-col justify-center gap-3 rounded-2xl border border-slate-200 p-4 sm:p-5">
            <Bone className="h-8 w-28" />
            <div className="flex items-center justify-between">
              <div>
                <Bone className="h-5 w-36" />
                <Bone className="mt-2 h-4 w-48" />
              </div>
              <Bone className="h-9 w-20 rounded-lg" />
            </div>
          </div>
          {["w-64", "w-28", "w-52"].map(width => (
            <CollapsedSectionSkeleton key={width} width={width} />
          ))}
          <div className="mt-5 flex flex-col-reverse gap-3 border-t border-slate-200 pt-6 sm:flex-row sm:justify-end">
            <Bone className="h-4 w-44 sm:mr-auto sm:self-center" />
            <Bone className="h-[52px] rounded-[.9rem] sm:w-32" />
            <Bone className="h-[52px] rounded-[.9rem] sm:w-36" />
          </div>
        </div>
      </div>
    </SkeletonMain>
  );
}
