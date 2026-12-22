import Link from "next/link";
import "./pages.css";

export const metadata = { title: { absolute: "Page not found · SoundCanvas" }, robots: { index: false } };

export default function NotFound() {
  return (
    <section className="lost">
      <div className="lost-words">
        <h1>No show at this address</h1>
        <p>The page does not exist, or it has moved.</p>
        <Link href="/" className="button" prefetch={false}>
          Go to the first page
        </Link>
      </div>
      <img src="/data/no-show.svg" alt="" width={1440} height={460} />
    </section>
  );
}
