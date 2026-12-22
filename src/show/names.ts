import { t } from "../i18n";
import type { ShapeName } from "../video/formats";
import type { Look, StyleName } from "./look";

/** What a show is called, in the language of the page. */
export function showName(style: StyleName): string {
  switch (style) {
    case "orbit":
      return t("Orbit");
    case "fireworks":
      return t("Fireworks");
    case "terrain":
      return t("Terrain");
    case "letters":
      return t("Letters");
    case "columns":
      return t("Columns");
    case "record":
      return t("Record");
    case "mirage":
      return t("Mirage");
    case "scope":
      return t("Scope");
  }
}

/** One sentence on what it listens to. */
export function showNote(style: StyleName): string {
  switch (style) {
    case "orbit":
      return t("Every ray is a tone. The rings are what it just played.");
    case "fireworks":
      return t("The rockets take off early, so that they burst exactly on the beat.");
    case "terrain":
      return t("The horizon is what comes next in the song.");
    case "letters":
      return t("Each letter gets heavier with its own tone, and sings your words.");
    case "columns":
      return t("Bass in the middle, treble at both ends, and lamps that mark the peaks.");
    case "record":
      return t("The rim is the whole song. The reflections open with the sound.");
    case "mirage":
      return t("Lines that shimmer like air above a hot road.");
    case "scope":
      return t("The wave itself, left and right, as an oscilloscope draws it.");
  }
}

export function wordStyleName(style: Look["words"]["style"]): string {
  switch (style) {
    case "follow":
      return t("Sing along");
    case "single":
      return t("One line at a time");
    case "roll":
      return t("Credits roll");
  }
}

export function shapeName(shape: ShapeName): string {
  switch (shape) {
    case "wide":
      return t("Wide");
    case "square":
      return t("Square");
    case "tall":
      return t("Tall");
    case "portrait":
      return t("Portrait");
  }
}
