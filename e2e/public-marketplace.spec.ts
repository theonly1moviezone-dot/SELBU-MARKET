import { test, expect } from "@playwright/test";

test("homepage renders SELBU brand, categories and footer without horizontal overflow", async ({ page }, testInfo) => {
  const pageErrors: string[] = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));

  const response = await page.goto("/", { waitUntil: "domcontentloaded" });
  expect(response, "homepage should return a document response").not.toBeNull();
  expect(response!.status()).toBeLessThan(500);

  await expect(page.locator("header").getByRole("img", { name: "SELBU MARKET" })).toBeVisible();
  await expect(page.locator("#categories")).toBeVisible();
  await expect(page.locator("footer")).toBeAttached();

  const footer = page.locator("footer");
  await footer.scrollIntoViewIfNeeded();
  await expect(footer.getByRole("link", { name: "SELBU MARKET home" })).toBeVisible();
  await expect(footer.getByRole("heading").first()).toBeVisible();

  const categories = page.locator("#categories");
  const categoryCards = categories.locator("a[href^='/shop?category=']");
  await expect(categoryCards.first()).toBeVisible();
  expect(await categoryCards.count()).toBeGreaterThan(0);

  const layout = await page.evaluate(() => ({
    viewportWidth: document.documentElement.clientWidth,
    documentWidth: document.documentElement.scrollWidth,
    bodyWidth: document.body.scrollWidth,
  }));
  expect(layout.documentWidth, JSON.stringify(layout)).toBeLessThanOrEqual(layout.viewportWidth);
  expect(layout.bodyWidth, JSON.stringify(layout)).toBeLessThanOrEqual(layout.viewportWidth);

  const brokenImages = await page.locator("img").evaluateAll((images) =>
    images.filter((image) => {
      const element = image as HTMLImageElement;
      return element.complete && element.naturalWidth === 0;
    }).map((image) => (image as HTMLImageElement).currentSrc || (image as HTMLImageElement).src),
  );
  expect(brokenImages, "loaded img elements should not be broken").toEqual([]);

  await page.screenshot({
    path: testInfo.outputPath("homepage-full-page.png"),
    fullPage: true,
    animations: "disabled",
  });

  expect(pageErrors, "homepage should not emit uncaught page errors").toEqual([]);
});

test("category cards remain within viewport and have readable accessible names", async ({ page }) => {
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const cards = page.locator("#categories a[href^='/shop?category=']");
  await expect(cards.first()).toBeVisible();

  const measurements = await cards.evaluateAll((elements) => elements.map((element) => {
    const rect = element.getBoundingClientRect();
    const title = element.querySelector("h3");
    const titleRect = title?.getBoundingClientRect();
    return {
      left: rect.left,
      right: rect.right,
      titleText: title?.textContent?.trim() ?? "",
      titleWidth: titleRect?.width ?? 0,
      titleHeight: titleRect?.height ?? 0,
    };
  }));

  for (const card of measurements) {
    expect(card.left).toBeGreaterThanOrEqual(0);
    expect(card.right).toBeLessThanOrEqual(await page.evaluate(() => document.documentElement.clientWidth));
    expect(card.titleText.length).toBeGreaterThan(0);
    expect(card.titleWidth).toBeGreaterThan(0);
    expect(card.titleHeight).toBeGreaterThan(0);
  }
});

test("protected buyer account redirects unauthenticated visitors without bypassing access control", async ({ page }) => {
  const response = await page.goto("/account", { waitUntil: "domcontentloaded" });
  await expect(page).toHaveURL(/\/login(?:\?|$)/);
  expect(response?.status()).toBeLessThan(500);
});

test("login page exposes the email form and registration navigation", async ({ page }) => {
  await page.goto("/login", { waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Ingia kwenye akaunti" })).toBeVisible();
  await expect(page.getByLabel("Email Address")).toBeVisible();
  await expect(page.getByLabel("Password")).toBeVisible();
  await expect(page.getByRole("link", { name: "Jisajili hapa" })).toBeVisible();
});
