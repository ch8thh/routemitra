import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const tap = (name) => page.getByRole("button", { name, exact: true }).tap();
  await page.goto(process.env.BASE_URL || "http://127.0.0.1:3000", {
    waitUntil: "domcontentloaded",
  });
  const manifest = await page
    .locator('link[rel="manifest"]')
    .getAttribute("href");
  const details = await (
    await page.request.get(new URL(manifest, page.url()).href)
  ).json();
  assert.equal(details.display, "standalone");
  for (const icon of details.icons) {
    const response = await page.request.get(new URL(icon.src, page.url()).href);
    assert.equal(response.headers()["content-type"], "image/png");
  }
  await tap("Continue as guest");
  const map = page.locator("aside");
  await page.locator(".leaflet-container").waitFor();
  const fits = async () => {
    const result = await page.evaluate(async () => {
      await document.fonts.ready;
      const panel = document.querySelector(".panel");
      const nav = document.querySelector("nav").getBoundingClientRect();
      const tabs = [...document.querySelectorAll("nav button")];
      return {
        fits:
          document.documentElement.scrollWidth <= innerWidth &&
          panel.scrollWidth <= panel.clientWidth,
        reachable:
          nav.bottom <= innerHeight + 1 &&
          panel.getBoundingClientRect().bottom <= nav.top + 1,
        targets:
          tabs.length === 5 &&
          tabs.every(
            (b) => b.offsetHeight >= 44 && b.scrollWidth <= b.clientWidth,
          ),
      };
    });
    assert.deepEqual(
      result,
      { fits: true, reachable: true, targets: true },
      JSON.stringify(page.viewportSize()) + JSON.stringify(result),
    );
  };
  for (const [width, height] of [
    [320, 568],
    [390, 844],
    [844, 390],
    [768, 1024],
  ]) {
    await page.setViewportSize({ width, height });
    await fits();
    await page.screenshot({ path: "/tmp/mobile-" + width + ".png" });
    const area = async () => {
      const b = await map.boundingBox();
      return b.width * b.height;
    };
    const before = await area();
    await tap("Expand map");
    assert.ok((await area()) > before);
    await tap("Reduce map");
    await tap("Pin From");
    assert.ok((await area()) > before);
    await tap("Cancel");
    await tap("Community");
    assert.ok(await map.isHidden());
    assert.equal(await page.locator("form.signin").count(), 0);
    await page.getByRole("tab", { name: "Route feedback" }).waitFor();
    await page.getByRole("tab", { name: "Live updates" }).tap();
    await page.getByRole("button", { name: "Road / area alert" }).waitFor();
    await fits();
    await tap("Dashboard");
    assert.equal(await page.locator("form.signin").count(), 0);
    await page.getByText("Sign in to access your dashboard").waitFor();
    await tap("Profile");
    await page.locator("form.signin").waitFor();
    await tap("Plan");
    await tap("ಕನ್ನಡ");
    await fits();
    await tap("English");
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
