"use client";
import { t } from "@/i18n";
import { useLocale } from "@/use-locale";
import "./pages.css";

/** `retry` also fetches the page again, for a failure that came from a bad connection. */
export default function ErrorPage({ retry }: { retry: () => void }) {
  useLocale();
  return (
    <section className="read lost">
      <h1>{t("The lights went out")}</h1>
      <p className="read-lead">{t("Something in this page failed. Your saved work is still on this device.")}</p>
      <button className="button" type="button" onClick={() => retry()}>
        {t("Try again")}
      </button>
    </section>
  );
}
