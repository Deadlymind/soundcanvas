import { t } from "@/i18n";
import { toast } from "@/kit";
import { Issue } from "@/sound/issue";

const unknown = new Issue("That did not work.", {}, "Try again, or open another file.");

/** The problem in words. Nobody wants to read what a browser throws. */
export const issueOf = (cause: unknown, otherwise: Issue = unknown): Issue => (cause instanceof Issue ? cause : otherwise);

/** Says what went wrong, and what to do about it. */
export function tell(cause: unknown, otherwise?: Issue): void {
  const issue = issueOf(cause, otherwise);
  toast.error(t(issue.text, issue.values), { id: "issue", ...(issue.advice ? { description: t(issue.advice) } : {}) });
}
