"use client";
import { t } from "@/i18n";
import { useLocale } from "@/use-locale";
import "./pages.css";

export default function ErrorPage({ reset }: { reset: () => void }) {
  useLocale();
  return (
    <section className="read lost">
      <h1>{t("The lights went out")}</h1>
      <p className="read-lead">{t("Something in this page failed. Your saved work is still on this device.")}</p>
      <button className="button" type="button" onClick={reset}>
        {t("Try again")}
      </button>
    </section>
  );
}
