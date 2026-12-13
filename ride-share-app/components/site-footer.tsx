"use client";

import Link from "next/link";
import { Brand } from "@/components/brand";
import { useI18n } from "@/lib/i18n/provider";

/** Global footer. It lives in the root layout so every page ends the same way. */
export function SiteFooter({ year }: { year: number }) {
  const { t } = useI18n();
  return (
    <footer className="mt-auto border-t border-white/10 bg-[#0f1511]">
      <div className="mx-auto flex max-w-6xl flex-col gap-6 px-5 py-8 text-sm text-[#a3b8aa] sm:px-10 md:flex-row md:items-center md:justify-between">
        <Brand inverse />
        <nav aria-label={t("nav.footer")} className="flex flex-wrap gap-x-6 gap-y-2">
          <Link href="/rides" className="hover:text-white">
            {t("nav.find")}
          </Link>
          <Link href="/rides/new" className="hover:text-white">
            {t("nav.offer")}
          </Link>
          <Link href="/#about" className="hover:text-white">
            {t("nav.about")}
          </Link>
        </nav>
        <p>{t("nav.copyright", { year })}</p>
      </div>
    </footer>
  );
}
