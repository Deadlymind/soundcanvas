import { DesignNote } from "@/design/DesignSwitch";
import { ForgetWork } from "../ForgetWork";
import { pageMetadata } from "../meta";
import "../pages.css";

export const metadata = pageMetadata("/privacy/", "Privacy", "SoundCanvas works on your device. What it keeps in this browser, and how to clear it.");

export default function Page() {
  return (
    <article className="read">
      <div className="ask">
        <h1>Privacy</h1>
        <div className="rules">
          <section>
            <h2>Files stay on your device</h2>
            <p>Songs, pictures and words are read, drawn and turned into a video inside this browser tab. Nothing is uploaded, and there is no account.</p>
          </section>
          <section>
            <h2>What this browser keeps</h2>
            <p>The editor keeps your current work in the storage of this browser: the song, the background picture, the words, the settings and the looks you saved. That way a closed tab loses nothing. Your language and theme are kept there too.</p>
            <p>To forget the work, press the button below. To forget everything, clear the data of this site in the settings of your browser.</p>
            <ForgetWork />
          </section>
          <section>
            <h2>What the server sees</h2>
            <p>The pages come from a web host, which sees the address of your connection like every website does. SoundCanvas adds no analytics, no advertising and no tracking cookies.</p>
            <DesignNote />
          </section>
          <section>
            <h2>Files for other Loadout apps</h2>
            <p>When you send a file to another Loadout app, it goes directly from this tab to the other one on your device.</p>
          </section>
        </div>
      </div>
    </article>
  );
}
