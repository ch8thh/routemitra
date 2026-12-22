import { build } from "vite";
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
test("English and Kannada React markup preserves service names and control values", async (t) => {
  const dir = mkdtempSync("node_modules/.rm-render-");
  t.after(() => {
    rmSync(dir, { recursive: true, force: true });
    delete globalThis.document;
    delete globalThis.localStorage;
  });
  await build({
    logLevel: "error",
    build: {
      ssr: "tests/render.tsx",
      outDir: dir,
      rolldownOptions: { output: { entryFileNames: "view.mjs" } },
    },
  });
  for (const lang of ["kn", "en"]) {
    globalThis.document = { documentElement: {} };
    globalThis.localStorage = {
      getItem: (key) => (key === "rm-language" ? lang : null),
    };
    const { markup } = await import("../" + dir + "/view.mjs?" + lang);
    const html = markup();
    for (const label of lang === "kn"
      ? [
          "ವರದಿ ಕಳುಹಿಸಿ",
          "ಮಾಸಿಕ ಬಜೆಟ್",
          "ಪ್ರಯಾಣ ಹಂಚಿಕೊಳ್ಳಿ",
          "ಅತಿ ಅಗ್ಗ",
          "ವಿದ್ಯಾರ್ಥಿ ಸೆಟ್ಟಿಂಗ್‌ಗಳು",
          "ನಿಮ್ಮ ಮಾರ್ಗಕ್ಕೆ ರೇಟಿಂಗ್ ನೀಡಿ",
          "ಪ್ರತಿಕ್ರಿಯೆ ಸಲ್ಲಿಸಿ",
          "ವಿದ್ಯಾರ್ಥಿಗಳ ಆದ್ಯತೆ",
        ]
      : [
          "Send report",
          "Monthly budget",
          "Share trip",
          "Cheapest",
          "Student settings",
          "Rate your route",
          "Submit feedback",
          "Preferred by students",
        ])
      assert.ok(html.includes(label), label);
    assert.match(html, /value="Delayed"/);
    assert.match(html, /name="Mon"/);
    assert.match(html, /value="Walk"/);
    assert.match(html, /Indiranagar/);
    assert.match(html, /500D/);
    assert.equal(globalThis.document.documentElement.lang, lang);
  }
});
