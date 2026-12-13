"use client";

import { useI18n } from "@/lib/i18n/provider";
import { AiRetryNotice, useAiRecovery } from "@/components/ai-recovery";
import { type Locale } from "@/lib/i18n/config";
import { formatDateTime, formatNumber, plural } from "@/lib/i18n/format";
import { useEffect, useId, useRef, useState } from "react";
import { aiResultSchema, type AiAnswer, type AiRequest } from "@/lib/chat/ai-contract";
import { compareMessages, type Cursor } from "@/lib/chat/contract";

/** Mounted with the room/account key. Nothing is persisted or sent to other members. */
export function ChatAiPanel({ rideId, latest, onUnavailable }: { rideId: string; latest: Cursor | null; onUnavailable: () => void }) {
  const { locale, t, notice } = useI18n();
  const date = (value: string) => formatDateTime(locale, value, { dateStyle: "short", timeStyle: "short" });
  const panelId = useId();
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<AiAnswer | null>(null);
  const [answerLocale, setAnswerLocale] = useState<Locale>(locale);
  const [lastRequest, setLastRequest] = useState<AiRequest | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [answeredQuestion, setAnsweredQuestion] = useState("");
  const request = useRef<AbortController | null>(null);
  const sequence = useRef(0);
  const input = useRef<HTMLTextAreaElement>(null);
  const result = useRef<HTMLDivElement>(null);
  const panel = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLElement | null>(null);
  const focusQuestion = useRef(false);
  const recovery = useAiRecovery();

  useEffect(
    () => () => {
      sequence.current++;
      request.current?.abort();
    },
    [],
  );
  useEffect(() => {
    if (!open) return;
    const dialog = panel.current!;
    const overflow = document.body.style.overflow;
    dialog.showModal();
    document.body.style.overflow = "hidden";
    if (focusQuestion.current) input.current?.focus();
    focusQuestion.current = false;
    return () => {
      dialog.close();
      document.body.style.overflow = overflow;
      trigger.current?.focus();
    };
  }, [open]);

  useEffect(() => {
    if (!closing) return;
    // Fallback for browsers that suppress animationend (for example in a hidden tab).
    const timer = window.setTimeout(() => {
      setOpen(false);
      setClosing(false);
    }, 240);
    return () => window.clearTimeout(timer);
  }, [closing]);

  async function run(payload: AiRequest) {
    if (request.current || closing) return;
    const requestId = recovery.start();
    if (!requestId) return;
    const controller = new AbortController();
    request.current = controller;
    const current = ++sequence.current;
    const requestLocale = locale;
    setOpen(true);
    setPending(true);
    setError("");
    setAnswer(null);
    setLastRequest(payload);
    try {
      const response = await fetch("/api/chat/assist", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": requestId },
        body: JSON.stringify(payload),
        signal: controller.signal,
        cache: "no-store",
      });
      const parsed = aiResultSchema.safeParse(await response.json());
      if (controller.signal.aborted || current !== sequence.current) return;
      recovery.observe(response);
      if (!parsed.success) throw new Error("Unexpected response");
      const data = parsed.data;
      if (!data.ok) {
        if (recovery.accept(data)) return;
        if (data.code === "unavailable") {
          setAnswer(null);
          setQuestion("");
          onUnavailable();
        }
        setError(`chatAi.error.${["provider_rate_limit", "pending", "conflict"].includes(data.code) ? "provider" : data.code}`);
        return;
      }
      setAnswerLocale(requestLocale);
      setAnswer(data.value);
      setAnsweredQuestion(payload.mode === "question" ? payload.question : "");
      // Announce the response inside the active dialog.
      if (panel.current?.contains(document.activeElement)) result.current?.focus();
    } catch {
      if (!controller.signal.aborted && current === sequence.current) setError("chatAi.network");
    } finally {
      if (current === sequence.current) {
        request.current = null;
        recovery.finish();
        setPending(false);
      }
    }
  }
  function close() {
    sequence.current++;
    request.current?.abort();
    request.current = null;
    recovery.finish();
    setPending(false);
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setOpen(false);
    } else {
      setClosing(true);
    }
  }
  const stale = answer && latest && compareMessages(latest, answer.cutoff) > 0;

  return (
    <div className="min-w-0 border-t border-slate-100 px-4 py-3 sm:px-5">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className="btn-secondary min-h-9 px-3 py-2 text-sm"
          disabled={pending || recovery.blocked}
          aria-haspopup="dialog"
          onClick={event => {
            trigger.current = event.currentTarget;
            void run({ rideId, mode: "summary" });
          }}
        >
          {t("chatAi.summary")}
        </button>
        <button
          type="button"
          className="btn-secondary min-h-9 px-3 py-2 text-sm"
          aria-expanded={open}
          aria-controls={panelId}
          aria-haspopup="dialog"
          onClick={event => {
            trigger.current = event.currentTarget;
            focusQuestion.current = true;
            setOpen(true);
            if (open) input.current?.focus();
          }}
        >
          {t("chatAi.ask")}
        </button>
        <span className="text-xs text-slate-500">{t("chatAi.private")}</span>
      </div>
      {open ? (
        <dialog
          ref={panel}
          id={panelId}
          aria-label={t("chatAi.dialog")}
          aria-describedby={`${panelId}-privacy`}
          data-closing={closing || undefined}
          onAnimationEnd={event => {
            if (closing && event.target === event.currentTarget && event.animationName === "chat-ai-close") {
              setOpen(false);
              setClosing(false);
            }
          }}
          onCancel={event => {
            event.preventDefault();
            close();
          }}
          onKeyDown={event => {
            if (event.key !== "Tab") return;
            const controls = [...event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), textarea:not(:disabled), summary, a[href], [tabindex="0"]')].filter(
              element => element.getClientRects().length > 0,
            );
            const first = controls[0],
              last = controls.at(-1);
            if (event.shiftKey && (document.activeElement === first || !controls.includes(document.activeElement as HTMLElement))) {
              event.preventDefault();
              last?.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
              event.preventDefault();
              first?.focus();
            }
          }}
          onClick={event => {
            if (event.target !== event.currentTarget) return;
            const rect = event.currentTarget.getBoundingClientRect();
            if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) close();
          }}
          className="chat-ai-dialog fixed inset-0 m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-3xl overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 p-0 text-slate-950 shadow-2xl backdrop:bg-slate-950/50"
        >
          <div className="flex max-h-[90dvh] flex-col">
            <header className="flex shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white px-5 py-4 sm:px-7">
              <div>
                <h2 className="text-lg font-semibold">{t("chatAi.title")}</h2>
                <p className="mt-1 text-sm text-slate-500">{t("chatAi.onlyYou")}</p>
              </div>
              <button type="button" autoFocus onClick={close} className="btn-secondary shrink-0 px-3 py-2 text-sm" aria-label={t("chatAi.closeLabel")}>
                {t("chatAi.close")}
              </button>
            </header>
            <div className="shrink-0 border-b border-slate-200 bg-white px-5 py-3 sm:px-7">
              <button
                type="button"
                disabled={pending || closing || recovery.blocked}
                className="btn-secondary min-h-9 px-3 py-2 text-sm disabled:opacity-50"
                onClick={() => void run({ rideId, mode: "summary" })}
              >
                {t("chatAi.summary")}
              </button>
            </div>
            <div className="min-h-0 overflow-y-auto overscroll-contain p-5 sm:p-7">
              <p id={`${panelId}-privacy`} className="mb-4 text-xs leading-5 text-slate-500">
                {t("chatAi.privacy")}
              </p>
              <form
                className="rounded-xl border border-slate-200 bg-white p-3 sm:p-4"
                onSubmit={event => {
                  event.preventDefault();
                  if (question.trim()) void run({ rideId, mode: "question", question: question.trim() });
                }}
              >
                <label htmlFor={`${panelId}-question`} className="text-sm font-semibold text-slate-900">
                  {t("chatAi.question")}
                </label>
                <textarea
                  ref={input}
                  id={`${panelId}-question`}
                  value={question}
                  onChange={event => setQuestion(event.target.value)}
                  maxLength={1000}
                  rows={2}
                  className="field mt-1 w-full resize-y"
                  disabled={pending}
                  placeholder={t("chatAi.placeholder")}
                  aria-describedby={`${panelId}-hint`}
                />
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                  <p id={`${panelId}-hint`} className="text-xs text-slate-500">
                    {t("chatAi.hint", { count: formatNumber(locale, question.length) })}
                  </p>
                  <button type="submit" disabled={pending || recovery.blocked || !question.trim()} className="btn-primary min-h-9 px-4 py-2 text-sm disabled:opacity-50">
                    {t("chatAi.submit")}
                  </button>
                </div>
              </form>
              <p role="status" className="mt-2 text-sm text-slate-600">
                {pending ? t("chatAi.reading") : ""}
              </p>
              <AiRetryNotice action="chat" recovery={recovery} />
              {error || recovery.retryAt ? (
                <div className="mt-2">
                  {error ? (
                    <p role="alert" className="text-sm text-red-700">
                      {notice(error, "chatAi.error.provider")}
                    </p>
                  ) : null}
                  {lastRequest ? (
                    <button type="button" className="mt-2 text-sm font-semibold text-brand-700 underline" disabled={pending || recovery.blocked} onClick={() => void run(lastRequest)}>
                      {t("chatAi.retry")}
                    </button>
                  ) : null}
                </div>
              ) : null}
              <div ref={result} tabIndex={-1} aria-label={t("chatAi.response")} aria-live="polite" className="[overflow-wrap:anywhere] focus:outline-brand-500">
                {answer ? (
                  <div className="mt-6 space-y-4 border-t border-slate-200 pt-5">
                    {answer.mode === "question" ? (
                      <div className="ml-4 rounded-xl rounded-tr-sm border border-slate-200 bg-slate-100 px-4 py-3 sm:ml-10">
                        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t("chatAi.youAsked")}</p>
                        <p className="mt-2 whitespace-pre-wrap text-sm text-slate-900">{answeredQuestion}</p>
                      </div>
                    ) : null}
                    <div className="space-y-4 rounded-xl border border-brand-200 border-l-4 border-l-brand-500 bg-white p-4 sm:p-5">
                      <div className="flex items-center gap-2.5">
                        <span className="rounded-md bg-brand-100 px-2 py-1 text-xs font-bold text-brand-800">AI</span>
                        <h3 className="font-semibold text-slate-950">{answer.mode === "summary" ? t("chatAi.summaryTitle") : t("chatAi.answerTitle")}</h3>
                      </div>
                      {answerLocale !== locale ? (
                        <p role="status">{t("chatAi.languageChanged")}</p>
                      ) : answer.insufficientEvidence ? (
                        <p className="text-sm">{answer.mode === "question" ? t("chatAi.noAnswer") : t("chatAi.noSummary")}</p>
                      ) : (
                        <ul className="space-y-3">
                          {answer.items.map((item, index) => (
                            <li key={index}>
                              <p className="text-xs font-semibold text-brand-700">{t(`chatAi.category.${item.category}`)}</p>
                              <p className="mt-1 whitespace-pre-wrap text-sm text-slate-900">{item.text}</p>
                              <details className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
                                <summary className="cursor-pointer font-medium">{t("chatAi.sources", { count: formatNumber(locale, item.sources.length) })}</summary>
                                <ul className="mt-2 space-y-2">
                                  {item.sources.map(source => (
                                    <li key={source.id} className="rounded-lg border border-slate-200 bg-white p-2">
                                      <p className="font-semibold">
                                        {source.author} · <time dateTime={source.created_at}>{t("chatAi.time", { date: date(source.created_at) })}</time>
                                      </p>
                                      <blockquote className="mt-1 whitespace-pre-wrap">{source.body}</blockquote>
                                    </li>
                                  ))}
                                </ul>
                              </details>
                            </li>
                          ))}
                        </ul>
                      )}
                      <p className="border-t border-slate-100 pt-3 text-xs text-slate-500">
                        {t(`chatAi.basis.${plural(locale, answer.messageCount)}`, { count: formatNumber(locale, answer.messageCount), date: date(answer.cutoff.created_at) })}
                      </p>
                      {stale ? (
                        <p role="status" className="text-sm font-medium text-amber-800">
                          {t("chatAi.stale")}
                        </p>
                      ) : null}
                      <button
                        type="button"
                        className="text-sm font-semibold text-brand-700 underline"
                        disabled={pending || recovery.blocked}
                        onClick={() => void run(answer.mode === "summary" ? { rideId, mode: "summary" } : { rideId, mode: "question", question: answeredQuestion })}
                      >
                        {t("chatAi.refresh")}
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </dialog>
      ) : null}
    </div>
  );
}
