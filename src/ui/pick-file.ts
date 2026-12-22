export const songKinds = "audio/*,video/mp4,video/webm,video/quicktime,.mp3,.m4a,.wav,.ogg,.flac,.aac,.opus,.mp4,.webm,.mov";
export const wordKinds = ".lrc,.srt,.vtt,.txt,text/plain,text/vtt";
export const pictureKinds = "image/*,.jpg,.png,.webp,.avif,.svg";
export const lookKinds = ".json,application/json";

/** Asks for a file. Call it from a click or a key press, or the browser refuses. */
export function pickFile(accept: string, take: (file: File) => void): void {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = accept;
  input.hidden = true;
  const done = () => input.remove();
  input.addEventListener("change", () => {
    const file = input.files?.[0];
    done();
    if (file) take(file);
  });
  input.addEventListener("cancel", done);
  document.body.append(input);
  input.click();
}
