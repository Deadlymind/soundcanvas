import { t } from "../i18n";
import { songWords } from "../sound/score";
import type { Line } from "./words";

/** The words of the sample song in the language of the page. */
export function sampleLines(): Line[] {
  const texts = [
    t("The fridge is humming in A minor"),
    t("The streetlights hum along"),
    t("Someone upstairs is learning drums"),
    t("and gets the chorus wrong"),
    t("After midnight"),
    t("every window is a stage"),
    t("After midnight"),
    t("no one acts their age"),
  ];
  return songWords.map(({ text, at, end, words }, i) => {
    const sung = texts[i] ?? text;
    // The moments of the single words only fit the words that are sung.
    return { text: sung, at, end, ...(sung === text ? { words } : {}) };
  });
}
