import { checkJourney } from "./journey-check.mjs";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    page.setDefaultTimeout(35000);
    page.on("pageerror", console.error);
    await page.goto(process.env.BASE_URL || "http://127.0.0.1:3000", {
      waitUntil: "domcontentloaded",
    });
    const guest = page.getByRole("button", { name: "Continue as guest" });
    await guest.or(page.locator(".flag")).first().waitFor();
    if (await guest.isVisible()) await guest.click();
    await page.locator(".flag").filter({ hasText: "Reclaim" }).waitFor();
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).click();
    async function choose(label, text) {
      await page.getByLabel(label, { exact: true }).fill(text);
      await page
        .locator(".match")
        .filter({ hasText: text + " Metro" })
        .first()
        .click();
    }
    await choose("From", "Indiranagar");
    await page.getByLabel("Travel time").selectOption("Depart at");
    const day = new Date(Date.now() + 86400000 + 19800000)
      .toISOString()
      .slice(0, 10);
    await page.locator("[type=datetime-local]").fill(day + "T08:00");
    async function search() {
      await click("Find routes");
      await page.locator(".option").first().click();
      await checkJourney(page, 0);
      if ((await page.locator(".option").count()) > 1) {
        await page.locator(".option").nth(1).click();
        await checkJourney(page, 1);
        await page.locator(".option").nth(1).click();
        assert.equal(await page.locator(".timeline").count(), 0);
        await page.locator(".option").first().click();
        await checkJourney(page, 0);
      }
      assert((await page.locator(".leaflet-overlay-pane path").count()) > 0);
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      console.log(width, await page.locator(".option").first().innerText());
    }
    await search();
    await click("Swap");
    await search();
    await choose("From", "Jayanagar");
    await page.getByText("Modes & preferences").click();
    await click("Bus");
    await search();
    const detail = await page
      .locator("#results article ol")
      .first()
      .innerText();
    assert.match(detail, /Majestic/);
    assert.match(detail, /Purple Line/);
    assert.match(detail, /Green Line/);
    await page.close();
  }
} finally {
  await browser.close();
}
