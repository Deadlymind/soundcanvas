let known: { display: string; text: string } | undefined;

/** The page's fonts in the form a canvas wants. The last ones step in for scripts the first do not have. */
export function canvasFonts(): { display: string; text: string } {
  if (known) return known;
  const style = getComputedStyle(document.documentElement);
  const family = (name: string) => `${style.getPropertyValue(name).trim() || "Arial"}, "Loadout Script", Arial, sans-serif`;
  known = { display: family("--font-show"), text: family("--font-text") };
  return known;
}

/** Fetches the heavy letters before the first picture needs them. */
export function wakeFonts(): void {
  const { display, text } = canvasFonts();
  void Promise.all([document.fonts?.load(`800 40px ${display}`), document.fonts?.load(`500 20px ${text}`)]).catch(() => undefined);
}
