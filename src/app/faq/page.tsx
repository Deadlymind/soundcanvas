import Link from "next/link";
import { pageMetadata } from "../meta";
import "../pages.css";

export const metadata = pageMetadata("/faq/", "FAQ", "Formats, sound, length, words in time and privacy: short answers about SoundCanvas.");

const questions = [
  ["Will the video include sound?", "Yes. The part of the song you chose goes into the video, with the fades you set."],
  ["Which format should I export?", "MP4 plays nearly everywhere: phones, video sites, editing programs. WebM is good for web pages. The export window shows what your browser can make."],
  ["Why is WebM the safer choice in my browser?", "An MP4 usually carries AAC sound, and not every browser can make that. It gets Opus sound then, which stays silent in some players, so SoundCanvas offers WebM first."],
  ["How long may a song be?", "Up to ten minutes and 200 MB. The whole of it can go into the video."],
  ["Where are my files processed?", "On your device, inside this browser tab. There is no server that could receive them, and it works without a connection once it has been opened."],
  ["Can I use my own words?", "Yes. Paste them and tap along, or open an .lrc, .srt or .vtt file. Files with a time for each word work too. Words that are stored in the song file come along by themselves."],
  ["The beat is wrong. What can I do?", "Open Beat in the editor and choose half or double time. Songs without a steady beat still move with their tones and loudness."],
  ["Can the pictures harm people with epilepsy?", "Fast flicker can, in any video. The flash of the beat never comes more than twice a second. The shows themselves follow the song, and with loud, fast drums Columns, Scope, Orbit and Record can flicker more often than that. Terrain, Mirage and Fireworks stay calmer, and so does every show with a lower sensitivity. SoundCanvas does not test a finished video for this."],
  ["May I publish the video?", "The video is yours. For the music you need the rights, as with any other video. The sample song and its words may be used freely."],
] as const;

const about = {
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: questions.map(([name, text]) => ({ "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text } })),
};

export default function Page() {
  return (
    <article className="read">
      <script type="application/ld+json">{JSON.stringify(about)}</script>
      <div className="ask">
        <h1>FAQ</h1>
        <div>
          {questions.map(([question, answer], i) => (
            <details key={question} open={i === 0}>
              <summary>{question}</summary>
              <p>{answer}</p>
            </details>
          ))}
          <div className="read-more">
            <Link className="button" href="/editor/" prefetch={false}>
              Open the editor
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
}
