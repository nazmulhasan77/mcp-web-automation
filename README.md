# Web Automation MCP Server (TypeScript + Playwright)

A Model Context Protocol (MCP) server built with TypeScript, Node.js, and Playwright for web scraping and browser automation.

## Available Tools

- **`navigate`** — Open a URL in headless Chromium (`url`, `waitUntil`)
- **`scrape_text`** — Extract visible text from the page or a CSS `selector`
- **`scrape_links`** — Extract links (`text`, `href`) matching a `selector`
- **`click_element`** — Click an element matching a CSS `selector`
- **`fill_input`** — Type into an input/textarea (`selector`, `value`, `pressEnter`)
- **`wait_for_selector`** — Wait until an element becomes visible
- **`take_screenshot`** — Capture a PNG screenshot (optionally `fullPage` or `savePath`)
- **`scroll_page`** — Scroll `down`, `up`, `top`, or `bottom` (great for infinite scroll)
- **`evaluate_js`** — Execute custom JavaScript inside the page context
- **`save_pdf`** — Save the current page as a PDF file (`savePath`, `format`)
- **`select_option`** — Select an option from a `<select>` dropdown
- **`get_cookies`** — Retrieve cookies from the browser context
- **`set_cookies`** — Add cookies to the browser context to maintain sessions
- **`upload_file`** — Upload a local file to an `<input type="file">` element
- **`get_tabs`** — List all open browser tabs (`index`, `title`, `url`, `active`)
- **`switch_tab`** — Switch active tab by 0-based `index`
- **`new_tab`** — Open a new browser tab (with optional `url`)
- **`press_key`** — Press a keyboard key or shortcut (`Enter`, `Escape`, `Control+A`)
- **`hover_element`** — Hover the mouse cursor over an element
- **`get_html`** — Extract `innerHTML` or `outerHTML` from an element or page
- **`handle_dialog`** — Accept or dismiss the next `alert`/`confirm`/`prompt` dialog
- **`extract_table`** — Extract an HTML `<table>` into clean JSON or CSV
- **`get_attribute`** — Read an attribute (`href`, `src`, `value`, etc.) from matching elements
- **`download_file`** — Click a download trigger and save the downloaded file to disk
- **`capture_network`** — Capture background `XHR`/`fetch` responses for a duration
- **`gdrive_list`** — List or search files in Google Drive
- **`gdrive_download`** — Download a file from Google Drive by `fileId`
- **`gdrive_upload`** — Upload a local file to Google Drive
- **`go_back`** / **`go_forward`** / **`reload_page`** — Browser history navigation & reload
- **`wait_for_url`** / **`wait_for_load`** — Wait for SPA redirects or load states
- **`frame_click`** / **`frame_fill`** / **`frame_text`** — Interact with elements inside `<iframe>`s
- **`set_viewport`** — Resize viewport (desktop/mobile)
- **`block_resources`** — Block images, fonts, media, or stylesheets for faster scraping
- **`element_state`** — Check if an element is visible, enabled, or checked
- **`github_analyze_repo`** — Analyze any GitHub repo URL without cloning (metadata, tree, README, setup files)
- **`github_repo_tree`** — List files and folders in a GitHub repo without cloning
- **`github_read_file`** — Read any file in a GitHub repo without cloning
- **`github_search_code`** — Search code inside a GitHub repo
- **`close_browser`** — Close the Chromium browser instance

## Google Drive Env Vars (Optional)

Set either a Service Account JSON path or OAuth2 credentials in your MCP `env`:
- `GOOGLE_APPLICATION_CREDENTIALS` — Path to Service Account JSON key file
- Or `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `GOOGLE_REFRESH_TOKEN`

## Resources & Prompts

- **Resource:** `browser://status` — Live JSON summary of open tabs
- **Prompts:** `scrape-summary` (`url`), `fill-form` (`url`)

## Commands

```bash
# Build TypeScript
npm run build

# Run automated tests
npm test

# Run the compiled MCP server (stdio) or via npx
npm start
npx mcp-web-automation

# Test interactively in browser with MCP Inspector
npm run inspect
```

## Client Configuration (`mcp_config.json`)

Add this to your MCP client (e.g., Antigravity, Cursor, or Claude Desktop):

```json
{
  "mcpServers": {
    "web-automation": {
      "command": "node",
      "args": ["c:\\Users\\miaso\\OneDrive\\Desktop\\MCP SERVER\\dist\\index.js"]
    }
  }
}
```
