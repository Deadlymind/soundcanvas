import Link from "next/link";
import "./pages.css";

export const metadata = { title: { absolute: "Page not found · SoundCanvas" }, robots: { index: false } };

export default function NotFound() {
  return (
    <section className="read lost">
      <h1>No show at this address</h1>
      <p className="read-lead">The page does not exist, or it has moved.</p>
      <Link href="/" className="button" prefetch={false}>
        Go to the first page
      </Link>
    </section>
  );
}
