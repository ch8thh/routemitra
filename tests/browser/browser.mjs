import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({
      viewport: { width, height: 900 },
      permissions: [],
    });
    page.setDefaultTimeout(5000);
    page.on("pageerror", console.error);
    await page.goto(process.env.BASE_URL || "http://127.0.0.1:3000", {
      waitUntil: "domcontentloaded",
    });
    await page.getByRole("button", { name: "Continue as guest" }).click();
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).click();
    await click("Device location");
    await page.getByText(/Location unavailable/).waitFor();
    await click("Pin From");
    await click("Set origin at centre");
    await page.getByLabel("From", { exact: true }).fill("Indira");
    await page.locator(".match").first().click();
    await page.waitForTimeout(700);
    await page.screenshot({ path: "/tmp/rm" + width + ".png" });
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await click("Find routes");
    const path = () =>
      page.locator(".leaflet-overlay-pane path").nth(1).getAttribute("d");
    const before = await path();
    await page.locator(".option").nth(1).click();
    assert.notEqual(await path(), before);
    await page.getByText(/Wait 2 min/).waitFor();
    await click("Swap");
    await click("Find routes");
    await page.locator(".option").first().click();
    await click("Sign in for trip mode");
    await click("Go to Profile");
    await page
      .locator("[name=email]")
      .fill("user" + Date.now() + "@example.org");
    await page.locator("[name=password]").fill("test-password-123");
    await click("Create account");
    await click("Register");
    await click("Plan");
    await click("Start trip");
    await page.context().grantPermissions(["geolocation"]);
    await page
      .context()
      .setGeolocation({ latitude: 13.02774, longitude: 77.5696 });
    await click("Near-stop alerts");
    await page.getByText(/Within about/).waitFor();
    await click("Next step");
    await click("Create private link");
    await page.getByLabel("Copy private link").waitFor();
    await click("Revoke link");
    await click("End trip");
    await click("Plan");
    await click("Swap");
    await click("Dashboard");
    await click("Save start, campus & service");
    await page.getByLabel("Actual ₹ paid").fill("25");
    await page.getByRole("combobox", { name: "Mode" }).selectOption("Bus");
    await click("Confirm expense");
    await page.getByText("Spending · ₹25.00").waitFor();
    await page.getByLabel("Your pass or card ₹").fill("500");
    await page.getByText(/600.00 saved/).waitFor();
    await page.reload();
    await click("Dashboard");
    await page.getByText("Spending · ₹25.00").waitFor();
    await click("To MSRIT");
    await page.locator(".option").first().waitFor();
    console.log("passed", width);
    await page.close();
  }
} finally {
  await browser.close();
}
