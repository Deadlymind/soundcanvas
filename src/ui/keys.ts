"use client";
// Who gets a key when a part of the page has the focus: that part, or the shortcuts of the page.
import type { KeyboardEvent } from "react";
import { runCommand } from "@/kit";

/** The arrow keys belong to a slider or a choice that has the focus. */
export function keepArrows(event: KeyboardEvent): void {
  if (/^(Arrow|Home$|End$|Page)/.test(event.key)) event.stopPropagation();
}

/**
 * A choice that is made has no use for the space bar. So the bar taps or plays from there as
 * everywhere else: click on a show, press the bar, listen.
 */
export function choiceKeys(event: KeyboardEvent<HTMLInputElement>): void {
  keepArrows(event);
  const { checked } = event.currentTarget;
  if (event.key !== " " || !checked || event.currentTarget.closest("dialog")) return;
  event.preventDefault();
  if (event.repeat) return;
  // There is only one of them at a time.
  runCommand("tap");
  runCommand("play");
}
