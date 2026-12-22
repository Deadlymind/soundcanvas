"use client";
import { useState } from "react";
import { t } from "@/i18n";
import { removeKey, toast } from "@/kit";
import { exportKey, storedKeys } from "@/studio/project";
import { clearShelf } from "@/studio/shelf";
import { useLocale } from "@/use-locale";

/** Deletes what the editor keeps on this device: the song, the picture, the words and the settings. */
export function ForgetWork() {
  useLocale();
  const [done, setDone] = useState(false);
  const clear = async () => {
    try {
      for (const key of storedKeys) await removeKey(key);
      clearShelf();
      localStorage.removeItem(exportKey);
      setDone(true);
      toast.success(t("Cleared the saved work"));
    } catch {
      toast.error(t("This browser would not clear it."), { description: t("Delete the data of this site in the settings of the browser.") });
    }
  };
  return (
    <button type="button" className="button button-quiet" onClick={() => void clear()} disabled={done}>
      {done ? t("Saved work is cleared") : t("Clear saved work")}
    </button>
  );
}
