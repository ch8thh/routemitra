import { chromium } from "playwright";
import assert from "node:assert/strict";

const base = "https://routemitra-six.vercel.app";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const post = async (action, data = {}, status = 200) => {
    const res = await page.request.post(base + "/api/" + action, { data });
    assert.equal(res.status(), status, action);
    return res.json();
  };
  const config = await post("config");
  assert.ok(config.browser && config.ready && !config.user);
  await post("me", {}, 401);
  const tips = await post("tips", { campus: "MSRIT" });
  assert.ok(Array.isArray(tips));
  const evidence = await post("evidence", {
    service: ["401-K", "MSRIT", "Mahalakshmi"],
  });
  assert.ok(
    Array.isArray(evidence.reports) && Number.isInteger(evidence.count),
  );
  const alerts = await post("alerts", { campus: "MSRIT" });
  assert.ok(Array.isArray(alerts));
  const feedbacks = await post("feedbacks", { campus: "MSRIT" });
  assert.ok(Array.isArray(feedbacks.summaries) && Array.isArray(feedbacks.items));
  console.log(
    "Production API passed configuration, private access, community tips, feedback, road alerts and bus evidence",
  );
  await page.goto(base, { waitUntil: "domcontentloaded" });
  const click = (name) =>
    page.getByRole("button", { name, exact: true }).click();
  await click("ಕನ್ನಡ");
  await page.reload({ waitUntil: "domcontentloaded" });
  await click("ಅತಿಥಿಯಾಗಿ ಮುಂದುವರಿಯಿರಿ");
  await page.getByText("ಪ್ರಯಾಣ ಯೋಜಿಸಿ", { exact: true }).waitFor();
  await click("English");
  await click("Community");
  await page.getByRole("tab", { name: "Live updates", exact: true }).click();
  await page.getByRole("button", { name: "One bus", exact: true }).click();
  await page
    .getByRole("heading", { name: "Report bus", exact: true })
    .waitFor();
  await page.getByText("Sign in from Profile to report a bus.").waitFor();
  assert.deepEqual(errors, []);
  console.log(
    "Production Kannada persistence, English switch and guest reporting access passed",
  );
} finally {
  await browser.close();
}
