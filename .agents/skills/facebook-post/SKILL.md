---
name: facebook-post
description: >-
  Use this skill whenever the user asks to create or publish a Facebook post
  (on their main profile or by switching to a Facebook Page), generate or use
  a provided image and caption, and optionally share the published post to
  Facebook groups using the web-automation MCP server.
---

# Facebook Page Post & Group Share Skill (`web-automation` MCP)

This skill automates the full Facebook Page posting workflow in a live Chrome window via the `web-automation` MCP server—from switching into a Facebook Page, learning its niche, generating or uploading an image and caption, publishing with user confirmation, and sharing to groups.

## Prerequisites

- `web-automation` MCP server configured with a persistent Chrome profile (`CHROME_USER_DATA_DIR`) so login persists across sessions.
- Required MCP tools: `navigate`, `evaluate_js`, `click_element`, `fill_input`, `upload_file`, `wait_for_selector`, `scroll_page`, `take_screenshot`.
- Optional subagent: `image-generator` (when the user asks to generate a custom post image).

## Step 1: Gather Inputs

1. **Target**: Personal feed (`https://www.facebook.com/`) or a specific Facebook Page URL (e.g., `https://www.facebook.com/nafsGuard/`).
2. **Content Mode**:
   - **User-provided**: Use the exact caption and local image path provided by the user.
   - **Auto-generated**: Read the Page's bio and recent posts first, write a matching caption, and generate a 1:1 image with `image-generator`.
3. **Group Sharing (optional)**: Ask whether to share to specific group names or the top `N` groups after posting.

## Step 2: Open Facebook & Switch to Page

1. Call `navigate` to the target Page URL (`waitUntil: "domcontentloaded"`).
2. Check login state via `evaluate_js`:
   ```javascript
   (() => ({
     url: location.href,
     title: document.title,
     hasLoginForm: Boolean(document.querySelector('input[name="email"], input[name="pass"]'))
   }))()
   ```
   - If `hasLoginForm` is `true`, **stop** and ask the user to log in manually in the live Chrome window (never bypass CAPTCHAs or 2FA).
3. Check for a **Switch** / **Switch Now** button if currently acting as the main personal profile, and click it if present. Confirm the Page composer (`"What's on your mind?"`) is visible.

## Step 3: Learn About the Page (If Auto-Generating Content)

1. Extract the Page bio and recent posts via `evaluate_js`:
   ```javascript
   (() => {
     const main = document.querySelector('[role="main"]') || document.body;
     return (main.innerText || '').slice(0, 4000);
   })()
   ```
2. Draft a concise, on-brand caption matching the Page's language and tone.
3. Invoke `image-generator` with a clear 1:1 social media brief based on the Page's niche and get the saved `.jpg`/`.png` path.

## Step 4: Compose Post & Confirm Before Publishing

1. Click `"What's on your mind?"` via `evaluate_js` and call `wait_for_selector` on `[role="dialog"]`.
2. Upload the image using `upload_file` on `[role="dialog"] input[type="file"]`.
3. Click and fill the caption in `[role="dialog"] [role="textbox"][contenteditable="true"]` using `click_element` + `fill_input`.
4. Call `take_screenshot` so the user can visually verify the image and caption.
5. **Wait for explicit user confirmation** before publishing (if the user asks to change the image or caption, remove the attachment via `[aria-label*="Remove"]` and re-upload).
6. Once confirmed:
   - Click `Next` inside `[role="dialog"]`, then click `Post` (or `Publish`).
   - Dismiss post-publish popups if they appear (e.g., `"Not now"` on `"Speak with people directly"`, or `Close` on `"Explore Product Tagging"`).

## Step 5: Share Published Post to Groups (If Requested)

1. Scroll down to the newly published post (`scroll_page`).
2. For each target group (either user-named or top `N` groups in the Share dialog), run a reliable polling loop (`waitFor` up to 4.5s per step, ~2s pause between shares):
   - Click the post's `Share` button (`Share <PageName>'s post`).
   - Click `Group` / `Share to a group` in the Share modal.
   - Click the target group button inside `[role="dialog"]`.
   - Find the visible `Post` button (`Array.from(document.querySelectorAll('[role="button"], button')).find(b => (b.innerText || '').trim() === 'Post' && b.offsetParent !== null)`) and click it.
3. Report the per-group result list to the user (noting that groups with admin approval may hold the post in pending).
