"use client";
import { Menu, Moon, Sun } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ThemeProvider, useTheme } from "next-themes";
import { type ReactNode, useRef } from "react";
import { DesignSwitch } from "@/design/DesignSwitch";
import { Kit, LoadoutButton } from "@/kit";
import { LanguageMenu } from "./language";
import { product } from "./product";

const pages = [
  { href: "/editor/", title: "Editor" },
  { href: "/guide/", title: "How it works" },
  { href: "/faq/", title: "FAQ" },
] as const;
const all = [{ href: "/", title: "Home" }, ...pages, { href: "/privacy/", title: "Privacy" }];

export function Shell({ children }: { children: ReactNode }) {
  return (
    <ThemeProvider attribute="class" defaultTheme="system" disableTransitionOnChange>
      <a className="skip" href="#content">
        Skip to the content
      </a>
      <Top />
      <main id="content" tabIndex={-1}>
        {children}
      </main>
      <Foot />
      <Kit app={product.id} pages={all} />
    </ThemeProvider>
  );
}

/** Browsers from before 2024 may not know popovers. There a mark opens the menu. */
const noPopovers = () => !("popover" in HTMLElement.prototype);

function Top() {
  const here = `${usePathname().replace(/\/$/, "")}/`;
  const { resolvedTheme, setTheme } = useTheme();
  const menu = useRef<HTMLElement>(null);
  const close = () => (noPopovers() ? menu.current?.removeAttribute("data-open") : menu.current?.togglePopover(false));
  const links = (list: readonly { href: string; title: string }[]) =>
    list.map(({ href, title }) => (
      <Link key={href} href={href} prefetch={false} aria-current={href === here ? "page" : undefined} onClick={close}>
        {title}
      </Link>
    ));
  return (
    <header className="top">
      <Link href="/" prefetch={false} className="brand" translate="no">
        <img src={`/kit/icons/${product.id}.svg`} alt="" width={32} height={32} />
        {product.name}
      </Link>
      <nav className="top-pages" aria-label="Pages">
        {links(pages)}
      </nav>
      <div className="top-tools">
        <DesignSwitch here="new" />
        <LanguageMenu />
        <button type="button" className="knob" aria-label="Toggle theme" onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
          <Moon aria-hidden="true" size={20} className="when-light" />
          <Sun aria-hidden="true" size={20} className="when-dark" />
        </button>
        <button type="button" className="knob top-menu" popoverTarget="pages" onClick={() => noPopovers() && menu.current?.toggleAttribute("data-open")} aria-label="Menu">
          <Menu aria-hidden="true" size={22} />
        </button>
        <LoadoutButton />
      </div>
      <nav ref={menu} id="pages" popover="auto" className="top-sheet" aria-label="All pages">
        {links(all)}
        <DesignSwitch here="new" row />
      </nav>
    </header>
  );
}

function Foot() {
  return (
    <footer className="foot">
      <p>Your songs, words and pictures stay on this device. Nothing is uploaded.</p>
      <Link href="/privacy/" prefetch={false}>
        Privacy
      </Link>
      <Link href="/faq/" prefetch={false}>
        FAQ
      </Link>
      <a href={`https://github.com/Deadlymind/${product.id}`} target="_blank" rel="noreferrer">
        Source on GitHub
      </a>
      <a href="https://deadlymind.com/en/loadout" target="_blank" rel="noreferrer" translate="no">
        Loadout
      </a>
    </footer>
  );
}
