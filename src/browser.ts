import { chromium, type Browser, type BrowserContext, type Page } from "playwright";

let browser: Browser | null = null;
let context: BrowserContext | null = null;
let activePage: Page | null = null;

/**
 * Launches Chromium lazily and returns the active Playwright Page.
 * Reuses the existing browser/page across tool calls so multi-step
 * automation (navigate -> fill -> click -> scrape) works seamlessly.
 */
export async function getPage(): Promise<Page> {
  if (!browser || !browser.isConnected()) {
    const headless = process.env.HEADLESS === "true";
    const slowMo = Number.parseInt(process.env.SLOW_MO ?? "150", 10);

    browser = await chromium.launch({
      headless,
      slowMo: Number.isNaN(slowMo) ? 150 : slowMo,
    });
    context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      userAgent:
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    });
    activePage = await context.newPage();
  }

  if (!activePage || activePage.isClosed()) {
    if (!context) {
      context = await browser.newContext();
    }
    activePage = await context.newPage();
  }

  return activePage;
}

/**
 * Closes the active browser instance and resets state.
 */
export async function closeBrowser(): Promise<void> {
  if (browser) {
    await browser.close();
    browser = null;
    context = null;
    activePage = null;
  }
}
