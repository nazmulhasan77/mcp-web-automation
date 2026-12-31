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
- **`close_browser`** — Close the Chromium browser instance

## Commands

```bash
# Build TypeScript
npm run build

# Run the compiled MCP server (stdio)
npm start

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
