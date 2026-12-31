import test from "node:test";
import assert from "node:assert/strict";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

test("mcp-web-automation exposes 44 tools, resources, prompts, and executes browser actions", async () => {
  const transport = new StdioClientTransport({
    command: "node",
    args: ["dist/index.js"],
    env: { ...process.env, HEADLESS: "true", SLOW_MO: "0" },
  });
  const client = new Client({ name: "test-client", version: "1.1.0" });

  await client.connect(transport);

  try {
    const { tools } = await client.listTools();
    assert.equal(tools.length, 44, `Expected 44 tools, got ${tools.length}`);

    const toolNames = new Set(tools.map((t) => t.name));
    for (const expected of [
      "navigate",
      "scrape_text",
      "scrape_links",
      "click_element",
      "fill_input",
      "wait_for_selector",
      "take_screenshot",
      "scroll_page",
      "evaluate_js",
      "save_pdf",
      "select_option",
      "get_cookies",
      "set_cookies",
      "upload_file",
      "get_tabs",
      "switch_tab",
      "new_tab",
      "press_key",
      "hover_element",
      "get_html",
      "handle_dialog",
      "extract_table",
      "get_attribute",
      "download_file",
      "capture_network",
      "gdrive_list",
      "gdrive_download",
      "gdrive_upload",
      "go_back",
      "go_forward",
      "reload_page",
      "wait_for_url",
      "wait_for_load",
      "frame_click",
      "frame_fill",
      "frame_text",
      "set_viewport",
      "block_resources",
      "element_state",
      "github_analyze_repo",
      "github_repo_tree",
      "github_read_file",
      "github_search_code",
      "close_browser",
    ]) {
      assert.ok(toolNames.has(expected), `Missing tool: ${expected}`);
    }

    const { resources } = await client.listResources();
    assert.ok(resources.some((r) => r.uri === "browser://status"), "Missing browser://status resource");

    const { prompts } = await client.listPrompts();
    const promptNames = new Set(prompts.map((p) => p.name));
    assert.ok(promptNames.has("scrape-summary"), "Missing scrape-summary prompt");
    assert.ok(promptNames.has("fill-form"), "Missing fill-form prompt");

    const nav = await client.callTool({
      name: "navigate",
      arguments: { url: "https://example.com" },
    });
    assert.match(nav.content[0].text, /Example Domain/);

    const html = await client.callTool({
      name: "get_html",
      arguments: { selector: "body", maxLength: 1000 },
    });
    assert.match(html.content[0].text, /documentation examples/);

    const newTab = await client.callTool({
      name: "new_tab",
      arguments: { url: "https://example.com" },
    });
    assert.match(newTab.content[0].text, /Opened new tab/);

    const tabs = await client.callTool({ name: "get_tabs", arguments: {} });
    const parsedTabs = JSON.parse(tabs.content[0].text);
    assert.ok(parsedTabs.length >= 2, "Expected at least 2 open tabs");

    const switched = await client.callTool({
      name: "switch_tab",
      arguments: { index: 0 },
    });
    assert.match(switched.content[0].text, /Switched to tab 0/);

    const press = await client.callTool({
      name: "press_key",
      arguments: { key: "Escape" },
    });
    assert.match(press.content[0].text, /Pressed key 'Escape'/);

    const dlg = await client.callTool({
      name: "handle_dialog",
      arguments: { action: "accept" },
    });
    assert.match(dlg.content[0].text, /Registered handler to accept/);

    const attrs = await client.callTool({
      name: "get_attribute",
      arguments: { selector: "a", attribute: "href", limit: 5 },
    });
    const parsedAttrs = JSON.parse(attrs.content[0].text);
    assert.ok(parsedAttrs.length >= 1 && parsedAttrs[0].value, "Expected href attribute");

    await client.callTool({
      name: "evaluate_js",
      arguments: {
        script: `(() => {
          const t = document.createElement("table");
          t.id = "demo-table";
          t.innerHTML = "<tr><th>Item</th><th>Price</th></tr><tr><td>Book</td><td>100</td></tr>";
          document.body.appendChild(t);
        })()`,
      },
    });
    const tblJson = await client.callTool({
      name: "extract_table",
      arguments: { selector: "#demo-table", format: "json" },
    });
    const parsedTbl = JSON.parse(tblJson.content[0].text);
    assert.equal(parsedTbl[0].Item, "Book");
    assert.equal(parsedTbl[0].Price, "100");

    const tblCsv = await client.callTool({
      name: "extract_table",
      arguments: { selector: "#demo-table", format: "csv" },
    });
    assert.match(tblCsv.content[0].text, /Item,Price\nBook,100/);

    const net = await client.callTool({
      name: "capture_network",
      arguments: { durationMs: 200 },
    });
    assert.ok(Array.isArray(JSON.parse(net.content[0].text)));

    const gdriveRes = await client.callTool({
      name: "gdrive_list",
      arguments: { limit: 5 },
    });
    assert.equal(gdriveRes.isError, true);
    assert.match(gdriveRes.content[0].text, /Google Drive credentials not configured/);

    const vp = await client.callTool({
      name: "set_viewport",
      arguments: { width: 390, height: 844 },
    });
    assert.match(vp.content[0].text, /390x844/);

    const state = await client.callTool({
      name: "element_state",
      arguments: { selector: "body" },
    });
    assert.equal(JSON.parse(state.content[0].text).visible, true);

    const block = await client.callTool({
      name: "block_resources",
      arguments: { types: ["image", "font"] },
    });
    assert.match(block.content[0].text, /Blocking resource types: image, font/);

    const reload = await client.callTool({
      name: "reload_page",
      arguments: { waitUntil: "domcontentloaded" },
    });
    assert.match(reload.content[0].text, /Reloaded:/);

    const ghPkg = await client.callTool({
      name: "github_read_file",
      arguments: {
        repoUrl: "https://github.com/nazmulhasan77/mcp-web-automation",
        filePath: "package.json",
        branch: "main",
      },
    });
    assert.match(ghPkg.content[0].text, /"mcp-web-automation"/);
  } finally {
    await client.callTool({ name: "close_browser", arguments: {} }).catch(() => {});
    await client.close();
  }
});
