import { t } from "@/i18n";
import { toast } from "@/kit";
import { Issue } from "@/sound/issue";

const unknown = new Issue("That did not work.", {}, "Try again, or open another file.");

/** Says what went wrong, and what to do about it. */
export function tell(cause: unknown, otherwise: Issue = unknown): void {
  const issue = cause instanceof Issue ? cause : otherwise;
  toast.error(t(issue.text, issue.values), { id: "issue", ...(issue.advice ? { description: t(issue.advice) } : {}) });
}
