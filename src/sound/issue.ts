// A problem in words for the visitor. The text is a translation key, so an
// open message can change its language.
export class Issue extends Error {
  constructor(
    readonly text: string,
    readonly values: Record<string, string | number> = {},
    /** What to do about it. */
    readonly advice?: string,
  ) {
    super(text);
    this.name = "Issue";
  }
}
