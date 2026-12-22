import { chromium } from "playwright";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
const url = "http://127.0.0.1:" + (process.env.PORT || 3000);
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({
      viewport: { width, height: 900 },
      permissions: [],
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(10000);
    const click = (name) =>
      page.getByRole("button", { name, exact: true }).click();
    const fits = async () =>
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
    await page.goto(url, { waitUntil: "domcontentloaded" });
    await click("ಕನ್ನಡ");
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByText("ಅತಿಥಿಯಾಗಿ ಮುಂದುವರಿಯಿರಿ").waitFor();
    await fits();
    await click("English");
    await click("Create account");
    await page.locator("[name=email]").fill(randomUUID() + "@example.org");
    await page.locator("[name=password]").fill(randomUUID());
    await click("Register");
    await click("Indiranagar Metro");
    await page.waitForFunction(
      () =>
        document.querySelector(".field input")?.value === "Indiranagar Metro",
    );
    await click("Dashboard");
    await click("Save start, campus & service");
    await page.getByText("To MSRIT", { exact: true }).waitFor();
    if (width === 390) {
      assert.ok(await page.locator("aside").isHidden());
      await click("Pin Private home, hostel or PG");
      await page.locator("aside").waitFor();
      await click("Cancel");
      assert.ok(await page.locator("aside").isHidden());
      page.once("dialog", (dialog) => dialog.dismiss());
      await click("Delete commute");
      await page.getByText("To MSRIT", { exact: true }).waitFor();
    }
    await page
      .locator("nav")
      .getByRole("button", { name: "Profile", exact: true })
      .click();
    await page.locator("[name=name]").fill("Student");
    await page.locator("[name=branch]").fill("CSE");
    await page.locator("[name=year]").fill("3");
    await page.locator("[name=budget]").fill("100");
    await page.locator("[name=evening]").fill("00:00");
    await click("Save preferences");
    await page.getByText("Preferences saved").waitFor();
    await click("Dashboard");
    await page.getByText("Hello, Student").waitFor();
    await page.getByText(/Evening travel/).waitFor();
    await page.locator("header").getByText("ಕನ್ನಡ").click();
    await page.getByText("ಈ ವಾರ", { exact: false }).waitFor();
    await fits();
    await page.locator("header").getByText("English").click();
    await click("Back home");
    await page.locator(".option").first().click();
    await page.getByRole("button", { name: /Report bus · Demo C/ }).click();
    assert.equal(
      await page.getByLabel("Bus route", { exact: true }).inputValue(),
      "Demo C",
    );
    await page.getByLabel("Report type").selectOption("Delayed");
    await page.getByLabel(/Delay in minutes/).fill("7");
    await click("Send report");
    await page.getByText("Report sent").waitFor();
    await click("Plan");
    await click("Start trip");
    await click("Near-stop alerts");
    await page.getByText(/Advance manually/).waitFor();
    await click("Next step");
    await page.reload({ waitUntil: "domcontentloaded" });
    await page.getByText(/2 \/ 4/).waitFor();
    await click("Create private link");
    const link = await page.getByLabel("Copy private link").inputValue();
    const recipient = await browser.newPage();
    await recipient.goto(link);
    await recipient.getByText("On trip").waitFor();
    await recipient.getByText("No location shared").waitFor();
    await click("Mark arrived & revoke");
    await page.getByText("Rate your route").waitFor();
    await page.getByLabel(/Short note/).fill("Comfortable bus and easy transfer");
    await click("Submit feedback");
    await page.getByText(/Route feedback posted/).waitFor();
    await page.getByText(/Completed trip/).waitFor();
    await recipient.reload();
    await recipient.getByText(/Expired, revoked/).waitFor();
    await recipient.close();
    await page.getByLabel("Actual ₹ paid").fill("85");
    await click("Confirm expense");
    await page.getByText(/Approaching budget/).waitFor();
    await click("Community");
    await page.getByText("Student · Year 3").first().waitFor();
    await page.getByText("Comfortable bus and easy transfer").first().waitFor();
    await page.reload({ waitUntil: "domcontentloaded" });
    await click("Dashboard");
    await page.getByText(/Approaching budget/).waitFor();
    await fits();
    assert.deepEqual(errors, []);
    await page.close();
    console.log("Capstone flow passed", width);
  }
} finally {
  await browser.close();
}
