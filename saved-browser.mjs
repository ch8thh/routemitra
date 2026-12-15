import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    page.setDefaultTimeout(8000);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e));
    let mode = "missing";
    await page.route("**/api/config", (route) => {
      if (mode === "missing")
        return route.fulfill({ status: 404, body: "No API" });
      if (mode === "partial")
        return route.fulfill({ json: { otp: true, ready: false } });
      return route.continue();
    });
    await page.goto(process.env.BASE_URL || "http://127.0.0.1:3012", {
      waitUntil: "domcontentloaded",
    });
    await page.getByText("Popular journeys").waitFor();
    assert.equal(await page.locator("select option").count(), 14);
    assert((await page.locator(".leaflet-overlay-pane path").count()) > 0);
    await page.getByRole("button", { name: "Swap" }).click();
    assert.equal(await page.locator("select").inputValue(), "1");
    await page.locator("select").selectOption("10");
    await page
      .locator("ol")
      .getByText("Majestic", { exact: false })
      .first()
      .waitFor();
    assert.match(await page.locator("ol").innerText(), /Purple Line/);
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    mode = "full";
    await page.getByRole("button", { name: "Check full planner" }).click();
    await page.getByText("Plan your commute").waitFor();
    mode = "partial";
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await page.getByText("Popular journeys").waitFor();
    mode = "full";
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await page.getByText("Plan your commute").waitFor();
    assert.deepEqual(errors, []);
    console.log("Saved and full mode switching passed", width);
    await page.close();
  }
} finally {
  await browser.close();
}
