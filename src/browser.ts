import { chromium, type Browser, type BrowserContext, type Page } from "playwright";

let browser: Browser | null = null;
let context: BrowserContext | null = null;
let activePage: Page | null = null;

/**
 * Ensures a Playwright BrowserContext is initialized (either standard launch
 * or a persistent Chrome profile via CHROME_USER_DATA_DIR).
 */
export async function getContext(): Promise<BrowserContext> {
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
    return context;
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

  if (!context) {
    context = await browser.newContext();
  }

  return context;
}

/**
 * Returns the currently active Playwright Page, creating one if needed.
 */
export async function getPage(): Promise<Page> {
  const ctx = await getContext();
  if (!activePage || activePage.isClosed()) {
    activePage = ctx.pages()[0] ?? (await ctx.newPage());
  }
  return activePage;
}

/**
 * Lists all open tabs in the active BrowserContext.
 */
export async function listPages(): Promise<Array<{ index: number; title: string; url: string; active: boolean }>> {
  const ctx = await getContext();
  const pages = ctx.pages();
  const current = await getPage();
  const results = [];
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    results.push({
      index: i,
      title: await p.title().catch(() => ""),
      url: p.url(),
      active: p === current,
    });
  }
  return results;
}

/**
 * Switches the active page to the tab at the given 0-based index.
 */
export async function switchToPage(index: number): Promise<Page> {
  const ctx = await getContext();
  const pages = ctx.pages();
  if (index < 0 || index >= pages.length) {
    throw new Error(`Invalid tab index ${index}. Open tabs: ${pages.length}`);
  }
  activePage = pages[index];
  await activePage.bringToFront();
  return activePage;
}

/**
 * Opens a new tab (optionally navigating to a URL) and makes it active.
 */
export async function openNewPage(url?: string): Promise<Page> {
  const ctx = await getContext();
  const page = await ctx.newPage();
  activePage = page;
  if (url) {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30000 });
  }
  return page;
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
