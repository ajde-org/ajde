"use client";

import { useI18n } from "@/lib/i18n/provider";
import { AiRetryNotice, useAiRecovery } from "@/components/ai-recovery";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";

import { searchQueryResultSchema } from "@/lib/ai/search-query-schema";
import { clearSearchParams, needsManualReview, searchResultParams } from "@/lib/rides/ride-filters";

export function NaturalLanguageSearch({
  currentParams,
  initialQuery,
}: {
  currentParams: string;
  initialQuery: string;
}) {
  const recovery = useAiRecovery();
  return <SearchForm key={initialQuery} {...{ currentParams, initialQuery, recovery }} />;
}

function SearchForm({ currentParams, initialQuery, recovery }: {
  currentParams: string; initialQuery: string; recovery: ReturnType<typeof useAiRecovery>;
}) {
  const { t } = useI18n();
  const router = useRouter();
  const [query, setQuery] = useState(initialQuery);
  const [error, setError] = useState<"discovery.shortQuery" | "discovery.unavailable" | "discovery.invalidResult" | "discovery.offline" | null>(null);
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const normalized = query.trim();
    if (normalized.length < 2) {
      setError("discovery.shortQuery");
      return;
    }

    const requestId = recovery.start();
    if (!requestId) return;
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/search", {
        method: "POST",
        headers: { "content-type": "application/json", "Idempotency-Key": requestId },
        body: JSON.stringify({ query: normalized }),
      });
      recovery.observe(response);
      const payload: unknown = await response.json();
      if (!response.ok) {
        if (recovery.accept(payload)) return;
        setError("discovery.unavailable");
        return;
      }

      const result = searchQueryResultSchema.safeParse(
        typeof payload === "object" && payload !== null && "result" in payload
          ? payload.result
          : null,
      );
      if (!result.success) {
        setError("discovery.invalidResult");
        return;
      }

      const params = searchResultParams(new URLSearchParams(currentParams), normalized, result.data);
      // "review" only auto-opens the prefilled form; "manual" stays reserved for Apply.
      if (needsManualReview(result.data)) params.set("review", "1");
      router.push(`/rides?${params.toString()}`);
    } catch {
      setError("discovery.offline");
    } finally {
      recovery.finish();
      setPending(false);
    }
  }

  function clearSearch() {
    setQuery("");
    setError(null);
    const params = clearSearchParams(new URLSearchParams(currentParams));
    router.push(params.size ? `/rides?${params.toString()}` : "/rides");
  }

  return (
    <section className="mt-10">
      <label className="block text-sm font-semibold text-slate-600" htmlFor="natural-search">{t("discovery.describe")}</label>
      <form className="mt-4 flex flex-col gap-4 sm:flex-row" onSubmit={submit}>
        <input
          id="natural-search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          maxLength={300}
          placeholder={t("discovery.placeholder")}
          className="min-h-[52px] min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-4 py-3 text-slate-950 outline-none focus:border-brand-600 focus:ring-2 focus:ring-brand-100"
        />
        <button
          type="submit"
          disabled={pending || recovery.blocked}
          className="btn-primary px-5 py-3 disabled:opacity-50"
        >
          {pending ? t("discovery.interpreting") : t("discovery.search")}
        </button>
        {initialQuery ? (
          <button
            type="button"
            onClick={clearSearch}
            className="rounded-xl border border-slate-200 px-4 py-3 font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-950"
          >
            {t("discovery.clear")}
          </button>
        ) : null}
      </form>
      <AiRetryNotice action="search" recovery={recovery} />
      {error ? <p role="alert" className="mt-3 rounded-xl bg-white px-4 py-3 text-sm text-brand-700">{t(error)}</p> : null}
    </section>
  );
}
