"use client";

import { useI18n } from "@/lib/i18n/provider";
import type { StaticMessageKey } from "@/lib/i18n/translate";
import { useState, type ComponentProps } from "react";
import { drivingPrompts, travelDescriptors, type Personality, type PromptId } from "@/lib/profiles/personality";

const fieldClass = "w-full rounded-2xl border border-slate-300 bg-white px-4 py-3 text-sm outline-none focus:border-emerald-600 focus:ring-4 focus:ring-emerald-100";

function PersonalitySelect(props: ComponentProps<"select">) {
  return (
    <span className="relative mt-2 block">
      <select {...props} className={`${fieldClass} appearance-none truncate pr-10 font-normal forced-colors:appearance-auto`} />
      <span aria-hidden="true" className="pointer-events-none absolute right-4 top-1/2 size-2 -translate-y-2/3 rotate-45 border-r-2 border-b-2 border-slate-500 forced-colors:hidden" />
    </span>
  );
}

export function PersonalityFields({ initial, promptsEnabled = false }: { initial: Personality; promptsEnabled?: boolean }) {
  const { t } = useI18n();
  const [prompts, setPrompts] = useState(initial.prompts);
  return (
    <>
      <fieldset className="border-t border-slate-100 pt-6">
        <legend className="font-display text-xl font-bold">{t("driverProfile.preferences")}</legend>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {travelDescriptors.map(descriptor => (
            <label key={descriptor.key} className="block min-w-0 text-sm font-semibold text-slate-800">
              {t(`driverProfile.editor.${descriptor.key}`)}
              <PersonalitySelect name={descriptor.key} defaultValue={descriptor.key === "conversation" && initial.conversation === "warm_up" ? "" : (initial[descriptor.key] ?? "")}>
                <option value="">{t("driverProfile.editor.omit")}</option>
                {descriptor.options
                  .filter(option => option.value !== "warm_up")
                  .map(option => (
                    <option key={option.value} value={option.value}>
                      {t(`driverProfile.${descriptor.key}.${option.value}` as StaticMessageKey)}
                    </option>
                  ))}
              </PersonalitySelect>
            </label>
          ))}
        </div>
      </fieldset>
      {promptsEnabled ? (
        <fieldset className="border-t border-slate-100 pt-6">
          <legend className="font-display text-xl font-bold">{t("driverProfile.editor.moreYou")}</legend>
          <p className="mt-2 text-sm leading-6 text-slate-500">{t("driverProfile.editor.promptHelp")}</p>
          <input type="hidden" name="prompts" value={JSON.stringify(prompts)} />
          <div className="mt-4 space-y-4">
            {prompts.map((prompt, index) => (
              <div key={index} className="rounded-2xl border border-brand-100 bg-brand-50/50 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-brand-700">{t("driverProfile.editor.promptNumber", { number: index + 1 })}</span>
                  <button
                    type="button"
                    onClick={() => setPrompts(prompts.filter((_, i) => i !== index))}
                    aria-label={t("driverProfile.editor.removePrompt", { number: index + 1 })}
                    className="min-h-11 px-2 text-sm font-semibold text-slate-600 hover:text-slate-950"
                  >
                    {t("driverProfile.editor.remove")}
                  </button>
                </div>
                <label className="block text-sm font-semibold">
                  {t("driverProfile.editor.choose")}
                  <PersonalitySelect value={prompt.id} onChange={event => setPrompts(prompts.map((item, i) => (i === index ? { ...item, id: event.target.value as PromptId } : item)))}>
                    {(Object.keys(drivingPrompts) as PromptId[]).map(id => (
                      <option key={id} value={id} disabled={prompts.some((item, i) => i !== index && item.id === id)}>
                        {t(`driverProfile.prompt.${id}`)}
                      </option>
                    ))}
                  </PersonalitySelect>
                </label>
                <label className="mt-4 block text-sm font-semibold">
                  {t("driverProfile.editor.answer")}
                  <textarea
                    value={prompt.answer}
                    onChange={event => setPrompts(prompts.map((item, i) => (i === index ? { ...item, answer: event.target.value } : item)))}
                    required
                    maxLength={180}
                    rows={3}
                    placeholder={t("driverProfile.editor.placeholder")}
                    className={`${fieldClass} mt-2 resize-y`}
                  />
                </label>
                <p className="mt-1 text-right text-xs text-slate-500">{prompt.answer.length}/180</p>
              </div>
            ))}
          </div>
          {prompts.length < 3 ? (
            <button
              type="button"
              className="btn-secondary mt-4"
              onClick={() => {
                const id = (Object.keys(drivingPrompts) as PromptId[]).find(id => !prompts.some(prompt => prompt.id === id))!;
                setPrompts([...prompts, { id, answer: "" }]);
              }}
            >
              {t("driverProfile.editor.add")}
            </button>
          ) : null}
        </fieldset>
      ) : null}
    </>
  );
}
