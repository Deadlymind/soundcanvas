import { Studio } from "@/studio/Studio";
import { pageMetadata } from "../meta";

export const metadata = pageMetadata("/editor/", "Editor", "Open a song, choose one of eight shows, add the words on time and export a video with sound, all in your browser.");

export default function Page() {
  return <Studio />;
}
