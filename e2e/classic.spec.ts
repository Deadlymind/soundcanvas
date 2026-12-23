// What somebody has open in one design is still there after a look at the other. Runs with both designs behind the real web server.
import { expect, type Page, test } from "@playwright/test";
import { button, cookie, listen, open, press, shows, stored } from "./both/steps";
import { wav } from "./samples";

/** The sample song is made on the device, which takes a while on a busy machine. */
const making = { timeout: 40_000 };
const shoot = (page: Page, name: string) => page.screenshot({ path: `../.shots/classic-${name}.jpg`, type: "jpeg", quality: 82 });
const play = (page: Page) => page.getByRole("button", { name: "Play", exact: true });

async function choose(page: Page, name: string, seconds: number): Promise<void> {
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: /^(Open a song|Choose audio)$/ }).click()]);
  await chooser.setFiles({ ...wav(seconds), name });
}

test("a video goes on in the new design after a look at the classic one, and that one keeps nothing", async ({ page, context }) => {
  test.setTimeout(180_000);
  const faults = listen(page);
  // A song with a show, a title and a line, made in the new design.
  await open(page, "/editor/", "new");
  await expect(play(page)).toBeEnabled(making);
  await page.waitForTimeout(1200);
  await choose(page, "kettle.wav", 6);
  const asLeft = async (one: Page) => {
    await expect(one.locator(".bar-song")).toContainText("kettle.wav", making);
    await expect(one.getByLabel("Song title")).toHaveValue("Kettle at three");
    await expect(one.getByRole("radio", { name: "Terrain" })).toBeChecked();
    // Its file is still there, too.
    await expect(play(one)).toBeEnabled(making);
  };
  await expect(page.locator(".bar-song")).toContainText("kettle.wav", making);
  await page.getByRole("radio", { name: "Terrain" }).check({ force: true });
  await page.getByLabel("Song title").fill("Kettle at three");
  // The export window remembers its last choice on its own.
  await page.getByRole("button", { name: "Export video" }).click();
  await page.getByRole("dialog").getByRole("radio", { name: "720p" }).check({ force: true });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(900);
  await expect(page.locator(".bar-saved")).toHaveText("Kept on this device");
  await asLeft(page);
  const before = await stored(page);
  expect(Object.keys(before)).toEqual(["local soundcanvas-export"]);
  await shoot(page, "1-new");

  // In the classic design another song lies on the table. It stores nothing, so the button leaves it open and takes a tab of its own.
  await open(page, "/editor/", "classic");
  const title = page.getByLabel("Track title");
  await choose(page, "toaster.wav", 4);
  await expect(title).toHaveValue("toaster", making);
  await title.fill("Toast at five");
  expect(await stored(page), "the classic design writes nothing").toEqual(before);
  await shoot(page, "2-classic");
  const opening = context.waitForEvent("page");
  await button(page, "classic").filter({ visible: true }).first().click();
  const beside = await opening;
  const there = listen(beside);
  await shows(beside, "new");
  await asLeft(beside);
  await shoot(beside, "3-new-again");
  await expect(title).toHaveValue("Toast at five");

  // There and back in one tab: the new design has written everything down before it goes.
  await press(beside, "new");
  await press(beside, "classic");
  await asLeft(beside);
  expect([...faults, ...there]).toEqual([]);
});

test("a link to a show opens the new design for this visit", async ({ page, context }) => {
  test.setTimeout(120_000);
  const faults = listen(page);
  await page.goto("/");
  await shows(page, "classic");
  // The first page of the new design has had such links since the days when it stood here alone.
  await page.goto("/editor/?show=fireworks&shape=square&panel=clip");
  await shows(page, "new");
  await expect(page.getByRole("radio", { name: /^Square/ })).toBeChecked();
  await expect(page.getByRole("radio", { name: "Fireworks" })).toBeChecked();
  await expect(page).toHaveURL((address) => address.pathname === "/editor/" && address.search === "");
  expect(await cookie(context)).toMatchObject([{ value: "new-visit", expires: -1 }]);
  // Whoever asks for the classic design gets it, show or not.
  await page.goto("/editor/?show=fireworks&look=classic");
  await shows(page, "classic");
  await expect(page).toHaveURL((address) => address.pathname === "/editor/" && address.search === "");
  expect(await cookie(context)).toEqual([]);
  expect(faults).toEqual([]);
});
