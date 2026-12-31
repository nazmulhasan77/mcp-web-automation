import { chromium, type Browser, type BrowserContext, type Page } from "playwright";

let browser: Browser | null = null;
let context: BrowserContext | null = null;
let activePage: Page | null = null;

/**
 * Launches Chromium (or an existing Chrome profile via CHROME_USER_DATA_DIR)
 * lazily and returns the active Playwright Page.
 */
export async function getPage(): Promise<Page> {
  const headless = process.env.HEADLESS === "true";
  const parsedSlowMo = Number.parseInt(process.env.SLOW_MO ?? "150", 10);
  const slowMo = Number.isNaN(parsedSlowMo) ? 150 : parsedSlowMo;
  const userDataDir = process.env.CHROME_USER_DATA_DIR;
  const profileDir = process.env.CHROME_PROFILE;

  if (userDataDir) {
    if (!context) {
      const args = profileDir ? [`--profile-directory=${profileDir}`] : [];
      context = await chromium.launchPersistentContext(userDataDir, {
        channel: "chrome",
        headless,
        slowMo,
        viewport: { width: 1280, height: 800 },
        args,
      });
      activePage = context.pages()[0] ?? (await context.newPage());
    }

    if (!activePage || activePage.isClosed()) {
      activePage = context.pages()[0] ?? (await context.newPage());
    }

    return activePage;
  }

  if (!browser || !browser.isConnected()) {
    browser = await chromium.launch({
      headless,
      slowMo,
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
 * Closes the active browser/persistent context and resets state.
 */
export async function closeBrowser(): Promise<void> {
  if (browser) {
    await browser.close();
  } else if (context) {
    await context.close();
  }
  browser = null;
  context = null;
  activePage = null;
}
