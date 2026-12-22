"use client";
import { ImagePlus } from "lucide-react";
import { t } from "@/i18n";
import { coloursFrom } from "@/show/backdrop";
import { limits, type Look } from "@/show/look";
import { pickFile, pictureKinds } from "@/ui/pick-file";
import { useLocale } from "@/use-locale";
import { useDesk } from "../desk";
import { Group, Slider } from "../fields";

export function BackdropPanel() {
  useLocale();
  const { project, look, picture, set, setLook, openPicture } = useDesk();
  const { backdrop } = look;
  const change = (part: Partial<Look["backdrop"]>, label: string) => setLook({ backdrop: { ...backdrop, ...part } }, label);
  const choose = () => pickFile(pictureKinds, (file) => void openPicture(file));
  if (!project.picture) {
    return (
      <Group title={t("Your own picture")} note={t("A photo or a cover behind the show. It stays on this device like everything else.")}>
        <button type="button" className="drop" onClick={choose}>
          <ImagePlus aria-hidden="true" size={34} strokeWidth={1.75} />
          <span translate="no">{t("Choose a picture")}</span>
        </button>
        <p className="hint">{t("You can also drop it on the page, or paste it.")}</p>
      </Group>
    );
  }
  return (
    <Group title={t("Your own picture")}>
      <p className="filename" dir="auto" data-user-content="">
        {project.picture.name}
      </p>
      <div className="buttons">
        <button type="button" className="button button-quiet" onClick={choose}>
          {t("Choose another")}
        </button>
        <button type="button" className="textbutton" onClick={() => set((now) => ({ ...now, picture: null }))}>
          {t("Remove the picture")}
        </button>
      </div>
      <Slider label={t("Dimming")} value={backdrop.dim} min={limits.dim[0]} max={limits.dim[1]} unit="%" onChange={(dim) => change({ dim }, "dim")} />
      <Slider label={t("Blur")} value={backdrop.blur} min={limits.blur[0]} max={limits.blur[1]} unit="%" onChange={(blur) => change({ blur }, "blur")} />
      <p className="hint">{t("Drag the stage to choose which part of the picture shows.")}</p>
      <Slider label={t("Left to right")} value={backdrop.x} min={0} max={100} unit="%" onChange={(x) => change({ x }, "spot-x")} />
      <Slider label={t("Top to bottom")} value={backdrop.y} min={0} max={100} unit="%" onChange={(y) => change({ y }, "spot-y")} />
      {picture ? (
        <button type="button" className="textbutton" onClick={() => setLook({ colours: coloursFrom(picture) })}>
          {t("Take the colours from your picture")}
        </button>
      ) : null}
    </Group>
  );
}
