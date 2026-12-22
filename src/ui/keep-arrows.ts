import type { KeyboardEvent } from "react";

/** The arrow keys belong to a slider or a choice that has the focus, not to the shortcuts of the page. */
export function keepArrows(event: KeyboardEvent): void {
  if (/^(Arrow|Home$|End$|Page)/.test(event.key)) event.stopPropagation();
}
