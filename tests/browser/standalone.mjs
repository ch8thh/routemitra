import { chromium } from "playwright";
import assert from "node:assert/strict";
import { checkJourney } from "./journey-check.mjs";
const base = process.env.BASE_URL || "https://routemitra-six.vercel.app";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [],
    privateHosts = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    const host = new URL(r.url()).hostname;
    if (
      /^(localhost|127\.|192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\])/.test(
        host,
      ) &&
      host !== new URL(base).hostname
    )
      privateHosts.push(host);
  });
  await page.route("**/api/**", (r) => r.abort());
  await page.goto(base, { waitUntil: "domcontentloaded" });
  const day = new Date(Date.now() + 86400000 + 19800000)
    .toISOString()
    .slice(0, 10);
  const choose = async (label, text) => {
    await page.getByLabel(label, { exact: true }).fill(text);
    await page
      .locator(".match")
      .filter({ hasText: text + " Metro" })
      .first()
      .click();
  };
  await choose("From", "Indiranagar");
  await page.locator("select").first().selectOption("Arrive by");
  await page.locator("[type=datetime-local]").fill(day + "T09:00");
  const search = async () => {
    await page.getByRole("button", { name: "Find routes" }).click();
    const card = page.locator(".option").first();
    await card.click();
    await checkJourney(page, 0);
    const text = await card.innerText();
    console.log(text);
    const end = text.match(/– (\d\d:\d\d)/);
    assert.ok(end && end[1] <= "09:00");
  };
  await search();
  await choose("To", "Halasuru");
  await search();
  assert.match(
    await page.locator(".option").first().innerText(),
    /Purple Line/,
  );
  assert.deepEqual(privateHosts, []);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
