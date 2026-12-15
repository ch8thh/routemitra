import assert from "node:assert/strict";

// Verify the rendered order and the visible SVG, not just the presence of paths.
export async function checkJourney(page, index) {
  const card = page.locator(".journey").nth(index);
  await card
    .locator("button.option[aria-expanded=true] + div .timeline")
    .waitFor();
  assert.equal(await page.locator(".timeline").count(), 1);
  await page.waitForFunction(() => {
    const timeline = document.querySelector(".timeline");
    return timeline && timeline.getBoundingClientRect().top < innerHeight - 50;
  });
  assert(
    await card.evaluate((el) => {
      const steps = el.querySelector(".timeline").getBoundingClientRect();
      const header = el.querySelector(".option").getBoundingClientRect();
      const next = el.nextElementSibling?.getBoundingClientRect();
      return header.bottom <= steps.top && (!next || steps.bottom <= next.top);
    }),
    "Timeline must follow its button and precede the next route",
  );
  await page.waitForFunction(
    () =>
      Array.from(document.querySelectorAll(".route-path")).some((path) => {
        const matrix = path.getScreenCTM();
        if (
          !matrix ||
          path.getTotalLength() < 15 ||
          getComputedStyle(path).stroke === "none"
        )
          return false;
        for (const fraction of [0.25, 0.5, 0.75]) {
          const { x, y } = path
            .getPointAtLength(path.getTotalLength() * fraction)
            .matrixTransform(matrix);
          if (document.elementsFromPoint(x, y).includes(path)) return true;
        }
        return false;
      }),
    null,
    { timeout: 5000 },
  );
}
