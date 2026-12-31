#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { getPage, listPages, switchToPage, openNewPage, closeBrowser } from "./browser.js";
import { listDriveFiles, downloadDriveFile, uploadDriveFile } from "./gdrive.js";
import { analyzeRepo, getRepoTree, readRepoFile, searchRepoCode } from "./github.js";

const server = new McpServer({
  name: "web-automation-mcp-server",
  version: "1.1.0",
});

// 1. Navigate to a URL
server.tool(
  "navigate",
  "Navigate the browser to a specific URL",
  {
    url: z.string().url().describe("The full URL to open (e.g. https://example.com)"),
    waitUntil: z
      .enum(["load", "domcontentloaded", "networkidle"])
      .optional()
      .default("domcontentloaded")
      .describe("When to consider navigation complete"),
  },
  async ({ url, waitUntil }) => {
    const page = await getPage();
    await page.goto(url, { waitUntil, timeout: 30000 });
    const title = await page.title();
    return {
      content: [
        {
          type: "text",
          text: `Navigated to: ${page.url()}\nTitle: ${title}`,
        },
      ],
    };
  }
);

// 2. Scrape text content from the page or a specific CSS selector
server.tool(
  "scrape_text",
  "Extract visible text from the current page or elements matching a CSS selector",
  {
    selector: z
      .string()
      .optional()
      .default("body")
      .describe("CSS selector to extract text from (defaults to 'body')"),
    maxLength: z
      .number()
      .int()
      .positive()
      .optional()
      .default(10000)
      .describe("Maximum number of characters to return"),
  },
  async ({ selector, maxLength }) => {
    const page = await getPage();
    const locator = page.locator(selector);
    const count = await locator.count();

    if (count === 0) {
      return {
        isError: true,
        content: [{ type: "text", text: `No elements found matching selector: ${selector}` }],
      };
    }

    const texts: string[] = [];
    for (let i = 0; i < Math.min(count, 20); i++) {
      const text = await locator.nth(i).innerText();
      if (text.trim()) {
        texts.push(text.trim());
      }
    }

    const combined = texts.join("\n\n---\n\n");
    const truncated =
      combined.length > maxLength
        ? `${combined.slice(0, maxLength)}\n\n...[truncated, total ${combined.length} chars]`
        : combined;

    return {
      content: [
        {
          type: "text",
          text: truncated || "(No visible text found)",
        },
      ],
    };
  }
);

// 3. Scrape links from the page
server.tool(
  "scrape_links",
  "Extract hyperlinks (text and href) from the current page",
  {
    selector: z
      .string()
      .optional()
      .default("a[href]")
      .describe("CSS selector for links (defaults to 'a[href]')"),
    limit: z
      .number()
      .int()
      .positive()
      .optional()
      .default(50)
      .describe("Maximum number of links to return"),
  },
  async ({ selector, limit }) => {
    const page = await getPage();
    const links = await page.$$eval(
      selector,
      (elements, max) =>
        elements.slice(0, max).map((el) => ({
          text: (el.textContent ?? "").trim().replace(/\s+/g, " "),
          href: (el as HTMLAnchorElement).href || el.getAttribute("href") || "",
        })),
      limit
    );

    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(links, null, 2),
        },
      ],
    };
  }
);

// 4. Click an element
server.tool(
  "click_element",
  "Click an element matching a CSS selector on the current page",
  {
    selector: z.string().describe("CSS selector of the element to click"),
  },
  async ({ selector }) => {
    const page = await getPage();
    await page.locator(selector).first().click({ timeout: 10000 });
    return {
      content: [
        {
          type: "text",
          text: `Clicked element '${selector}'. Current URL: ${page.url()}`,
        },
      ],
    };
  }
);

// 5. Fill an input field
server.tool(
  "fill_input",
  "Type text into an input or textarea matching a CSS selector",
  {
    selector: z.string().describe("CSS selector of the input field"),
    value: z.string().describe("Text value to enter"),
    pressEnter: z
      .boolean()
      .optional()
      .default(false)
      .describe("Whether to press Enter after typing"),
  },
  async ({ selector, value, pressEnter }) => {
    const page = await getPage();
    const input = page.locator(selector).first();
    await input.fill(value, { timeout: 10000 });
    if (pressEnter) {
      await input.press("Enter");
    }
    return {
      content: [
        {
          type: "text",
          text: `Filled '${selector}'${pressEnter ? " and pressed Enter" : ""}.`,
        },
      ],
    };
  }
);

// 6. Wait for a selector to appear
server.tool(
  "wait_for_selector",
  "Wait until an element matching a CSS selector becomes visible",
  {
    selector: z.string().describe("CSS selector to wait for"),
    timeoutMs: z
      .number()
      .int()
      .positive()
      .optional()
      .default(10000)
      .describe("Timeout in milliseconds"),
  },
  async ({ selector, timeoutMs }) => {
    const page = await getPage();
    await page.locator(selector).first().waitFor({ state: "visible", timeout: timeoutMs });
    return {
      content: [{ type: "text", text: `Element '${selector}' is now visible.` }],
    };
  }
);

// 7. Take a screenshot
server.tool(
  "take_screenshot",
  "Capture a PNG screenshot of the current page",
  {
    fullPage: z
      .boolean()
      .optional()
      .default(false)
      .describe("Capture the full scrollable page instead of just the viewport"),
    savePath: z
      .string()
      .optional()
      .describe("Optional file path to save the PNG screenshot"),
  },
  async ({ fullPage, savePath }) => {
    const page = await getPage();
    const buffer = await page.screenshot({ fullPage, type: "png" });

    if (savePath) {
      const targetPath = resolve(savePath);
      await writeFile(targetPath, buffer);
    }

    return {
      content: [
        {
          type: "image",
          data: buffer.toString("base64"),
          mimeType: "image/png",
        },
        {
          type: "text",
          text: savePath
            ? `Screenshot captured and saved to ${resolve(savePath)}`
            : "Screenshot captured.",
        },
      ],
    };
  }
);

// 8. Scroll the page
server.tool(
  "scroll_page",
  "Scroll the current page up, down, to top, or to bottom (useful for infinite scroll)",
  {
    direction: z
      .enum(["down", "up", "bottom", "top"])
      .optional()
      .default("down")
      .describe("Scroll direction"),
    pixels: z
      .number()
      .int()
      .positive()
      .optional()
      .default(800)
      .describe("Pixels to scroll when direction is 'down' or 'up'"),
    waitMs: z
      .number()
      .int()
      .nonnegative()
      .optional()
      .default(500)
      .describe("Milliseconds to wait after scrolling for lazy-loaded content"),
  },
  async ({ direction, pixels, waitMs }) => {
    const page = await getPage();
    await page.evaluate(
      ({ dir, px }) => {
        if (dir === "bottom") {
          window.scrollTo(0, document.body.scrollHeight);
        } else if (dir === "top") {
          window.scrollTo(0, 0);
        } else if (dir === "down") {
          window.scrollBy(0, px);
        } else {
          window.scrollBy(0, -px);
        }
      },
      { dir: direction, px: pixels }
    );

    if (waitMs > 0) {
      await page.waitForTimeout(waitMs);
    }

    const scrollY = await page.evaluate(() => window.scrollY);
    return {
      content: [
        {
          type: "text",
          text: `Scrolled ${direction}. Current scrollY: ${scrollY}px`,
        },
      ],
    };
  }
);

// 9. Evaluate custom JavaScript in the page context
server.tool(
  "evaluate_js",
  "Execute JavaScript inside the browser page context and return the result",
  {
    script: z
      .string()
      .describe("JavaScript expression or IIFE to run in the page (e.g. 'document.title')"),
  },
  async ({ script }) => {
    const page = await getPage();
    const result = await page.evaluate((code) => {
      // eslint-disable-next-line no-eval
      return eval(code);
    }, script);

    const formatted =
      result === undefined
        ? "undefined"
        : typeof result === "string"
          ? result
          : JSON.stringify(result, null, 2);

    return {
      content: [{ type: "text", text: formatted }],
    };
  }
);

// 10. Save the current page as a PDF
server.tool(
  "save_pdf",
  "Save the current page as a PDF file",
  {
    savePath: z.string().describe("File path to save the PDF (e.g. ./page.pdf)"),
    format: z
      .enum(["A4", "Letter", "Legal"])
      .optional()
      .default("A4")
      .describe("Paper format"),
    printBackground: z
      .boolean()
      .optional()
      .default(true)
      .describe("Include background graphics and colors"),
  },
  async ({ savePath, format, printBackground }) => {
    const page = await getPage();
    const targetPath = resolve(savePath);
    await page.pdf({ path: targetPath, format, printBackground });
    return {
      content: [{ type: "text", text: `PDF saved to ${targetPath}` }],
    };
  }
);

// 11. Select an option from a dropdown (<select>)
server.tool(
  "select_option",
  "Select an option from a <select> dropdown matching a CSS selector",
  {
    selector: z.string().describe("CSS selector of the <select> element"),
    value: z.string().describe("Option value, label, or 0-based index (as string)"),
    by: z
      .enum(["value", "label", "index"])
      .optional()
      .default("value")
      .describe("Match option by value, visible label, or index"),
  },
  async ({ selector, value, by }) => {
    const page = await getPage();
    const locator = page.locator(selector).first();
    const option =
      by === "label"
        ? { label: value }
        : by === "index"
          ? { index: Number.parseInt(value, 10) }
          : { value };

    const selected = await locator.selectOption(option, { timeout: 10000 });
    return {
      content: [
        {
          type: "text",
          text: `Selected option [${selected.join(", ")}] on '${selector}'.`,
        },
      ],
    };
  }
);

// 12. Get cookies from the browser context
server.tool(
  "get_cookies",
  "Get cookies from the current browser context (optionally filtered by URLs)",
  {
    urls: z
      .array(z.string().url())
      .optional()
      .describe("Optional list of URLs to filter cookies"),
  },
  async ({ urls }) => {
    const page = await getPage();
    const cookies = await page.context().cookies(urls);
    return {
      content: [{ type: "text", text: JSON.stringify(cookies, null, 2) }],
    };
  }
);

// 13. Set cookies in the browser context
server.tool(
  "set_cookies",
  "Set one or more cookies in the current browser context to maintain sessions",
  {
    cookies: z
      .array(
        z.object({
          name: z.string(),
          value: z.string(),
          url: z.string().url().optional(),
          domain: z.string().optional(),
          path: z.string().optional(),
          httpOnly: z.boolean().optional(),
          secure: z.boolean().optional(),
          sameSite: z.enum(["Strict", "Lax", "None"]).optional(),
        })
      )
      .describe("Array of cookie objects (each needs 'url' or 'domain'+'path')"),
  },
  async ({ cookies }) => {
    const page = await getPage();
    await page.context().addCookies(cookies);
    return {
      content: [{ type: "text", text: `Added ${cookies.length} cookie(s) to browser context.` }],
    };
  }
);

// 14. Upload a file to a file input (<input type="file">)
server.tool(
  "upload_file",
  "Upload a local file to a file input element matching a CSS selector",
  {
    selector: z.string().describe("CSS selector of the <input type='file'> element"),
    filePath: z.string().describe("Absolute or relative path to the local file to upload"),
  },
  async ({ selector, filePath }) => {
    const page = await getPage();
    const resolvedPath = resolve(filePath);
    await page.locator(selector).first().setInputFiles(resolvedPath, { timeout: 10000 });
    return {
      content: [
        {
          type: "text",
          text: `Uploaded '${resolvedPath}' to '${selector}'.`,
        },
      ],
    };
  }
);

// 15. List open browser tabs
server.tool(
  "get_tabs",
  "List all open browser tabs with their index, title, URL, and active status",
  {},
  async () => {
    const tabs = await listPages();
    return {
      content: [{ type: "text", text: JSON.stringify(tabs, null, 2) }],
    };
  }
);

// 16. Switch active browser tab
server.tool(
  "switch_tab",
  "Switch the active browser tab by its 0-based index",
  {
    index: z.number().int().nonnegative().describe("0-based tab index from get_tabs"),
  },
  async ({ index }) => {
    const page = await switchToPage(index);
    const title = await page.title().catch(() => "");
    return {
      content: [{ type: "text", text: `Switched to tab ${index}: ${page.url()} (${title})` }],
    };
  }
);

// 17. Open a new browser tab
server.tool(
  "new_tab",
  "Open a new browser tab (optionally navigating to a URL) and make it active",
  {
    url: z.string().url().optional().describe("Optional URL to open in the new tab"),
  },
  async ({ url }) => {
    const page = await openNewPage(url);
    const title = await page.title().catch(() => "");
    return {
      content: [
        {
          type: "text",
          text: url ? `Opened new tab at ${page.url()} (${title})` : "Opened new blank tab.",
        },
      ],
    };
  }
);

// 18. Press a keyboard key or shortcut
server.tool(
  "press_key",
  "Press a keyboard key or shortcut on the active page (e.g. 'Enter', 'Escape', 'Tab', 'Control+A')",
  {
    key: z.string().describe("Key or shortcut name accepted by Playwright keyboard.press"),
  },
  async ({ key }) => {
    const page = await getPage();
    await page.keyboard.press(key);
    return {
      content: [{ type: "text", text: `Pressed key '${key}'.` }],
    };
  }
);

// 19. Hover over an element
server.tool(
  "hover_element",
  "Hover the mouse cursor over an element matching a CSS selector",
  {
    selector: z.string().describe("CSS selector of the element to hover over"),
  },
  async ({ selector }) => {
    const page = await getPage();
    await page.locator(selector).first().hover({ timeout: 10000 });
    return {
      content: [{ type: "text", text: `Hovered over '${selector}'.` }],
    };
  }
);

// 20. Get HTML of an element or the page
server.tool(
  "get_html",
  "Extract raw HTML from an element matching a CSS selector (or the full page)",
  {
    selector: z
      .string()
      .optional()
      .default("body")
      .describe("CSS selector to inspect (defaults to 'body')"),
    outer: z
      .boolean()
      .optional()
      .default(false)
      .describe("Return outerHTML instead of innerHTML"),
    maxLength: z
      .number()
      .int()
      .positive()
      .optional()
      .default(15000)
      .describe("Maximum number of characters to return"),
  },
  async ({ selector, outer, maxLength }) => {
    const page = await getPage();
    const locator = page.locator(selector).first();
    const html = await locator.evaluate(
      (el, useOuter) => (useOuter ? el.outerHTML : el.innerHTML),
      outer
    );
    const truncated =
      html.length > maxLength
        ? `${html.slice(0, maxLength)}\n\n...[truncated, total ${html.length} chars]`
        : html;
    return {
      content: [{ type: "text", text: truncated }],
    };
  }
);

// 21. Handle the next browser alert/confirm/prompt dialog
server.tool(
  "handle_dialog",
  "Automatically accept or dismiss the next browser alert, confirm, or prompt dialog",
  {
    action: z
      .enum(["accept", "dismiss"])
      .optional()
      .default("accept")
      .describe("Whether to accept (OK) or dismiss (Cancel) the next dialog"),
    promptText: z
      .string()
      .optional()
      .describe("Optional text to enter if the dialog is a prompt()"),
  },
  async ({ action, promptText }) => {
    const page = await getPage();
    page.once("dialog", async (dialog) => {
      if (action === "accept") {
        await dialog.accept(promptText);
      } else {
        await dialog.dismiss();
      }
    });
    return {
      content: [
        {
          type: "text",
          text: `Registered handler to ${action} the next browser dialog.`,
        },
      ],
    };
  }
);

// 22. Extract an HTML table as JSON or CSV
server.tool(
  "extract_table",
  "Extract an HTML <table> matching a CSS selector into clean JSON or CSV",
  {
    selector: z
      .string()
      .optional()
      .default("table")
      .describe("CSS selector of the <table> element (defaults to 'table')"),
    format: z
      .enum(["json", "csv"])
      .optional()
      .default("json")
      .describe("Output format: 'json' or 'csv'"),
    maxRows: z
      .number()
      .int()
      .positive()
      .optional()
      .default(100)
      .describe("Maximum number of data rows to extract"),
  },
  async ({ selector, format, maxRows }) => {
    const page = await getPage();
    const tableLocator = page.locator(selector).first();
    const count = await tableLocator.count();
    if (count === 0) {
      return {
        isError: true,
        content: [{ type: "text", text: `No table found matching selector: ${selector}` }],
      };
    }

    const rows = await tableLocator.evaluate((table, limit) => {
      const trs = Array.from(table.querySelectorAll("tr"));
      if (trs.length === 0) return { headers: [], data: [] };

      const getCells = (tr: Element) =>
        Array.from(tr.querySelectorAll("th, td")).map((c) =>
          (c.textContent ?? "").trim().replace(/\s+/g, " ")
        );

      const firstRowCells = getCells(trs[0]);
      const hasTh = trs[0].querySelectorAll("th").length > 0;
      const headers = hasTh
        ? firstRowCells
        : firstRowCells.map((_, idx) => `col_${idx + 1}`);
      const startIdx = hasTh ? 1 : 0;

      const data = trs.slice(startIdx, startIdx + limit).map(getCells);
      return { headers, data };
    }, maxRows);

    if (format === "csv") {
      const escapeCsv = (val: string) =>
        /[",\n]/.test(val) ? `"${val.replace(/"/g, '""')}"` : val;
      const lines = [
        rows.headers.map(escapeCsv).join(","),
        ...rows.data.map((r) => r.map(escapeCsv).join(",")),
      ];
      return { content: [{ type: "text", text: lines.join("\n") }] };
    }

    const jsonRows = rows.data.map((cells) => {
      const obj: Record<string, string> = {};
      rows.headers.forEach((h, i) => {
        obj[h || `col_${i + 1}`] = cells[i] ?? "";
      });
      return obj;
    });

    return {
      content: [{ type: "text", text: JSON.stringify(jsonRows, null, 2) }],
    };
  }
);

// 23. Get attribute values from matching elements
server.tool(
  "get_attribute",
  "Extract an attribute (e.g. href, src, value, data-*) from elements matching a CSS selector",
  {
    selector: z.string().describe("CSS selector of the elements"),
    attribute: z.string().describe("Attribute name to read (e.g. 'href', 'src', 'value')"),
    limit: z
      .number()
      .int()
      .positive()
      .optional()
      .default(50)
      .describe("Maximum number of elements to inspect"),
  },
  async ({ selector, attribute, limit }) => {
    const page = await getPage();
    const values = await page.$$eval(
      selector,
      (els, { attr, max }) =>
        els.slice(0, max).map((el) => ({
          text: (el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 120),
          value: el.getAttribute(attr),
        })),
      { attr: attribute, max: limit }
    );
    return {
      content: [{ type: "text", text: JSON.stringify(values, null, 2) }],
    };
  }
);

// 24. Click a download trigger and save the downloaded file
server.tool(
  "download_file",
  "Click a download button/link matching a selector and save the downloaded file to disk",
  {
    selector: z.string().describe("CSS selector of the download button or link"),
    savePath: z
      .string()
      .describe("Destination file path (or directory path if keeping suggested filename)"),
    timeoutMs: z
      .number()
      .int()
      .positive()
      .optional()
      .default(30000)
      .describe("Timeout in milliseconds waiting for download"),
  },
  async ({ selector, savePath, timeoutMs }) => {
    const page = await getPage();
    const [download] = await Promise.all([
      page.waitForEvent("download", { timeout: timeoutMs }),
      page.locator(selector).first().click({ timeout: 10000 }),
    ]);

    const resolved = resolve(savePath);
    const hasExtension = /\.[a-z0-9]{1,8}$/i.test(resolved);
    const targetPath = hasExtension
      ? resolved
      : resolve(resolved, download.suggestedFilename());

    await download.saveAs(targetPath);
    return {
      content: [
        {
          type: "text",
          text: `Downloaded '${download.suggestedFilename()}' to ${targetPath}`,
        },
      ],
    };
  }
);

// 25. Capture background XHR/fetch network responses
server.tool(
  "capture_network",
  "Listen for background XHR/fetch responses on the active page for a specified duration",
  {
    urlFilter: z
      .string()
      .optional()
      .describe("Optional substring to filter response URLs (e.g. '/api/')"),
    durationMs: z
      .number()
      .int()
      .positive()
      .optional()
      .default(3000)
      .describe("How many milliseconds to listen for network responses"),
    limit: z
      .number()
      .int()
      .positive()
      .optional()
      .default(25)
      .describe("Maximum number of responses to capture"),
  },
  async ({ urlFilter, durationMs, limit }) => {
    const page = await getPage();
    const captured: Array<{ url: string; status: number; type: string; body?: string }> = [];

    const onResponse = async (res: import("playwright").Response) => {
      if (captured.length >= limit) return;
      const type = res.request().resourceType();
      if (type !== "xhr" && type !== "fetch") return;
      const url = res.url();
      if (urlFilter && !url.includes(urlFilter)) return;

      let body: string | undefined;
      try {
        const text = await res.text();
        body = text.length > 1500 ? `${text.slice(0, 1500)}...[truncated]` : text;
      } catch {
        body = undefined;
      }
      captured.push({ url, status: res.status(), type, body });
    };

    page.on("response", onResponse);
    try {
      await page.waitForTimeout(durationMs);
    } finally {
      page.off("response", onResponse);
    }

    return {
      content: [{ type: "text", text: JSON.stringify(captured, null, 2) }],
    };
  }
);

// 26. List files in Google Drive
server.tool(
  "gdrive_list",
  "List or search files in Google Drive (requires GOOGLE_APPLICATION_CREDENTIALS or OAuth2 env vars)",
  {
    query: z
      .string()
      .optional()
      .describe("Optional Google Drive search query (e.g. \"name contains 'resume' and trashed = false\")"),
    limit: z
      .number()
      .int()
      .positive()
      .max(100)
      .optional()
      .default(20)
      .describe("Maximum number of files to return"),
  },
  async ({ query, limit }) => {
    const files = await listDriveFiles(query, limit);
    return {
      content: [{ type: "text", text: JSON.stringify(files, null, 2) }],
    };
  }
);

// 27. Download a file from Google Drive
server.tool(
  "gdrive_download",
  "Download a file from Google Drive by fileId to a local path",
  {
    fileId: z.string().describe("Google Drive file ID"),
    savePath: z.string().describe("Local file path to save the downloaded file"),
  },
  async ({ fileId, savePath }) => {
    const saved = await downloadDriveFile(fileId, savePath);
    return {
      content: [{ type: "text", text: `Downloaded Google Drive file '${fileId}' to ${saved}` }],
    };
  }
);

// 28. Upload a local file to Google Drive
server.tool(
  "gdrive_upload",
  "Upload a local file to Google Drive (optionally into a specific folderId)",
  {
    filePath: z.string().describe("Local file path to upload"),
    folderId: z.string().optional().describe("Optional Google Drive destination folder ID"),
    fileName: z.string().optional().describe("Optional custom file name in Google Drive"),
  },
  async ({ filePath, folderId, fileName }) => {
    const uploaded = await uploadDriveFile(filePath, folderId, fileName);
    return {
      content: [{ type: "text", text: JSON.stringify(uploaded, null, 2) }],
    };
  }
);

// 29. Navigate back in browser history
server.tool(
  "go_back",
  "Navigate back to the previous page in browser history",
  {},
  async () => {
    const page = await getPage();
    await page.goBack({ waitUntil: "domcontentloaded", timeout: 15000 });
    return {
      content: [{ type: "text", text: `Navigated back to: ${page.url()}` }],
    };
  }
);

// 30. Navigate forward in browser history
server.tool(
  "go_forward",
  "Navigate forward in browser history",
  {},
  async () => {
    const page = await getPage();
    await page.goForward({ waitUntil: "domcontentloaded", timeout: 15000 });
    return {
      content: [{ type: "text", text: `Navigated forward to: ${page.url()}` }],
    };
  }
);

// 31. Reload the current page
server.tool(
  "reload_page",
  "Reload the current active page",
  {
    waitUntil: z
      .enum(["load", "domcontentloaded", "networkidle"])
      .optional()
      .default("domcontentloaded")
      .describe("When to consider reload complete"),
  },
  async ({ waitUntil }) => {
    const page = await getPage();
    await page.reload({ waitUntil, timeout: 30000 });
    return {
      content: [{ type: "text", text: `Reloaded: ${page.url()}` }],
    };
  }
);

// 32. Wait for the page URL to match a substring or pattern
server.tool(
  "wait_for_url",
  "Wait until the current page URL contains a specified substring (useful for SPA redirects)",
  {
    urlPart: z.string().describe("Substring expected in the target URL"),
    timeoutMs: z
      .number()
      .int()
      .positive()
      .optional()
      .default(15000)
      .describe("Timeout in milliseconds"),
  },
  async ({ urlPart, timeoutMs }) => {
    const page = await getPage();
    await page.waitForURL((url) => url.href.includes(urlPart), { timeout: timeoutMs });
    return {
      content: [{ type: "text", text: `URL matched '${urlPart}': ${page.url()}` }],
    };
  }
);

// 33. Wait for a specific page load state
server.tool(
  "wait_for_load",
  "Wait for the page to reach a load state ('load', 'domcontentloaded', or 'networkidle')",
  {
    state: z
      .enum(["load", "domcontentloaded", "networkidle"])
      .optional()
      .default("networkidle")
      .describe("Target Playwright load state"),
    timeoutMs: z
      .number()
      .int()
      .positive()
      .optional()
      .default(15000)
      .describe("Timeout in milliseconds"),
  },
  async ({ state, timeoutMs }) => {
    const page = await getPage();
    await page.waitForLoadState(state, { timeout: timeoutMs });
    return {
      content: [{ type: "text", text: `Page reached '${state}' state at ${page.url()}` }],
    };
  }
);

// 34. Click an element inside an iframe
server.tool(
  "frame_click",
  "Click an element inside an <iframe> matching a frame CSS selector",
  {
    frameSelector: z.string().describe("CSS selector of the <iframe> element"),
    selector: z.string().describe("CSS selector of the element inside the iframe"),
  },
  async ({ frameSelector, selector }) => {
    const page = await getPage();
    await page.frameLocator(frameSelector).locator(selector).first().click({ timeout: 10000 });
    return {
      content: [{ type: "text", text: `Clicked '${selector}' inside iframe '${frameSelector}'.` }],
    };
  }
);

// 35. Fill an input inside an iframe
server.tool(
  "frame_fill",
  "Fill an input or textarea inside an <iframe> matching a frame CSS selector",
  {
    frameSelector: z.string().describe("CSS selector of the <iframe> element"),
    selector: z.string().describe("CSS selector of the input inside the iframe"),
    value: z.string().describe("Text value to enter"),
  },
  async ({ frameSelector, selector, value }) => {
    const page = await getPage();
    await page.frameLocator(frameSelector).locator(selector).first().fill(value, { timeout: 10000 });
    return {
      content: [{ type: "text", text: `Filled '${selector}' inside iframe '${frameSelector}'.` }],
    };
  }
);

// 36. Extract text from inside an iframe
server.tool(
  "frame_text",
  "Extract visible text from an element inside an <iframe>",
  {
    frameSelector: z.string().describe("CSS selector of the <iframe> element"),
    selector: z
      .string()
      .optional()
      .default("body")
      .describe("CSS selector inside the iframe (defaults to 'body')"),
  },
  async ({ frameSelector, selector }) => {
    const page = await getPage();
    const text = await page.frameLocator(frameSelector).locator(selector).first().innerText({ timeout: 10000 });
    return {
      content: [{ type: "text", text: text.trim() || "(No visible text found)" }],
    };
  }
);

// 37. Set browser viewport size (desktop/mobile)
server.tool(
  "set_viewport",
  "Resize the browser viewport (e.g. 1280x800 for desktop or 390x844 for mobile)",
  {
    width: z.number().int().positive().describe("Viewport width in pixels"),
    height: z.number().int().positive().describe("Viewport height in pixels"),
  },
  async ({ width, height }) => {
    const page = await getPage();
    await page.setViewportSize({ width, height });
    return {
      content: [{ type: "text", text: `Viewport resized to ${width}x${height}.` }],
    };
  }
);

// 38. Block heavy resource types for faster browsing/scraping
server.tool(
  "block_resources",
  "Block specific resource types (image, font, media, stylesheet) on the active page for faster scraping",
  {
    types: z
      .array(z.enum(["image", "font", "media", "stylesheet"]))
      .describe("Resource types to block (pass empty array [] to unblock all)"),
  },
  async ({ types }) => {
    const page = await getPage();
    await page.unrouteAll({ behavior: "ignoreErrors" });
    if (types.length > 0) {
      const blocked = new Set<string>(types);
      await page.route("**/*", (route) => {
        if (blocked.has(route.request().resourceType())) {
          return route.abort();
        }
        return route.continue();
      });
    }
    return {
      content: [
        {
          type: "text",
          text:
            types.length > 0
              ? `Blocking resource types: ${types.join(", ")}`
              : "Cleared all resource blocks.",
        },
      ],
    };
  }
);

// 39. Check element visibility/enabled/checked state
server.tool(
  "element_state",
  "Check whether an element matching a CSS selector is visible, enabled, or checked",
  {
    selector: z.string().describe("CSS selector of the element to inspect"),
  },
  async ({ selector }) => {
    const page = await getPage();
    const locator = page.locator(selector).first();
    const count = await locator.count();
    if (count === 0) {
      return {
        content: [{ type: "text", text: JSON.stringify({ exists: false }, null, 2) }],
      };
    }
    const [visible, enabled] = await Promise.all([
      locator.isVisible().catch(() => false),
      locator.isEnabled().catch(() => false),
    ]);
    let checked: boolean | null = null;
    try {
      checked = await locator.isChecked();
    } catch {
      checked = null;
    }
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify({ exists: true, visible, enabled, checked }, null, 2),
        },
      ],
    };
  }
);

// 40. Analyze a GitHub repository without cloning
server.tool(
  "github_analyze_repo",
  "Analyze any GitHub repository URL without cloning: returns metadata, file tree, README, and setup files (package.json, requirements.txt, Dockerfile, etc.)",
  {
    repoUrl: z.string().describe("GitHub repository URL or 'owner/repo' slug"),
    branch: z.string().optional().describe("Optional branch name (defaults to repo default branch)"),
  },
  async ({ repoUrl, branch }) => {
    const report = await analyzeRepo(repoUrl, branch);
    return {
      content: [{ type: "text", text: JSON.stringify(report, null, 2) }],
    };
  }
);

// 41. List files/folders in a GitHub repository without cloning
server.tool(
  "github_repo_tree",
  "List files and directories inside a GitHub repository without cloning",
  {
    repoUrl: z.string().describe("GitHub repository URL or 'owner/repo' slug"),
    branch: z.string().optional().describe("Optional branch name"),
    pathFilter: z.string().optional().describe("Optional substring filter for file paths"),
    limit: z.number().int().positive().max(500).optional().default(200).describe("Max entries to return"),
  },
  async ({ repoUrl, branch, pathFilter, limit }) => {
    const tree = await getRepoTree(repoUrl, branch, pathFilter, limit);
    return {
      content: [{ type: "text", text: JSON.stringify(tree, null, 2) }],
    };
  }
);

// 42. Read any file from a GitHub repository without cloning
server.tool(
  "github_read_file",
  "Read the contents of a specific file in a GitHub repository without cloning",
  {
    repoUrl: z.string().describe("GitHub repository URL or 'owner/repo' slug"),
    filePath: z.string().describe("Path to the file inside the repository (e.g. 'src/index.ts')"),
    branch: z.string().optional().describe("Optional branch name"),
    maxLength: z.number().int().positive().optional().default(15000).describe("Max characters to return"),
  },
  async ({ repoUrl, filePath, branch, maxLength }) => {
    const content = await readRepoFile(repoUrl, filePath, branch, maxLength);
    return {
      content: [{ type: "text", text: content }],
    };
  }
);

// 43. Search code inside a GitHub repository without cloning
server.tool(
  "github_search_code",
  "Search for code or symbols inside a GitHub repository using the GitHub API",
  {
    repoUrl: z.string().describe("GitHub repository URL or 'owner/repo' slug"),
    query: z.string().describe("Search keyword or symbol name"),
    limit: z.number().int().positive().max(30).optional().default(15).describe("Max matches to return"),
  },
  async ({ repoUrl, query, limit }) => {
    const results = await searchRepoCode(repoUrl, query, limit);
    return {
      content: [{ type: "text", text: JSON.stringify(results, null, 2) }],
    };
  }
);

// 44. Close the browser
server.tool(
  "close_browser",
  "Close the browser instance to free resources",
  {},
  async () => {
    await closeBrowser();
    return {
      content: [{ type: "text", text: "Browser closed." }],
    };
  }
);

// Resource: current browser status
server.resource("browser-status", "browser://status", async (uri) => {
  const tabs = await listPages();
  return {
    contents: [
      {
        uri: uri.href,
        mimeType: "application/json",
        text: JSON.stringify({ openTabs: tabs.length, tabs }, null, 2),
      },
    ],
  };
});

// Prompt: scrape and summarize a webpage
server.prompt(
  "scrape-summary",
  "Open a URL, extract its main text and top links, and summarize it",
  {
    url: z.string().url().describe("Target webpage URL to scrape and summarize"),
  },
  ({ url }) => ({
    messages: [
      {
        role: "user",
        content: {
          type: "text",
          text: `Use the web-automation MCP tools to navigate to ${url}, call scrape_text and scrape_links, and provide a concise summary of the page and its top links.`,
        },
      },
    ],
  })
);

// Prompt: safely inspect and auto-fill a form
server.prompt(
  "fill-form",
  "Open a web form URL, inspect its fields, and fill it safely without bypassing CAPTCHAs",
  {
    url: z.string().url().describe("Target form URL"),
  },
  ({ url }) => ({
    messages: [
      {
        role: "user",
        content: {
          type: "text",
          text: `Navigate to ${url} using web-automation, inspect all form inputs via evaluate_js, ask whether to use real or demo data, fill fields in dependency order, and stop before any CAPTCHA or final submission.`,
        },
      },
    ],
  })
);

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Web Automation MCP Server running on stdio");
}

process.on("SIGINT", async () => {
  await closeBrowser();
  process.exit(0);
});

process.on("SIGTERM", async () => {
  await closeBrowser();
  process.exit(0);
});

main().catch((err) => {
  console.error("Fatal error starting MCP server:", err);
  process.exit(1);
});
