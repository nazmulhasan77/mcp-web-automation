---
name: facebook-post
description: >-
  Use this skill whenever the user asks to create or publish a Facebook post
  (text-only or with photos/images) on their own profile, page, or group using
  the web-automation MCP server. Guides live browser login/session handling,
  opening the post composer, uploading photos, entering caption text, and
  confirming with the user before clicking Post.
---

# Facebook Post Skill (`web-automation` MCP)

This skill creates a Facebook post (with optional photo upload) in a live Chromium browser window using the `web-automation` MCP server, pausing for user confirmation before publishing.

## Prerequisites

- The `web-automation` MCP server must be connected and active (`navigate`, `evaluate_js`, `click_element`, `fill_input`, `upload_file`, `wait_for_selector`, `take_screenshot`, `get_cookies`, `set_cookies`).

## Step 1: Gather Post Details

Collect from the user before starting:
1. **Target**: Personal feed (`https://www.facebook.com/`), or a specific Facebook Page/Group URL.
2. **Caption / Post Text**: Exact text to post.
3. **Photo Path(s) (optional)**: Local path(s) to image files (e.g., `.jpg`, `.png`).

## Step 2: Open Facebook & Verify Login

1. If saved cookies exist, load them with `set_cookies` before navigating.
2. Call `navigate` to `https://www.facebook.com/` (or the target Page/Group URL) with `waitUntil: "domcontentloaded"`.
3. Check login state via `evaluate_js`:
   ```javascript
   (() => ({
     url: location.href,
     hasLoginForm: Boolean(document.querySelector('input[name="email"], input[name="pass"]')),
     hasComposer: Boolean(document.querySelector('[aria-label*="Create a post"], [role="button"]'))
   }))()
   ```
4. If a login screen, 2FA prompt, or security checkpoint appears:
   - **Stop** and ask the user to log in manually in the live Chromium window.
   - Never attempt to bypass CAPTCHAs or security checks.
   - Once logged in, optionally save cookies with `get_cookies` if requested.

## Step 3: Open the Post Composer

1. Click the **"What's on your mind"** / **Create a post** button. Because Facebook's UI varies by language (English/Bengali), locate and click it reliably via `evaluate_js` or `click_element`:
   ```javascript
   (() => {
     const candidates = Array.from(document.querySelectorAll('[role="button"]'));
     const btn = candidates.find(el => {
       const t = (el.innerText || el.getAttribute('aria-label') || '').toLowerCase();
       return t.includes("what's on your mind") || t.includes("photo/video") || t.includes("মনে কী আছে");
     });
     if (!btn) return "Composer trigger not found";
     btn.click();
     return "Clicked composer trigger";
   })()
   ```
2. Call `wait_for_selector` on `[role="dialog"]` to ensure the post modal is open.

## Step 4: Upload Photo(s) (If Provided)

1. If a photo path was provided, locate the image `<input type="file">` inside the dialog (or click the **Photo/video** icon inside `[role="dialog"]` first if the file input is not yet mounted):
   ```javascript
   (() => Array.from(document.querySelectorAll('input[type="file"]')).map((el, i) => ({
     index: i,
     accept: el.accept || '',
     multiple: el.multiple
   })))()
   ```
2. Call `upload_file` on `input[type="file"][accept*="image"]` (or the matched file input selector) with the local image path.
3. Wait briefly or check via `evaluate_js` / `take_screenshot` that the image preview appears in the composer.

## Step 5: Enter Caption & Confirm Before Posting

1. Focus and fill the post textbox inside `[role="dialog"]` (`[role="dialog"] [role="textbox"][contenteditable="true"]`).
   - Use `click_element` on `[role="dialog"] [role="textbox"][contenteditable="true"]`, then `fill_input` (if `fill_input` fails on `contenteditable`, fall back to `evaluate_js` or `document.execCommand('insertText', false, caption)`).
2. Call `take_screenshot` so the user can visually inspect the caption and uploaded photo inside the composer.
3. **NEVER click the final `Post` button without explicit user approval.** Ask the user to confirm (or click **Post** themselves in the live Chromium window).
