// The journeys of SoundCanvas: the night show on the first page, and a whole
// video from the song to the finished file in the editor.
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { png, type Sample, samples, wav } from "./samples";
import { overflow, settle, shoot, sizes, watch } from "./site";

/** The first moments of the sample song are made on the device, which takes a while on a busy machine. */
const making = { timeout: 40_000 };

const button = (page: Page | Locator, name: string | RegExp) => page.getByRole("button", { name, exact: typeof name === "string" });
const tab = (page: Page, name: string) => page.getByRole("tab", { name, exact: true });
/** Radios are drawn by their labels, so the label is what a hand would press. */
const pick = (area: Page | Locator, name: string) => area.getByRole("radio", { name, exact: true }).check({ force: true });

/** Chooses files in the window that `act` opens. */
async function choose(page: Page, act: () => Promise<void>, files: Sample | Sample[]): Promise<void> {
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), act()]);
  await chooser.setFiles(files);
}

/** What `act` saves to the disk. */
async function saved(page: Page, act: () => Promise<void>, timeout = 60_000): Promise<{ name: string; bytes: Buffer }> {
  const [file] = await Promise.all([page.waitForEvent("download", { timeout }), act()]);
  return { name: file.suggestedFilename(), bytes: readFileSync(await file.path()) };
}

/** The picture on a canvas as 12 × 8 colours: enough to tell whether something changed. */
const seen = (canvas: Locator): Promise<number[]> =>
  canvas.evaluate((element) => {
    const small = document.createElement("canvas");
    small.width = 12;
    small.height = 8;
    const c = small.getContext("2d", { willReadFrequently: true });
    c?.drawImage(element as HTMLCanvasElement, 0, 0, 12, 8);
    return [...(c?.getImageData(0, 0, 12, 8).data ?? [])];
  });
const apart = (a: readonly number[], b: readonly number[]) => a.reduce((sum, value, i) => sum + Math.abs(value - b[i]), 0) / a.length;

/** A finger on the glass: down at a place, along by so much, and up again. */
async function swipe(page: Page, from: { x: number; y: number }, by: { x: number; y: number }): Promise<void> {
  const glass = await page.context().newCDPSession(page);
  const at = (part: number) => [{ x: from.x + by.x * part, y: from.y + by.y * part }];
  await glass.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: at(0) });
  for (let step = 1; step <= 10; step += 1) {
    await glass.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: at(step / 10) });
    await page.waitForTimeout(16);
  }
  await glass.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await glass.detach();
}
const scrolled = (page: Page) => page.evaluate(() => Math.round(window.scrollY));

/** Drops files on the page, as from a folder. */
const drop = (page: Page, files: Sample[]) =>
  page.evaluate(
    (list) => {
      const dataTransfer = new DataTransfer();
      for (const { name, type, data } of list) dataTransfer.items.add(new File([Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0))], name, { type }));
      for (const type of ["dragenter", "dragover", "drop"]) document.body.dispatchEvent(new DragEvent(type, { dataTransfer, bubbles: true, cancelable: true }));
    },
    files.map(({ name, mimeType, buffer }) => ({ name, type: mimeType, data: buffer.toString("base64") })),
  );

/** Two seconds of sound with a title, an artist, a cover and timed words inside, as music programs write them. */
function tagged(name: string): Sample {
  const number = (value: number) => Buffer.from([value >>> 24, value >>> 16, value >>> 8, value].map((part) => part & 255));
  const frame = (id: string, ...parts: (string | Buffer)[]) => {
    const content = Buffer.concat(parts.map((part) => (typeof part === "string" ? Buffer.from(part, "latin1") : part)));
    return Buffer.concat([Buffer.from(id), number(content.length), Buffer.from([0, 0]), content]);
  };
  const cover = png(240, 240, (x, y) => (Math.hypot(x - 120, y - 120) < 70 ? [255, 93, 93, 255] : [30 + x / 3, 20, 70 + y / 4, 255]));
  const frames = Buffer.concat([
    frame("TIT2", "\0Kettle at three"),
    frame("TPE1", "\0The Spouts"),
    frame("USLT", "\0eng\0[00:00.20]The kettle knows\n[00:01.90]a song"),
    frame("APIC", "\0image/png\0\x03\0", cover.buffer),
  ]);
  const size = [21, 14, 7, 0].map((shift) => (frames.length >> shift) & 127);
  const tag = Buffer.concat([Buffer.from("ID3\x03\0\0", "latin1"), Buffer.from(size), frames, Buffer.alloc(frames.length % 2)]);
  const { buffer } = wav(2);
  const whole = Buffer.concat([buffer, Buffer.from("id3 "), number(tag.length).reverse(), tag]);
  whole.writeUInt32LE(whole.length - 8, 4);
  return { name, mimeType: "audio/wav", buffer: whole };
}

/** Looks into the place where the kit keeps the drafts: the names in it, after one was taken out if that is asked for. */
const kept = (page: Page, without?: string) =>
  page.evaluate(
    (without) =>
      new Promise<string[]>((resolve, reject) => {
        const opening = indexedDB.open("loadout");
        opening.onerror = () => reject(opening.error);
        opening.onsuccess = () => {
          const drafts = opening.result.transaction("drafts", "readwrite").objectStore("drafts");
          if (without) drafts.delete(without);
          const names = drafts.getAllKeys();
          names.onsuccess = () => resolve(names.result.map(String).sort());
          opening.result.close();
        };
      }),
    without,
  );
/** Waits until the work has been written as it is now. A draft waits a moment for the next change. */
async function written(page: Page): Promise<void> {
  await page.waitForTimeout(900);
  await expect(page.locator(".bar-saved")).toHaveText("Kept on this device");
}
const toast = (page: Page, text: string) => page.locator(".k-toast").filter({ hasText: text });
/** Whether a finger in the middle of it would meet it, and nothing on top. */
const free = (one: Locator) =>
  one.evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    return element.contains(document.elementFromPoint(x + width / 2, y + height / 2));
  });

const stage = (page: Page) => page.locator(".view-frame canvas");
const video = (page: Page) => page.locator(".view");

async function openEditor(page: Page, address = "/editor/"): Promise<void> {
  await page.goto(address);
  await expect(button(page, "Play")).toBeEnabled(making);
  await expect(page.locator(".view-busy")).toHaveCount(0);
  await settle(page);
}

const serious = async (page: Page): Promise<string[]> => {
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
  return violations.filter(({ impact }) => impact === "serious" || impact === "critical").map((found) => `${found.id}: ${found.nodes.slice(0, 4).map((node) => `${node.target.join(" ")} ${node.any[0]?.message ?? ""}`).join(" | ")}`);
};

/** The first words or sign in an element that are too faint on what lies behind them right now. */
const faint = async (element: Element): Promise<string | null> => {
  // Colours that have just changed are there with the next picture.
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const c = canvas.getContext("2d", { willReadFrequently: true });
  if (!c) return null;
  /** Lays a colour on top of the others, and says how bright that is. */
  const lay = (colour: string): number => {
    c.fillStyle = colour;
    c.fillRect(0, 0, 1, 1);
    const [r, g, b] = [...c.getImageData(0, 0, 1, 1).data].map((part) => (part <= 10 ? part / 255 / 12.92 : ((part / 255 + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  for (const one of [element, ...element.querySelectorAll("*")]) {
    const sign = one instanceof SVGSVGElement;
    const words = [...one.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.textContent?.trim());
    const { color, fontSize, fontWeight } = getComputedStyle(one);
    const size = Number.parseFloat(fontSize);
    const { x, y, width, height } = one.getBoundingClientRect();
    if ((!sign && !words) || size < 1 || width < 2 || height < 2) continue;
    // Everything that lies there, also what is not around it in the page, like the stage behind the header.
    const there = document.elementsFromPoint(x + width / 2, y + height / 2);
    const inner: Element[] = [];
    let outer: Element | null = one;
    for (; outer && !there.includes(outer); outer = outer.parentElement) inner.unshift(outer);
    let ground = lay("#ffffff");
    for (const behind of [...(outer ? there.slice(there.indexOf(outer)).reverse() : []), ...inner]) ground = lay(getComputedStyle(behind).backgroundColor);
    const ink = lay(color);
    const contrast = (Math.max(ground, ink) + 0.05) / (Math.min(ground, ink) + 0.05);
    const large = size >= 24 || (size >= 18.66 && Number(fontWeight) >= 700);
    if (contrast < (sign || large ? 3 : 4.5)) return `${(one.textContent || element.getAttribute("aria-label") || one.tagName).trim().slice(0, 40)}: ${contrast.toFixed(1)}`;
  }
  return null;
};

/** Opens a finished video in the page, the way any player would, and looks and listens. */
const playBack = (page: Page, bytes: Buffer, type: string) =>
  page.evaluate(
    async ({ data, type }) => {
      const raw = Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0));
      const video = document.createElement("video");
      video.muted = true;
      video.src = URL.createObjectURL(new Blob([raw], { type }));
      await new Promise((resolve, reject) => {
        video.onloadeddata = resolve;
        video.onerror = () => reject(new Error(video.error?.message ?? "The video does not open."));
      });
      const shot = async (time: number) => {
        await new Promise((resolve) => {
          video.onseeked = resolve;
          video.currentTime = time;
        });
        const canvas = document.createElement("canvas");
        canvas.width = 16;
        canvas.height = 9;
        const c = canvas.getContext("2d") as CanvasRenderingContext2D;
        c.drawImage(video, 0, 0, 16, 9);
        return [...c.getImageData(0, 0, 16, 9).data];
      };
      const pictures = [await shot(0.2), await shot(video.duration * 0.5), await shot(video.duration * 0.9)];
      const sound = await new OfflineAudioContext(2, 48_000, 48_000).decodeAudioData(raw.buffer.slice(0));
      const peak = sound.getChannelData(0).reduce((most, value) => Math.max(most, Math.abs(value)), 0);
      return { width: video.videoWidth, height: video.videoHeight, seconds: video.duration, sound: sound.duration, peak, pictures };
    },
    { data: bytes.toString("base64"), type },
  );

/** Two and a half loud seconds in the middle of the sample song. */
async function shortClip(page: Page): Promise<void> {
  await tab(page, "Clip").click();
  await page.getByLabel("Start", { exact: true }).fill("24");
  await page.getByLabel("Start", { exact: true }).press("Enter");
  await page.getByLabel("Length", { exact: true }).fill("2.5");
  await page.getByLabel("Length", { exact: true }).press("Enter");
  await expect(page.getByLabel("End", { exact: true })).toHaveValue("0:26.50");
}

/** What the window says the video weighs at most, in bytes. */
const promised = async (sheet: Locator): Promise<number> => Number((await sheet.locator(".export-sum").innerText()).match(/up to ([\d.]+) KB/)?.[1]) * 1000;

/** The video of that clip has its size and length, its sound, and pictures that move. */
async function isShortClip(page: Page, bytes: Buffer, type: string): Promise<void> {
  const film = await playBack(page, bytes, type);
  expect([film.width, film.height]).toEqual([720, 720]);
  expect(film.seconds).toBeCloseTo(2.5, 0);
  expect(film.sound).toBeGreaterThan(2.3);
  expect(film.sound).toBeLessThan(2.7);
  expect(film.peak, "the drop is loud").toBeGreaterThan(0.4);
  expect(apart(film.pictures[0], film.pictures[1]), "the pictures move").toBeGreaterThan(1);
}

test.describe("the first page", () => {
  test("plays its song, and the headline follows the bass", async ({ page }) => {
    const problems = watch(page);
    await page.setViewportSize(sizes.desktop);
    await page.goto("/");
    await settle(page);
    const sky = page.locator(".stage-sky");
    const before = await seen(sky);
    await button(page, "Sound on").click();
    await expect(button(page, "Pause").first()).toBeVisible(making);
    await expect.poll(async () => apart(before, await seen(sky)), { message: "the lights are on" }).toBeGreaterThan(3);
    const place = page.getByRole("slider", { name: "Place in the song" }).first();
    await expect.poll(async () => Number(await place.inputValue())).toBeGreaterThan(0.9);
    const weights = async () => page.locator(".headline [data-word]").evaluateAll((words) => words.map((word) => Number((word as HTMLElement).style.fontWeight || 800)));
    const heights = new Set<string>();
    const all: number[] = [];
    for (let i = 0; i < 12; i += 1) {
      all.push(...(await weights()));
      heights.add(String((await page.locator(".headline").boundingBox())?.height));
      await page.waitForTimeout(90);
    }
    expect(Math.max(...all) - Math.min(...all), "light and heavy letters").toBeGreaterThan(200);
    expect(heights.size, "nothing below the headline moves").toBe(1);
    await shoot(page, "home-playing");
    expect(await serious(page)).toEqual([]);
    expect(problems).toEqual([]);
  });

  test("changes the show by dragging the sky, and takes it to the editor", async ({ page }) => {
    await page.setViewportSize(sizes.desktop);
    await page.goto("/");
    await settle(page);
    const name = page.locator(".stage-name");
    await expect(name).toHaveText("Orbit");
    await page.mouse.move(1250, 200);
    await page.mouse.down();
    await page.mouse.move(800, 210, { steps: 8 });
    await shoot(page, "home-dragged");
    await page.mouse.move(640, 210, { steps: 4 });
    await page.mouse.up();
    await expect(name).toHaveText("Fireworks");
    // A click on a house starts the song there.
    await page.mouse.click(720, 800 - 84);
    await expect(button(page, "Pause").first()).toBeVisible(making);
    await expect.poll(async () => Number(await page.getByRole("slider", { name: "Place in the song" }).first().inputValue())).toBeGreaterThan(20);
    await page.getByRole("link", { name: "Open this show in the editor" }).click();
    await expect(page).toHaveURL(/\/editor\/$/, { timeout: 20_000 });
    await expect(page.getByRole("radio", { name: "Fireworks" })).toBeChecked();
    // The song goes on where it was.
    await expect(button(page, "Pause")).toBeVisible();
    await expect.poll(async () => Number(await page.getByRole("slider", { name: "Place in the song" }).inputValue())).toBeGreaterThan(20);
  });

  test("can be used with the keyboard alone", async ({ page }) => {
    await page.goto("/");
    await settle(page);
    const focused = () => page.evaluate(() => (document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent ?? "").replace(/\s+/g, " ").trim());
    let steps = 0;
    while ((await focused()) !== "Sound on" && steps < 25) {
      await page.keyboard.press("Tab");
      steps += 1;
    }
    expect(await focused()).toBe("Sound on");
    await page.keyboard.press("Enter");
    await expect(button(page, "Pause").first()).toBeVisible(making);
    const name = page.locator(".stage-name");
    await page.keyboard.press("ArrowRight");
    await expect(name).toHaveText("Fireworks");
    await page.keyboard.press("ArrowLeft");
    await expect(name).toHaveText("Orbit");
    await page.keyboard.press("Space");
    await expect(button(page, "Play").first()).toBeVisible();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    const place = page.getByRole("slider", { name: "Place in the song" }).first();
    await expect(place).toBeFocused();
    const before = Number(await place.inputValue());
    for (let i = 0; i < 8; i += 1) await page.keyboard.press("ArrowRight");
    await expect.poll(async () => Number(await place.inputValue())).toBeCloseTo(before + 2, 1);
  });

  test("takes an own song", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/");
    await settle(page);
    await choose(page, () => button(page, "Choose your song").click(), samples.audio());
    await expect(button(page, "Pause").first()).toBeVisible(making);
    await expect(page.getByRole("slider", { name: "Place in the song" }).first()).toHaveAttribute("max", "2");
    await page.getByRole("link", { name: "Open this show in the editor" }).click();
    await expect(page.locator(".bar-song")).toContainText("tone.wav");
    await expect(page.getByLabel("Song title")).toHaveValue("tone");
    expect(problems).toEqual([]);
  });

  test("does not push yesterday's work out of the way without a word", async ({ page }) => {
    await openEditor(page);
    await page.getByLabel("Song title").fill("Kettle at three");
    await pick(page, "Terrain");
    await written(page);
    await page.goto("/");
    await settle(page);
    await choose(page, () => button(page, "Choose your song").click(), samples.audio());
    await expect(button(page, "Pause").first()).toBeVisible(making);
    await page.getByRole("link", { name: "Open this show in the editor" }).click();
    await expect(page.getByLabel("Song title")).toHaveValue("tone", { timeout: 20_000 });
    await button(toast(page, "Opened tone"), "Undo").click();
    await expect(page.getByLabel("Song title")).toHaveValue("Kettle at three");
    await expect(page.getByRole("radio", { name: "Terrain" })).toBeChecked();
    await expect(page.locator(".bar-song")).toContainText("Sample song");
  });

  test("shows the same six seconds in three ways", async ({ page }) => {
    await page.setViewportSize(sizes.desktop);
    await page.goto("/");
    const panel = page.locator(".anatomy-panel");
    const place = panel.getByRole("slider", { name: "Place in the song" });
    await panel.scrollIntoViewIfNeeded();
    // It starts at a good moment, not at an empty beginning.
    await expect.poll(async () => Number(await place.inputValue())).toBeGreaterThan(20);
    const box = (await panel.locator("canvas").boundingBox()) as { x: number; y: number; width: number; height: number };
    const drag = async () => {
      await page.mouse.move(box.x + box.width * 0.9, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width * 0.1, box.y + box.height / 2, { steps: 6 });
      await page.mouse.up();
    };
    await drag();
    await drag();
    await expect.poll(async () => Number(await place.inputValue())).toBeGreaterThan(33);
    await expect(page.locator(".anatomy-list output").nth(1)).toHaveText(/Hz, [A-G]/, making);
    await expect(page.locator(".anatomy-list output").nth(2)).toHaveText(/of \d+, 120 a minute/);
    await shoot(page, "home-anatomy");
    // The words light up while they are sung.
    const line = page.locator(".sing-lines li").nth(2);
    await line.getByRole("button").click();
    await expect(line).toHaveAttribute("data-now", "", making);
    await page.waitForTimeout(900);
    await line.scrollIntoViewIfNeeded();
    await shoot(page, "home-sing");
    await page.locator(".house").scrollIntoViewIfNeeded();
    await page.locator(".house-door").scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    await shoot(page, "home-windows");
    await page.getByRole("link", { name: "Tall 9:16" }).click();
    await expect(page).toHaveURL(/\/editor\/$/, { timeout: 20_000 });
    await tab(page, "Clip").click();
    await expect(page.getByRole("radio", { name: /^Tall/ })).toBeChecked();
  });

  test("fits large, low and very small windows", async ({ page }) => {
    test.setTimeout(150_000);
    for (const [width, height] of [[2560, 1440], [1920, 1080], [1280, 620], [1180, 820], [1024, 768], [844, 390], [768, 1024], [390, 664], [360, 640]]) {
      await page.setViewportSize({ width, height });
      await page.goto("/");
      await settle(page);
      expect(await overflow(page), `${width}`).toEqual([]);
      await expect(button(page, "Sound on")).toBeInViewport({ ratio: 0.6 });
      await expect(page.getByRole("link", { name: "Open this show in the editor" }), `the way on at ${width}`).toBeInViewport({ ratio: 1 });
      await button(page, "Next show").click();
      await page.waitForTimeout(1300);
      await shoot(page, `home-${width}`);
      if (width === 1920 || width === 844) {
        for (const part of ["anatomy", "sing", "house"]) {
          await page.locator(`.${part}`).evaluate((section) => section.scrollIntoView({ block: "start", behavior: "instant" }));
          await page.waitForTimeout(350);
          await shoot(page, `home-${width}-${part}`);
        }
      }
      await page.goto("/editor/");
      await expect(page.locator(".transport-play[data-tuning]")).toHaveCount(0, making);
      await settle(page);
      expect(await overflow(page), `editor at ${width}`).toEqual([]);
      const { needs, has } = await page.locator(".transport").evaluate((row) => ({ needs: row.scrollWidth, has: row.clientWidth }));
      expect(needs, `the row of buttons at ${width}`).toBeLessThanOrEqual(has);
      await expect(button(page, "Play")).toBeInViewport();
      await expect(button(page, "Export video")).toBeInViewport();
      await shoot(page, `editor-${width}`);
    }
  });

  test("plays on a phone", async ({ browser }) => {
    const context = await browser.newContext({ viewport: sizes.phone, hasTouch: true, isMobile: true, locale: "en-US" });
    const page = await context.newPage();
    const problems = watch(page);
    await page.goto("/");
    await settle(page);
    await button(page, "Sound on").tap();
    await expect(button(page, "Pause").first()).toBeVisible(making);
    await page.waitForTimeout(1500);
    await shoot(page, "home-phone-playing");
    await button(page, "Next show").tap();
    await expect(page.locator(".stage-name")).toHaveText("Fireworks");
    await page.waitForTimeout(700);
    await shoot(page, "home-phone-fireworks");
    // A finger along the sky changes the show, and one that goes up scrolls the page.
    await swipe(page, { x: 320, y: 420 }, { x: -220, y: 6 });
    await expect(page.locator(".stage-name")).toHaveText("Terrain");
    expect(await scrolled(page)).toBe(0);
    await swipe(page, { x: 200, y: 520 }, { x: 4, y: -240 });
    await expect.poll(() => scrolled(page)).toBeGreaterThan(120);
    await expect(page.locator(".stage-name")).toHaveText("Terrain");
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    // With the pause the words come back, in front of a dimmed show.
    await button(page, "Pause").first().tap();
    await expect(button(page, "Choose your song")).toBeVisible();
    await page.waitForTimeout(500);
    await shoot(page, "home-phone-paused");
    expect(await overflow(page)).toEqual([]);
    expect(problems).toEqual([]);
    await context.close();
  });
});

test.describe("the editor", () => {
  test("changes the show, takes it back, and finds it again after a reload", async ({ page }) => {
    const problems = watch(page);
    await page.setViewportSize(sizes.desktop);
    await page.goto("/editor/");
    // The picture is there before the sound is.
    await expect.poll(async () => new Set(await seen(stage(page))).size).toBeGreaterThan(20);
    await openEditor(page);
    await shoot(page, "editor-ready");
    const first = await seen(stage(page));
    await pick(page, "Columns");
    await expect.poll(async () => apart(first, await seen(stage(page)))).toBeGreaterThan(1);
    await pick(page.locator(".swatches"), "Tangerine");
    await expect.poll(async () => page.getByLabel("Background as a hex value").inputValue()).not.toBe("#0b1238");
    await page.keyboard.press("ControlOrMeta+z");
    await expect(page.getByLabel("Background as a hex value")).toHaveValue("#0b1238");
    await button(page, "Undo").click();
    await expect(page.getByRole("radio", { name: "Orbit" })).toBeChecked();
    await expect.poll(async () => apart(first, await seen(stage(page))), { message: "the picture is the first one again" }).toBeLessThan(0.5);
    await button(page, "Redo").click();
    await expect(page.getByRole("radio", { name: "Columns" })).toBeChecked();
    await page.getByLabel("Song title").fill("Kettle at three");
    // Typing is one step, not fifteen.
    await page.getByLabel("Song title").blur();
    await expect(page.locator(".bar-saved")).toBeVisible();
    await page.waitForTimeout(900);
    await page.reload();
    await expect(button(page, "Play")).toBeEnabled(making);
    await expect(page.getByRole("radio", { name: "Columns" })).toBeChecked();
    await expect(page.getByLabel("Song title")).toHaveValue("Kettle at three");
    expect(problems).toEqual([]);
  });

  test("keeps an own song, a picture and the clip in the draft", async ({ page }) => {
    await page.setViewportSize(sizes.desktop);
    await openEditor(page);
    await choose(page, () => button(page, "Open a song").click(), samples.audio());
    await expect(page.locator(".bar-song")).toContainText("tone.wav");
    await tab(page, "Backdrop").click();
    const sky = png(900, 500, (x, y) => [40 + (x * 150) / 900, 60 + (y * 90) / 500, 120 - (x * 60) / 900, 255], "roof.png");
    await choose(page, () => button(page, "Choose a picture").click(), sky);
    await expect(page.locator(".filename")).toHaveText("roof.png");
    const dim = page.getByRole("textbox", { name: "Dimming" });
    const before = await seen(stage(page));
    await dim.fill("0");
    await dim.press("Enter");
    await expect.poll(async () => apart(before, await seen(stage(page))), { message: "the picture is brighter" }).toBeGreaterThan(4);
    await shoot(page, "editor-backdrop");
    await tab(page, "Clip").click();
    await page.getByLabel("End", { exact: true }).fill("1.5");
    await page.getByLabel("End", { exact: true }).press("Enter");
    await expect(page.getByLabel("Length", { exact: true })).toHaveValue("0:01.50");
    await page.waitForTimeout(1200);
    await page.reload();
    await expect(button(page, "Play")).toBeEnabled(making);
    await expect(page.locator(".bar-song")).toContainText("tone.wav");
    await tab(page, "Clip").click();
    await expect(page.getByLabel("End", { exact: true })).toHaveValue("0:01.50");
    await tab(page, "Backdrop").click();
    await expect(page.locator(".filename")).toHaveText("roof.png");
    await button(page, "Remove the picture").click();
    await expect(button(page, "Choose a picture")).toBeVisible();
  });

  test("keeps the work of two tabs, each with its own song", async ({ page, context }) => {
    test.setTimeout(150_000);
    const second = await context.newPage();
    for (const [one, name] of [[page, "kettle.wav"], [second, "toaster.wav"]] as const) {
      await openEditor(one);
      // What changes in the first second does not count as work.
      await one.waitForTimeout(1200);
      await drop(one, [{ ...wav(2), name }]);
      await expect(one.locator(".bar-song")).toContainText(name, making);
    }
    await expect(page.locator(".bar-saved")).toHaveText("Kept on this device");
    // Both tabs have seen the work of the first one. Now both of them go on.
    for (const [one, show] of [[page, "Record"], [second, "Terrain"]] as const) {
      await pick(one, show);
      await expect(one.locator(".bar-saved")).toHaveText("Saving");
      await expect(one.locator(".bar-saved")).toHaveText("Kept on this device");
    }
    await second.close();
    await page.reload();
    await expect(page.locator(".bar-song")).toContainText("toaster.wav");
    await expect(page.getByRole("radio", { name: "Terrain" })).toBeChecked();
    await expect(button(page, "Play")).toBeEnabled(making);
    await shoot(page, "editor-other-tab");
    await button(page, "Show the other one").click();
    await expect(page.locator(".bar-song")).toContainText("kettle.wav");
    await expect(page.getByRole("radio", { name: "Record" })).toBeChecked();
    // Its song is still there, too.
    await expect(button(page, "Play")).toBeEnabled(making);
    await expect(page.locator(".bar-song")).toContainText("kettle.wav");
    await button(page, "Switch back").click();
    await expect(page.locator(".bar-song")).toContainText("toaster.wav");
    await expect(button(page, "Play")).toBeEnabled(making);
    await expect(page.locator(".bar-song")).toContainText("toaster.wav");
  });

  test("keeps the work when its song is gone, until the song is opened again", async ({ page }) => {
    test.setTimeout(150_000);
    const problems = watch(page);
    await page.setViewportSize(sizes.desktop);
    await openEditor(page);
    await page.waitForTimeout(1200);
    await drop(page, [{ ...wav(12), name: "kettle.wav" }]);
    await expect(page.locator(".bar-song")).toContainText("kettle.wav", making);
    await page.getByLabel("Song title").fill("Kettle at three");
    await drop(page, [{ name: "kettle.lrc", mimeType: "text/plain", buffer: Buffer.from("[00:02.00]The kettle knows a song\n[00:07.50]It only has one note") }]);
    await expect(page.locator(".lines li")).toHaveCount(2);
    await tab(page, "Clip").click();
    await page.getByLabel("End", { exact: true }).fill("9");
    await page.getByLabel("End", { exact: true }).press("Enter");
    await written(page);
    await expect.poll(() => kept(page)).toContain("soundcanvas-song");
    // A browser that needs room may throw the largest file away.
    expect(await kept(page, "soundcanvas-song")).toEqual(["soundcanvas"]);
    await page.reload();
    const note = page.locator(".view-missing");
    const asItWas = async () => {
      await tab(page, "Show").click();
      await expect(page.getByLabel("Song title")).toHaveValue("Kettle at three");
      await tab(page, "Words").click();
      await expect(page.locator(".lines-time")).toHaveText(["0:02.00", "0:07.50"]);
      await tab(page, "Clip").click();
      await expect(page.getByLabel("End", { exact: true })).toHaveValue("0:09.00");
    };
    await expect(note).toContainText("kettle.wav");
    await expect(note).toContainText("The song of this draft is no longer on this device.");
    await asItWas();
    await expect(button(page, "Play")).toBeDisabled();
    await shoot(page, "editor-song-gone");
    expect(await serious(page)).toEqual([]);
    await button(page, "Export video").click();
    await expect(button(page.getByRole("dialog"), "Open the song first")).toBeDisabled();
    await page.keyboard.press("Escape");
    // One more visit does not change that.
    await page.reload();
    await expect(note).toBeVisible();
    // The smallest phone shows both ways out, too.
    await page.setViewportSize({ width: 320, height: 568 });
    await settle(page);
    expect(await note.evaluate((box) => box.scrollHeight - box.clientHeight)).toBeLessThanOrEqual(0);
    for (const way of ["Open the song", "Use the sample song"]) await expect(button(note, way)).toBeInViewport({ ratio: 1 });
    await shoot(page, "editor-song-gone-320");
    await page.setViewportSize(sizes.desktop);
    await choose(page, () => button(note, "Open the song").click(), { ...wav(12), name: "kettle (2).wav" });
    await expect(button(page, "Play")).toBeEnabled(making);
    await expect(note).toHaveCount(0);
    await expect(toast(page, "The words, the clip and the title are as they were.")).toBeVisible();
    await asItWas();
    // Should it be another song after all, what belonged to the old one goes, and can be brought back.
    await button(toast(page, "The words, the clip and the title are as they were."), "This is another song").click();
    await expect(page.getByLabel("End", { exact: true })).toHaveValue("0:12.00");
    await button(page.locator(".bar-steps"), "Undo").click();
    await asItWas();
    await written(page);
    await expect.poll(() => kept(page)).toContain("soundcanvas-song");
    await page.reload();
    await expect(button(page, "Play")).toBeEnabled(making);
    await expect(page.locator(".bar-song")).toContainText("kettle (2).wav");
    await asItWas();
    expect(problems).toEqual([]);
  });

  test("keeps words that are still being written, and taps that are not done", async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize(sizes.desktop);
    await openEditor(page, "/editor/?panel=words");
    await button(page, "Change the words").click();
    const field = page.getByLabel("Words of the song");
    const words = ["The kettle knows a song", "It only has one note", "But what a note it is", "And nobody can sing it"];
    await field.fill(words.join("\n"));
    await tab(page, "Beat").click();
    await tab(page, "Words").click();
    await expect(field).toHaveValue(words.join("\n"));
    await written(page);
    await page.reload();
    await expect(button(page, "Play")).toBeEnabled(making);
    await tab(page, "Words").click();
    await expect(field).toHaveValue(words.join("\n"));
    // The keyboard goes on where the next step is.
    await button(page, "Use these words").press("Enter");
    await expect(button(page, "Tap along")).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(button(page, "Tap")).toBeFocused();
    const tapTo = async (next: string) => {
      await page.waitForTimeout(700);
      await page.keyboard.press("Space");
      await expect(page.locator(".tap-now")).toHaveText(next);
    };
    await tapTo(words[1]);
    await tapTo(words[2]);
    await written(page);
    await page.reload();
    await expect(button(page, "Play")).toBeEnabled(making);
    await tab(page, "Words").click();
    const times = page.locator(".lines-time");
    await expect(times).toHaveText([/^0:0\d\.\d\d$/, /^0:0\d\.\d\d$/, "–:–", "–:–"]);
    await button(page, "Tap along").click();
    await tapTo(words[3]);
    await page.waitForTimeout(700);
    await page.keyboard.press("Space");
    await expect(toast(page, "Every line has its time")).toBeVisible();
    await expect(page.locator("#panel")).toBeFocused();
    const before = await times.allTextContents();
    // "Cancel" lies beside "Finish here", so there is a way back.
    await button(page, "Tap along").click();
    await page.waitForTimeout(1600);
    await page.keyboard.press("Space");
    await expect(page.locator(".tap-now")).toHaveText(words[1]);
    await button(page, "Cancel").click();
    await expect(times).toHaveText(before);
    await button(toast(page, "The times are as they were before"), "Undo").click();
    await expect(times.first()).not.toHaveText(before[0]);
    await expect(times.last()).toHaveText(before[3]);
  });

  test("takes one of several songs, and gives an own one back after the sample", async ({ page }) => {
    await page.setViewportSize(sizes.desktop);
    await openEditor(page);
    await page.waitForTimeout(1200);
    await drop(page, [{ ...wav(2), name: "kettle.wav" }, { ...wav(3), name: "toaster.wav" }]);
    await expect(page.locator(".bar-song")).toContainText("kettle.wav", making);
    await expect(toast(page, "1 file was left out")).toContainText("A video takes one song, one picture and one file with words.");
    await page.getByLabel("Song title").fill("Kettle at three");
    await button(page, "Use the sample song").click();
    await expect(page.locator(".bar-song")).toContainText("Sample song");
    await button(toast(page, "Opened After midnight"), "Undo").click();
    await expect(page.locator(".bar-song")).toContainText("kettle.wav");
    await expect(page.getByLabel("Song title")).toHaveValue("Kettle at three");
    // No message lies on the window for the video.
    await button(page, "Use the sample song").click();
    await expect(toast(page, "Opened After midnight")).toBeVisible();
    await button(page, "Export video").click();
    await expect(page.locator(".k-toast")).toHaveCount(0);
  });

  test("keeps the words on its buttons whole beside a song with a long name", async ({ page }) => {
    await page.setViewportSize(sizes.desktop);
    await openEditor(page);
    await page.waitForTimeout(1200);
    const name = "A rather long name of a song from the summer of last year (final mix 3).wav";
    await drop(page, [{ ...wav(2), name }]);
    await expect(page.locator(".bar-song")).toContainText(name, making);
    for (const lang of ["en", "de", "ru"]) {
      if (lang !== "en") {
        await page.waitForTimeout(1500);
        await page.goto(`/editor/?lang=${lang}`);
        await expect(page.locator(".bar-song")).toContainText(name, making);
      }
      for (const width of [700, 820, 1024, 1280, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        await settle(page, 150);
        const rows = await page.locator(".bar .button:visible").evaluateAll((buttons) =>
          buttons.map((one) => {
            const words = document.createRange();
            words.selectNodeContents(one.querySelector("span") ?? one);
            const tops = [...words.getClientRects()].filter((box) => box.width > 1 && box.height > 8).map((box) => Math.round(box.top / 9));
            return `${one.textContent}: ${new Set(tops).size}`;
          }),
        );
        expect(rows.filter((row) => !row.endsWith(": 1")), `${lang} ${width}`).toEqual([]);
        expect(rows).toHaveLength(2);
        expect((await page.locator(".bar-song > span").boundingBox())?.width, `${lang} ${width}`).toBeGreaterThan(90);
        expect(await overflow(page), `${lang} ${width}`).toEqual([]);
      }
      await page.setViewportSize(sizes.tablet);
      await shoot(page, `editor-long-name-${lang}`);
    }
  });

  test("says on a phone, too, that this browser keeps nothing", async ({ browser }) => {
    const context = await browser.newContext({ viewport: sizes.phone, hasTouch: true, isMobile: true, locale: "en-US" });
    const page = await context.newPage();
    await page.addInitScript(() => {
      IDBFactory.prototype.open = () => {
        throw new DOMException("Not in this window", "SecurityError");
      };
    });
    await openEditor(page);
    // Nobody is bothered with it before there is something to lose.
    await expect(toast(page, "This browser does not keep drafts")).toHaveCount(0);
    await pick(page, "Terrain");
    await expect(toast(page, "This browser does not keep drafts")).toContainText("Save the video and the words before you close this page.");
    await shoot(page, "editor-phone-refused");
    const asked = page.waitForEvent("dialog");
    await page.close({ runBeforeUnload: true });
    const question = await asked;
    expect(question.type()).toBe("beforeunload");
    await question.dismiss();
    await expect(page.getByRole("radio", { name: "Terrain" })).toBeChecked();
    await context.close();
  });

  test("leads from step to step on the smallest phone", async ({ browser }) => {
    const context = await browser.newContext({ viewport: { width: 320, height: 568 }, hasTouch: true, isMobile: true, locale: "en-US" });
    const page = await context.newPage();
    await openEditor(page);
    expect(await overflow(page)).toEqual([]);
    await tab(page, "Words").tap();
    await expect.poll(() => free(button(page, "Tap along"))).toBe(true);
    await button(page, "Change the words").tap();
    await page.getByLabel("Words of the song").fill(Array.from({ length: 12 }, (_, i) => `Line ${i + 1} of a kettle`).join("\n"));
    await button(page, "Use these words").tap();
    await expect(page.locator(".lines li")).toHaveCount(12);
    await expect.poll(() => free(button(page, "Tap along")), { message: "the next step can be seen" }).toBe(true);
    await shoot(page, "editor-320-words");
    await context.close();
  });

  test("takes title, artist, cover and words out of the song file", async ({ page }) => {
    const problems = watch(page);
    await page.setViewportSize(sizes.desktop);
    await openEditor(page);
    await drop(page, [tagged("track 07.wav")]);
    await expect(page.locator(".bar-song")).toContainText("track 07.wav", making);
    await expect(page.getByLabel("Song title")).toHaveValue("Kettle at three");
    await expect(page.getByLabel("Artist", { exact: true })).toHaveValue("The Spouts");
    await button(page, "Use its cover").click();
    await expect(page.locator(".filename")).toHaveText("Kettle at three.png");
    await button(page, "Remove the picture").click();
    await expect(button(page, "Use the cover of the song")).toBeVisible();
    await page.waitForTimeout(400);
    await shoot(page, "editor-cover");
    await tab(page, "Words").click();
    await expect(page.locator(".lines-time")).toHaveText(["0:00.20", "0:01.90"]);
    // The song is over before the second line is tapped, so that one keeps the time it had.
    await button(page, "Tap along").click();
    await page.waitForTimeout(500);
    await page.keyboard.press("Space");
    await expect(page.getByText("Every line has its time").first()).toBeVisible();
    await expect(page.locator(".lines-time").last()).toHaveText("0:01.90");
    await expect(page.locator(".lines-time").first()).not.toHaveText("0:00.20");
    expect(problems).toEqual([]);
  });

  test("says what is wrong with a file, and how to go on", async ({ page }) => {
    await openEditor(page);
    const wrong: Sample = { name: "shopping list.mp3", mimeType: "audio/mpeg", buffer: Buffer.from("milk, bread, a new kettle") };
    await choose(page, () => button(page, "Open a song").click(), wrong);
    await expect(page.getByRole("alert").filter({ hasText: "This browser cannot read that sound file" })).toContainText("Save it as MP3, M4A or WAV");
    // The work goes on with the song that was there.
    await expect(button(page, "Play")).toBeEnabled();
    await expect(page.locator(".bar-song")).toContainText("Sample song");
    // On small screens the message stands above the tabs, not on them.
    for (const size of ["tablet", "phone"] as const) {
      await page.setViewportSize(sizes[size]);
      await drop(page, [wrong]);
      const message = page.getByRole("alert").filter({ hasText: "This browser cannot read that sound file" }).last();
      await expect(message).toBeVisible();
      await page.waitForTimeout(500);
      const [box, tabs] = await Promise.all([message.boundingBox(), page.getByRole("tablist", { name: "Settings" }).boundingBox()]);
      expect((box?.y ?? 9999) + (box?.height ?? 0), size).toBeLessThanOrEqual(tabs?.y ?? 0);
      await shoot(page, `editor-message-${size}`);
    }
  });

  test("times words by tapping", async ({ page }) => {
    const problems = watch(page);
    await page.setViewportSize(sizes.desktop);
    await openEditor(page, "/editor/?panel=words");
    await expect(page).toHaveURL(/\/editor\/$/);
    await expect(page.locator(".lines li")).toHaveCount(8);
    await shoot(page, "editor-words");
    await button(page, "Change the words").click();
    await page.getByLabel("Words of the song").fill("The kettle knows a song\nIt only has one note\n[Chorus]\nBut what a note it is");
    await button(page, "Use these words").click();
    await expect(page.locator(".lines li")).toHaveCount(3);
    await expect(page.locator(".lines-time").first()).toHaveText("–:–");
    await button(page, "Tap along").click();
    const pad = button(page, "Tap");
    await expect(pad).toBeFocused();
    await page.waitForTimeout(700);
    await page.keyboard.press("Space");
    await expect(page.locator(".tap-now")).toHaveText("It only has one note");
    await shoot(page, "editor-tapping");
    // After a mistake the space bar taps again, and does not go back once more.
    await button(page, "One line back").click();
    await expect(page.locator(".tap-now")).toHaveText("The kettle knows a song");
    await page.waitForTimeout(700);
    await page.keyboard.press("Space");
    await expect(page.locator(".tap-now")).toHaveText("It only has one note");
    // The same after a choice, and a bar that is held down is one tap.
    await pick(page, "Each word");
    await page.waitForTimeout(300);
    for (let i = 0; i < 6; i += 1) await page.keyboard.down("Space");
    await page.keyboard.up("Space");
    await expect(page.locator(".tap-now [data-lit]")).toHaveText(["It "]);
    await page.locator(".tap-now").click();
    for (let i = 0; i < 6; i += 1) await page.keyboard.down("Space");
    await page.keyboard.up("Space");
    await expect(page.locator(".tap-now [data-lit]")).toHaveText(["It ", "only "]);
    await pick(page, "Each line");
    await page.waitForTimeout(600);
    await pad.click();
    await expect(page.locator(".tap-now")).toHaveText("But what a note it is");
    await page.waitForTimeout(600);
    await page.keyboard.press("Space");
    await expect(page.getByText("Every line has its time").first()).toBeVisible();
    const times = (await page.locator(".lines-time").allTextContents()).map((text) => Number(text.split(":")[1]));
    expect(times[0]).toBeGreaterThan(0.3);
    expect(times[1]).toBeGreaterThan(times[0] + 0.4);
    expect(times[2]).toBeGreaterThan(times[1] + 0.4);
    const lrc = await saved(page, () => button(page, "Save as .lrc").click());
    expect(lrc.name).toMatch(/\.lrc$/);
    expect(lrc.bytes.toString("utf8")).toMatch(/\[00:0\d\.\d\d\]The kettle knows a song\n/);
    // One undo takes all of the tapping back, and an .lrc file brings it again.
    await button(page, "Undo").click();
    await expect(page.locator(".lines-time").first()).toHaveText("–:–");
    await choose(page, () => button(page, "Open .lrc, .srt or .vtt").click(), { name: "kettle.lrc", mimeType: "text/plain", buffer: Buffer.concat([lrc.bytes, Buffer.from("\n[00:09.00]One more")]) });
    await expect(page.locator(".lines li")).toHaveCount(4);
    await expect(page.locator(".lines-time").last()).toHaveText("0:09.00");
    // The words are part of the picture.
    await page.locator(".lines-text").last().click();
    await page.getByRole("slider", { name: "Place in the song" }).fill("9.8");
    const beside = await seen(stage(page));
    await page.getByLabel("Starts at").fill("20");
    await page.getByLabel("Starts at").press("Enter");
    await expect.poll(async () => apart(beside, await seen(stage(page))), { message: "the line has left the picture" }).toBeGreaterThan(0.2);
    expect(problems).toEqual([]);
  });

  test("lists its keys, and runs a command on the work as it is now", async ({ page }) => {
    await openEditor(page);
    await page.keyboard.press("?");
    const keys = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    for (const name of ["Play", "Undo", "Redo", "Move the line or handle in focus", "Export video"]) await expect(keys.getByText(name, { exact: true }).last()).toBeVisible();
    await shoot(page, "editor-shortcuts");
    await page.keyboard.press("Escape");
    // Click on a show, press the space bar, listen.
    await pick(page, "Terrain");
    await page.keyboard.press("Space");
    await expect(button(page, "Pause")).toBeVisible();
    await page.keyboard.press("Space");
    await expect(button(page, "Play")).toBeVisible();
    // From the second change on the list of commands stays the same. They still have to see the newest work.
    const title = page.getByLabel("Song title", { exact: true });
    for (const name of ["Kettle", "Kettle at five", "Kettle at six"]) await title.fill(name);
    const command = async (name: string) => {
      await page.keyboard.press("ControlOrMeta+k");
      const palette = page.getByRole("dialog", { name: "Commands" });
      await palette.getByRole("combobox").fill(name);
      await expect(palette.getByRole("option", { selected: true })).toContainText(name);
      await page.keyboard.press("Enter");
    };
    const picture = await saved(page, () => command("Save this picture"));
    expect(picture.name).toBe("Kettle at six.png");
  });

  test("sets the clip with the keyboard, and finds the best part", async ({ page }) => {
    await page.setViewportSize(sizes.desktop);
    await openEditor(page);
    await tab(page, "Clip").click();
    const end = page.getByRole("slider", { name: "End of the clip" });
    await end.focus();
    await page.keyboard.press("Shift+ArrowLeft");
    await page.keyboard.press("ArrowLeft");
    await expect(end).toHaveAttribute("aria-valuenow", "46.9");
    await expect(page.getByLabel("End", { exact: true })).toHaveValue("0:46.90");
    // The stage shows the new last moment.
    const place = page.getByRole("slider", { name: "Place in the song" });
    await expect(place).toHaveValue("46.9");
    await button(page, "Best 15 seconds").click();
    await expect(page.getByLabel("Length", { exact: true })).toHaveValue("0:15.00");
    // The pointer still lies on the button that has just been chosen.
    await button(page, "Whole song").click();
    await expect(button(page, "Whole song")).toHaveCSS("background-color", "rgb(11, 18, 56)");
    await expect(button(page, "Whole song")).toHaveCSS("color", "rgb(255, 228, 92)");
    await button(page, "Undo").click();
    await expect(page.getByLabel("Length", { exact: true })).toHaveValue("0:15.00");
    const start = Number(await page.getByRole("slider", { name: "Start of the clip" }).getAttribute("aria-valuenow"));
    expect(start).toBeGreaterThan(20);
    await shoot(page, "editor-clip");
    // The handle under the mouse.
    const grip = (await page.getByRole("slider", { name: "Start of the clip" }).boundingBox()) as { x: number; y: number; width: number; height: number };
    await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await page.mouse.down();
    await page.mouse.move(grip.x - 200, grip.y + grip.height / 2, { steps: 5 });
    await page.mouse.up();
    await expect.poll(async () => Number(await page.getByRole("slider", { name: "Start of the clip" }).getAttribute("aria-valuenow"))).toBeLessThan(start - 3);
    await button(page, "Undo").click();
    await expect(page.getByRole("slider", { name: "Start of the clip" })).toHaveAttribute("aria-valuenow", String(start));
    // Outside the clip one can listen for a better part, and take the clip along.
    const note = page.getByText("Outside the clip");
    await expect(note).toBeHidden();
    await place.fill("40");
    await expect(note).toBeVisible();
    await button(page, "Play").click();
    await expect.poll(async () => Number(await place.inputValue())).toBeGreaterThan(40.2);
    await button(page, "Pause").click();
    await shoot(page, "editor-outside");
    await place.fill("40");
    await button(page, "Start here").click();
    await expect(page.getByLabel("Start", { exact: true })).toHaveValue("0:40.00");
    await expect(page.getByLabel("End", { exact: true })).toHaveValue("0:48.00");
    await expect(note).toBeHidden();
    // While it plays, a new end sends the song back to the start of the clip.
    await place.fill("20");
    await button(page, "Play").click();
    await expect.poll(async () => Number(await place.inputValue())).toBeGreaterThan(20.3);
    await button(page, "End here").click();
    await expect.poll(async () => Number(await place.inputValue())).toBeLessThan(16);
    await expect(note).toBeHidden();
    await expect(button(page, "Pause")).toBeVisible();
    expect(Number(await end.getAttribute("aria-valuenow"))).toBeGreaterThan(20.2);
    // The best part is heard from its first moment.
    await place.fill("4");
    await button(page, "Best 15 seconds").click();
    await expect.poll(async () => Number(await place.inputValue())).toBeGreaterThan(start - 0.1);
    expect(Number(await place.inputValue())).toBeLessThan(start + 5);
  });

  test("looks closer at the song, and the street follows the lamp", async ({ page }) => {
    await page.setViewportSize(sizes.desktop);
    await openEditor(page);
    const street = page.locator(".time");
    const left = () => street.evaluate((area) => Math.round(area.scrollLeft));
    const place = page.getByRole("slider", { name: "Place in the song" });
    await place.press("Home");
    for (let i = 0; i < 3; i += 1) await button(page, "Look closer at the song").click();
    await expect.poll(() => street.evaluate((area) => area.scrollWidth / area.clientWidth)).toBeGreaterThan(5);
    const box = (await street.boundingBox()) as { x: number; y: number; width: number };
    const before = await left();
    // Held at the edge, the lamp pulls the street along, and stays under the pointer.
    await page.mouse.move(box.x + box.width / 2, box.y + 60);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width - 6, box.y + 60, { steps: 5 });
    await expect.poll(left).toBeGreaterThan(before + 900);
    await shoot(page, "editor-closer");
    await page.mouse.up();
    const lamp = await place.evaluate((input: HTMLInputElement) => (Number(input.value) / Number(input.max)) * input.clientWidth);
    expect(Math.abs(lamp - (await left()) - (box.width - 6))).toBeLessThan(24);
    // The keys take it back, and the street comes along.
    await page.waitForTimeout(500);
    await place.press("Home");
    await expect.poll(left).toBe(0);
    for (let i = 0; i < 3; i += 1) await button(page, "Show more of the song").click();
    await expect.poll(() => street.evaluate((area) => area.scrollWidth - area.clientWidth)).toBeLessThanOrEqual(1);
  });

  test("lets the beat flash and zoom", async ({ page }) => {
    await page.setViewportSize(sizes.desktop);
    await openEditor(page);
    await tab(page, "Beat").click();
    await expect(page.locator(".tempo")).toHaveText("120 beats a minute");
    await pick(page, "Zoom and flash");
    const strength = page.getByRole("textbox", { name: "Strength" });
    await expect(strength).toBeEnabled();
    // Just after a beat the picture is brighter the stronger the flash is.
    await page.getByRole("slider", { name: "Place in the song" }).fill("28.05");
    await strength.fill("0");
    await strength.press("Enter");
    const calm = await seen(stage(page));
    await strength.fill("100");
    await strength.press("Enter");
    await expect.poll(async () => apart(calm, await seen(stage(page)))).toBeGreaterThan(8);
    await shoot(page, "editor-beat");
    await pick(page, "Double");
    await expect(page.locator(".tempo")).toHaveText("240 beats a minute");
  });

  test("keeps looks and carries them in a file", async ({ page }) => {
    await openEditor(page);
    await page.getByRole("button", { name: "Neon sign" }).click();
    await expect(page.getByRole("radio", { name: "Letters" })).toBeChecked();
    await page.getByLabel("Keep this look as").fill("Late bus");
    await button(page, "Keep").click();
    await expect(button(page, "Late bus")).toBeVisible();
    const file = await saved(page, () => button(page, "Save my looks as a file").click());
    expect(JSON.parse(file.bytes.toString("utf8")).looks[0].name).toBe("Late bus");
    await button(page, "Delete the look Late bus").click();
    await expect(button(page, "Late bus")).toHaveCount(0);
    await page.getByRole("button", { name: "Night show" }).click();
    await choose(page, () => button(page, "Open a file with looks").click(), { name: "looks.json", mimeType: "application/json", buffer: file.bytes });
    await expect(button(page, "Late bus")).toBeVisible();
    await expect(page.getByRole("radio", { name: "Letters" })).toBeChecked();
    // Looks that arrive before the panel with the others was open join them.
    await page.waitForTimeout(700);
    await page.goto("/editor/?panel=words");
    await expect(page.locator(".lines li")).toHaveCount(8);
    const [look] = JSON.parse(file.bytes.toString("utf8")).looks as { name: string }[];
    await drop(page, [{ name: "more looks.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ ...JSON.parse(file.bytes.toString("utf8")), looks: [{ ...look, name: "Early tram" }] })) }]);
    await expect(button(page, "Early tram")).toBeVisible();
    await expect(button(page, "Late bus")).toBeVisible();
  });

  for (const format of ["MP4", "WebM"] as const) {
    test(`makes a ${format} video that plays`, async ({ page }) => {
      test.setTimeout(180_000);
      const problems = watch(page);
      await page.setViewportSize(sizes.desktop);
      await openEditor(page, "/editor/?show=fireworks&shape=square");
      await shortClip(page);
      await page.keyboard.press("ControlOrMeta+s");
      const sheet = page.getByRole("dialog", { name: "Export video" });
      await expect(sheet).toBeVisible();
      const formats = sheet.getByRole("group", { name: "File" });
      await expect(formats).toBeVisible();
      await pick(formats, format);
      await pick(sheet, "720p");
      await expect(sheet.locator(".export-sum")).toContainText("720 × 720");
      await shoot(page, `editor-export-${format.toLowerCase()}`);
      expect(await serious(page)).toEqual([]);
      const most = await promised(sheet);
      const { name, bytes } = await saved(page, () => button(sheet, "Export video").click(), 150_000);
      expect(bytes.length).toBeLessThan(most);
      expect(name).toBe(format === "MP4" ? "After midnight.mp4" : "After midnight.webm");
      if (format === "MP4") expect(bytes.toString("latin1", 4, 8)).toBe("ftyp");
      else expect(bytes.subarray(0, 4)).toEqual(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
      await expect(page.getByRole("dialog", { name: "Your video is ready" })).toBeVisible();
      await page.waitForTimeout(500);
      await shoot(page, `editor-done-${format.toLowerCase()}`);
      await isShortClip(page, bytes, format === "MP4" ? "video/mp4" : "video/webm");
      if (format === "MP4") {
        // The video knows its title, also under another name.
        await button(page.getByRole("dialog"), "Close").click();
        await drop(page, [{ name: "clip 4.mp4", mimeType: "video/mp4", buffer: bytes }]);
        await expect(page.locator(".bar-song")).toContainText("clip 4.mp4", making);
        await tab(page, "Show").click();
        await expect(page.getByLabel("Song title")).toHaveValue("After midnight");
      }
      expect(problems).toEqual([]);
    });
  }

  test("films the clip where the browser cannot pack pictures itself", async ({ page }) => {
    test.setTimeout(180_000);
    const problems = watch(page);
    await page.addInitScript(() => {
      Reflect.deleteProperty(window, "VideoEncoder");
      const supports = MediaRecorder.isTypeSupported.bind(MediaRecorder);
      MediaRecorder.isTypeSupported = (type) => !type.includes("mp4") && supports(type);
    });
    await page.setViewportSize(sizes.desktop);
    await openEditor(page, "/editor/?show=fireworks&shape=square");
    await shortClip(page);
    await button(page, "Export video").click();
    const sheet = page.getByRole("dialog", { name: "Export video" });
    await expect(sheet).toContainText("it takes as long as the clip");
    // There is only one kind of file to choose.
    await expect(sheet.getByRole("group", { name: "File" })).toHaveCount(0);
    await pick(sheet, "720p");
    await shoot(page, "editor-export-live");
    const most = await promised(sheet);
    const { name, bytes } = await saved(page, () => button(sheet, "Export video").click(), 150_000);
    expect(bytes.length).toBeLessThan(most);
    expect(name).toBe("After midnight.webm");
    await expect(page.getByRole("dialog", { name: "Your video is ready" })).toBeVisible();
    await isShortClip(page, bytes, "video/webm");
    expect(problems).toEqual([]);
  });

  test("goes on with the video when its window is closed", async ({ page }) => {
    test.setTimeout(180_000);
    await openEditor(page, "/editor/?shape=square");
    await tab(page, "Clip").click();
    await button(page, "Best 30 seconds").click();
    await button(page, "Export video").click();
    const sheet = page.getByRole("dialog");
    await pick(sheet, "720p");
    // Stopping leads back to the settings.
    await button(sheet, "Export video").click();
    await button(sheet, "Stop").click();
    await expect(sheet.getByRole("heading", { name: "Export video" })).toBeVisible();
    const { name } = await saved(
      page,
      async () => {
        await button(sheet, "Export video").click();
        await expect(button(sheet, "Stop")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(sheet).toHaveCount(0);
        await expect(button(page, /^Making the video, \d+%$/)).toBeVisible();
        await shoot(page, "editor-making");
        // A small phone has no room for those words beside both arrows. It shows the number and a moon that gets full.
        await page.setViewportSize({ width: 320, height: 640 });
        await expect(page.locator(".bar-part")).toBeVisible();
        await expect(button(page, "Undo")).toBeVisible();
        await expect(button(page, /^Making the video, \d+%$/)).toBeVisible();
        expect(await overflow(page)).toEqual([]);
        await shoot(page, "editor-making-320");
        await page.setViewportSize(sizes.desktop);
      },
      150_000,
    );
    await expect(page.getByRole("status").filter({ hasText: `Saved ${name}` })).toBeVisible();
    // The result waits in the window.
    await button(page, "Export video").click();
    await expect(page.getByRole("dialog", { name: "Your video is ready" })).toBeVisible();
    await button(page.getByRole("dialog"), "Make another one").click();
    await expect(page.getByRole("dialog", { name: "Export video" })).toBeVisible();
  });

  test("saves the picture, the sound and the words on their own", async ({ page }) => {
    await openEditor(page);
    await tab(page, "Clip").click();
    await page.getByLabel("Start", { exact: true }).fill("8");
    await page.getByLabel("Start", { exact: true }).press("Enter");
    await page.getByLabel("End", { exact: true }).fill("12");
    await page.getByLabel("End", { exact: true }).press("Enter");
    await button(page, "Export video").click();
    const sheet = page.getByRole("dialog", { name: "Export video" });
    const picture = await saved(page, () => button(sheet, "This picture as PNG").click());
    expect([picture.bytes.readUInt32BE(16), picture.bytes.readUInt32BE(20)]).toEqual([1920, 1080]);
    await expect(sheet.getByRole("status")).toContainText("Saved After midnight.png");
    await shoot(page, "editor-export-saved");
    const sound = await saved(page, () => button(sheet, "The sound as WAV").click());
    expect(sound.bytes.toString("latin1", 0, 4)).toBe("RIFF");
    expect(sound.bytes.length).toBe(44 + 4 * 48_000 * 4);
    const words = await saved(page, () => button(sheet, "The words as .srt").click());
    expect(words.name).toBe("After midnight.srt");
    await expect(sheet.getByRole("status")).toContainText("Saved After midnight.srt");
    expect(words.bytes.toString("utf8")).toContain("The fridge is humming in A minor");
  });

  test("works on a phone", async ({ browser }) => {
    test.setTimeout(180_000);
    const context = await browser.newContext({ viewport: sizes.phone, hasTouch: true, isMobile: true, locale: "en-US", acceptDownloads: true });
    const page = await context.newPage();
    const problems = watch(page);
    await openEditor(page);
    await shoot(page, "editor-phone-ready");
    await expect(button(page, "Export video")).toBeInViewport();
    await expect(video(page)).toBeInViewport();
    // A finger that goes up scrolls the page wherever it starts: on the stage, or on a line of the words.
    const line = (await page.locator(".time-line").nth(3).boundingBox()) as { x: number; y: number };
    for (const from of [{ x: 200, y: 200 }, { x: line.x + 8, y: line.y + 12 }]) {
      await swipe(page, from, { x: 5, y: -180 });
      await expect.poll(() => scrolled(page)).toBeGreaterThan(80);
      await expect(video(page)).toBeInViewport({ ratio: 1 });
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await expect.poll(() => scrolled(page)).toBe(0);
    }
    // A finger leaves nothing behind: the lamp has its own colour again.
    await button(page, "Play").tap();
    await button(page, "Pause").tap();
    await expect(button(page, "Play")).toHaveCSS("background-color", "rgb(255, 228, 92)");
    // Undo and Redo leave their room to the others until there is something to take back.
    await expect(page.locator(".bar-steps")).toBeHidden();
    await pick(page, "Terrain");
    await button(page, "Undo").tap();
    await expect(page.getByRole("radio", { name: "Orbit" })).toBeChecked();
    await button(page, "Redo").tap();
    await expect(page.getByRole("radio", { name: "Terrain" })).toBeChecked();
    for (const name of ["Words", "Beat", "Backdrop", "Clip"]) {
      await tab(page, name).tap();
      await page.waitForTimeout(250);
      await shoot(page, `editor-phone-${name.toLowerCase()}`);
      expect(await overflow(page), name).toEqual([]);
    }
    // The bars of the browser take their share. The page scrolls below the stage then.
    await page.setViewportSize({ width: 390, height: 664 });
    await tab(page, "Show").tap();
    await button(page, "Open a file with looks").scrollIntoViewIfNeeded();
    for (const part of [video(page), button(page, "Play"), button(page, "Export video"), tab(page, "Clip")]) await expect(part).toBeInViewport({ ratio: 1 });
    await shoot(page, "editor-phone-scrolled");
    await tab(page, "Clip").tap();
    const above = (await page.locator(".hall-top").boundingBox()) as { y: number; height: number };
    const heading = (await page.getByRole("heading", { name: "Shape" }).boundingBox()) as { y: number };
    expect(heading.y, "another tab starts right below the stage").toBeGreaterThanOrEqual(above.y + above.height);
    expect(heading.y).toBeLessThan(above.y + above.height + 60);
    await page.getByLabel("Length", { exact: true }).fill("1");
    await page.getByLabel("Length", { exact: true }).press("Enter");
    await button(page, "Export video").tap();
    const sheet = page.getByRole("dialog", { name: "Export video" });
    await pick(sheet, "720p");
    await saved(page, () => button(sheet, "This picture as PNG").tap());
    await expect(sheet.getByRole("status")).toContainText("Saved After midnight.png");
    await expect(sheet.getByRole("status")).toBeInViewport({ ratio: 1 });
    await shoot(page, "editor-phone-export");
    const { bytes } = await saved(page, () => button(sheet, "Export video").tap(), 150_000);
    expect(bytes.length).toBeGreaterThan(20_000);
    await page.waitForTimeout(500);
    await shoot(page, "editor-phone-done");
    await button(page.getByRole("dialog"), "Close").tap();
    await tab(page, "Words").tap();
    await button(page, "Tap along").tap();
    await page.waitForTimeout(600);
    await shoot(page, "editor-phone-tapping");
    for (const name of ["Tap", "One line back", "Finish here", "Cancel"]) await expect(button(page, name)).toBeInViewport({ ratio: 1 });
    await button(page, "Cancel").tap();
    await page.waitForTimeout(900);
    await page.reload();
    await expect(button(page, "Play")).toBeEnabled(making);
    await expect(page.getByRole("radio", { name: "Terrain" })).toBeChecked();
    expect(problems).toEqual([]);
    await context.close();
  });

  for (const theme of ["light", "dark"] as const) {
    test(`is accessible in every panel in ${theme}`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
      await page.setViewportSize(sizes.desktop);
      await openEditor(page);
      for (const name of ["Show", "Words", "Beat", "Backdrop", "Clip"]) {
        await tab(page, name).click();
        expect(await serious(page), name).toEqual([]);
        if (theme === "dark") await shoot(page, `editor-dark-${name.toLowerCase()}`);
      }
    });
  }

  test("reads from right to left, and in long words", async ({ page }) => {
    for (const [lang, size] of [["ar", "desktop"], ["de", "phone"], ["ja", "phone"]] as const) {
      await page.setViewportSize(sizes[size]);
      await page.goto(`/editor/?lang=${lang}`);
      await page.waitForFunction((wanted) => document.documentElement.lang === wanted, lang);
      await expect(page.locator(".transport-play[data-tuning]")).toHaveCount(0, making);
      await settle(page);
      await shoot(page, `editor-${lang}-${size}`);
      expect(await overflow(page), lang).toEqual([]);
      await page.goto("/");
      await settle(page, 900);
      await shoot(page, `home-${lang}-${size}`);
    }
  });
});

/** Its street has been drawn, and nothing sticks out, on a desktop and on a phone. */
async function onBothSizes(page: Page, name: string): Promise<void> {
  for (const size of ["phone", "desktop"] as const) {
    await page.setViewportSize(sizes[size]);
    await expect.poll(() => page.locator(".lost > img").evaluate((street: HTMLImageElement) => street.naturalWidth)).toBeGreaterThan(0);
    await settle(page);
    expect(await overflow(page), size).toEqual([]);
    await shoot(page, `${name}-${size}`);
  }
}

for (const colorScheme of ["light", "dark"] as const) {
  test(`stays readable under the pointer, ${colorScheme}`, async ({ browser }) => {
    test.setTimeout(180_000);
    const context = await browser.newContext({ viewport: sizes.desktop, colorScheme, reducedMotion: "reduce", locale: "en-US" });
    const page = await context.newPage();
    const weak: string[] = [];
    let looked = 0;
    const sweep = async (area: string) => {
      for (const one of await page.locator(`${area} :is(a, button:enabled, label, summary)`).filter({ visible: true }).all()) {
        // What lies under something else cannot be hovered. It is looked at as it is.
        await one.hover({ timeout: 700 }).catch(() => undefined);
        const found = await one.evaluate(faint, undefined, { timeout: 2000 }).catch(() => null);
        if (found) weak.push(`${new URL(page.url()).pathname} ${found}`);
        looked += 1;
      }
    };
    await openEditor(page);
    await sweep(".studio :is(.bar, .shows, .transport)");
    for (const name of ["Show", "Words", "Beat", "Backdrop", "Clip"]) {
      await tab(page, name).click();
      await sweep(".panel");
    }
    for (const address of ["/", "/guide/", "/faq/", "/privacy/"]) {
      await page.goto(address);
      await settle(page);
      await sweep("body");
    }
    expect(weak).toEqual([]);
    expect(looked).toBeGreaterThan(150);
    await context.close();
  });
}

test("says so when a page fails, and tries again", async ({ page }) => {
  // Nothing can be drawn on this page until somebody mends it.
  await page.addInitScript(() => {
    const Real = window.ResizeObserver;
    const stage = { broken: true, failures: 0 };
    Object.assign(window, { stage });
    window.ResizeObserver = class extends Real {
      constructor(act: ResizeObserverCallback) {
        if (stage.broken) {
          stage.failures += 1;
          throw new Error("No light on this stage");
        }
        super(act);
      }
    };
  });
  type Dark = { stage: { broken: boolean; failures: number } };
  const failures = () => page.evaluate(() => (window as unknown as Dark).stage.failures);
  await page.setViewportSize(sizes.desktop);
  await page.goto("/guide/");
  const title = page.getByRole("heading", { level: 1 });
  await expect(title).toHaveText("The lights went out");
  expect(await serious(page)).toEqual([]);
  await onBothSizes(page, "page-failed");
  // The old page stays until the new one is there, so only the failures tell that it was tried again.
  const before = await failures();
  await button(page, "Try again").click();
  await expect.poll(failures).toBeGreaterThan(before);
  await expect(title, "still broken").toHaveText("The lights went out");
  await page.evaluate(() => {
    (window as unknown as Dark).stage.broken = false;
  });
  await button(page, "Try again").click();
  await expect(title).toHaveText("How it works");
  await expect(page.locator(".bill canvas").first()).toBeAttached();
});

test("shows the way back from an address that does not exist", async ({ page }) => {
  await page.setViewportSize(sizes.desktop);
  const answer = await page.goto("/no-such-show/");
  expect(answer?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("No show at this address");
  expect(await serious(page)).toEqual([]);
  await onBothSizes(page, "page-not-found");
  await page.getByRole("link", { name: "Go to the first page" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Give your song a light show");
});

test.describe("on a later visit", () => {
  // The copy of the app on the device stays out of the way of all other tests.
  test.use({ serviceWorkers: "allow" });
  test("makes and hears songs in the background, also without a connection", async ({ page, context }) => {
    test.setTimeout(150_000);
    await page.addInitScript(() => {
      const workers = { started: 0, failed: 0 };
      Object.assign(window, { workers });
      const Real = window.Worker;
      window.Worker = class extends Real {
        constructor(address: string | URL, options?: WorkerOptions) {
          super(address, options);
          workers.started += 1;
          this.addEventListener("error", () => {
            workers.failed += 1;
          });
        }
      };
    });
    const workers = () => page.evaluate(() => (window as unknown as { workers: { started: number; failed: number } }).workers);
    await openEditor(page);
    expect(await workers()).toEqual({ started: 1, failed: 0 });
    await page.waitForFunction(() => document.documentElement.dataset.offline === "ready", undefined, { timeout: 50_000 });
    await context.setOffline(true);
    await page.reload();
    await expect(button(page, "Play")).toBeEnabled(making);
    // A worker that fails would leave the whole work to the page, which would stand still.
    expect(await workers()).toEqual({ started: 1, failed: 0 });
    await drop(page, [{ ...wav(2), name: "two notes.wav" }]);
    await expect(page.locator(".bar-song")).toContainText("two notes.wav", making);
    await expect(button(page, "Play")).toBeEnabled(making);
    expect(await workers()).toEqual({ started: 2, failed: 0 });
  });
});

test("forgets everything when asked to", async ({ page }) => {
  await openEditor(page);
  await page.waitForTimeout(1200);
  await drop(page, [{ ...wav(2), name: "kettle.wav" }, png(64, 64, () => [40, 60, 120, 255], "roof.png")]);
  await expect(page.locator(".filename")).toHaveText("roof.png", making);
  await expect(page.locator(".bar-saved")).toHaveText("Kept on this device");
  await expect.poll(() => kept(page)).toEqual(["soundcanvas", "soundcanvas-picture", "soundcanvas-song"]);
  // What no longer belongs to the work is not kept either.
  await button(page, "Use the sample song").click();
  await expect.poll(() => kept(page)).toEqual(["soundcanvas", "soundcanvas-picture"]);
  await tab(page, "Show").click();
  await pick(page, "Record");
  await expect(page.locator(".bar-saved")).toHaveText("Saving");
  await expect(page.locator(".bar-saved")).toHaveText("Kept on this device");
  await page.goto("/privacy/");
  await button(page, "Clear saved work").click();
  await settle(page);
  expect(await kept(page)).toEqual([]);
  await shoot(page, "privacy-cleared");
  await page.goto("/editor/");
  await expect(button(page, "Play")).toBeEnabled(making);
  await expect(page.getByRole("radio", { name: "Orbit" })).toBeChecked();
});
