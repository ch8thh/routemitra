import { chromium } from "playwright";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const base = process.env.BASE_URL || "http://127.0.0.1:3978";
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
});
try {
  const ctx = await browser.newContext({
    viewport: { width: 390, height: 844 },
  });
  const p = await ctx.newPage();
  const button = (name) => p.getByRole("button", { name, exact: true });
  const password = p.locator("[name=password]");
  const email = process.env.TEST_EMAIL || randomUUID() + "@example.invalid",
    pass = randomUUID();
  await p.goto(base, { waitUntil: "domcontentloaded" });
  await button("Sign in").waitFor();
  await p.evaluate(() => document.fonts.ready);
  const icon = await p.locator("link[rel=icon]").getAttribute("href");
  assert.equal((await p.request.get(new URL(icon, base).href)).status(), 200);
  for (const width of [390, 1440]) {
    await p.setViewportSize({ width, height: 844 });
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await p.screenshot({ path: "/tmp/entry" + width + ".png" });
  }
  assert.equal(await password.getAttribute("type"), "password");
  await button("Show password").click();
  assert.equal(await password.getAttribute("type"), "text");
  await button("Hide password").click();
  assert.equal(await password.getAttribute("type"), "password");
  await button("Create account").click();
  const fill = async () => {
    await p.locator("[name=email]").fill(email);
    await password.fill(pass);
  };
  await fill();
  await button("Register").click();
  await button("Dashboard").waitFor();
  const cookie = async () =>
    (await ctx.cookies()).find((c) => c.name === "mitra");
  assert.equal((await cookie()).expires, -1);
  await p.locator("nav").getByRole("button", { name: "Profile", exact: true }).click();
  await button("Sign out").click();
  await button("Sign in").waitFor();
  assert.equal(await cookie(), undefined);
  await fill();
  await p.getByLabel(/Remember me/).check();
  await button("Sign in").click();
  await button("Dashboard").waitFor();
  assert(
    Math.abs((await cookie()).expires - Date.now() / 1000 - 2592000) < 120,
  );
  const reopened = await browser.newContext({
    storageState: await ctx.storageState(),
  });
  const home = await reopened.newPage();
  await home.goto(base, { waitUntil: "domcontentloaded" });
  await home.getByRole("button", { name: "Dashboard", exact: true }).waitFor();
  await reopened.close();
  await p.reload({ waitUntil: "domcontentloaded" });
  await p.locator("nav").getByRole("button", { name: "Profile", exact: true }).click();
  await button("Sign out").click();
  await button("Continue as guest").click();
  await button("Dashboard").waitFor();
  console.log(
    "Sign in, session lifetime, remember me, logout, guest, favicon and password visibility passed",
  );
} finally {
  await browser.close();
}
