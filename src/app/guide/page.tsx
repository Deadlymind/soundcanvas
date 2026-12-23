import Link from "next/link";
import { pageMetadata } from "../meta";
import { Bill } from "./Bill";
import "../pages.css";

export const metadata = pageMetadata("/guide/", "How it works", "From a song to a finished video in five steps, and what each of the eight shows listens to.");

const acts = [
  ["Open a song", "MP3, M4A, WAV, OGG or FLAC, up to ten minutes. Drop it anywhere on the page, or start with the song that comes with the app.", "The editor listens through it once and finds the loud parts, the tones and the beat. Title, artist, cover and words come along if the file has them."],
  ["Choose a show", "The eight small stages all move with your song, so you choose with your eyes. Then set colours, sensitivity and detail, or put a picture of your own behind it.", "A look you like can be kept, and saved as a file for somebody else."],
  ["Put the words on time", "Paste the text or open an .lrc, .srt or .vtt file. Press Tap along, let the song play, and tap the round button or the space bar at the start of every line.", "Times can be moved later, one line or all at once."],
  ["Let the beat in", "Flash, zoom or both, as strong as you like, on every beat or on every second, third or fourth. If the tempo is half or double of what you would tap, change it with one click.", "This flash never comes more than twice a second, because faster ones can harm people with epilepsy."],
  ["Export the video", "In Clip you pick the shape and the part of the song: listen anywhere, then press Start here or End here. The video is made picture by picture, up to 4K and 60 pictures a second. The larger it is, the longer that takes.", "You also get the moment as PNG, the sound as WAV and the words as .lrc and .srt."],
] as const;

export default function Page() {
  return (
    <article className="read">
      <h1>How it works</h1>
      <p className="read-lead">Tonight’s programme: one song, five steps, and a video with sound at the end.</p>
      <ol className="acts">
        {acts.map(([title, what, more]) => (
          <li key={title}>
            <h2>{title}</h2>
            <div>
              <p>{what}</p>
              <p>{more}</p>
            </div>
          </li>
        ))}
      </ol>
      <section className="bill" aria-labelledby="bill">
        <h2 id="bill">The eight shows</h2>
        <Bill />
      </section>
      <div className="read-more">
        <Link className="button" href="/editor/" prefetch={false}>
          Open the editor
        </Link>
        <Link className="button button-quiet" href="/faq/" prefetch={false}>
          Read the FAQ
        </Link>
      </div>
    </article>
  );
}
