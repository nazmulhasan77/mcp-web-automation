---
name: auto-form-fill
description: >-
  Use this skill whenever the user asks to auto-fill a web form, complete a job application
  (such as Teletalk, Bdjobs, or government/custom web forms), or mentions "auto-form-fill"
  or "form fill". Guides live browser form inspection, ordered field filling from a JSON
  profile or user data, photo/signature upload, and safe human-in-the-loop CAPTCHA/submission
  handling using the web-automation MCP server.
---

# Auto Form Fill Skill (`web-automation` MCP)

This skill automates multi-section web form filling in a live Chromium window via the `web-automation` MCP server while keeping sensitive steps (CAPTCHAs and final submission) under user control.

## Prerequisites

- The `web-automation` MCP server must be connected and active.
- Required MCP tools: `navigate`, `evaluate_js`, `fill_input`, `select_option`, `click_element`, `scroll_page`, `upload_file`, `take_screenshot`, `close_browser`.

## Step 1: Gather Inputs & Confirm Data Mode

Before touching the form, collect:
1. **Target URL**: The full form URL.
2. **Data Source**:
   - A local JSON profile file (see [profile-template.json](./examples/profile-template.json) for the `{ "fields": [...] }` format, or flat key-value JSON), OR
   - Inline personal/academic/contact details provided by the user, OR
   - Explicit confirmation to use **DEMO DATA** (never invent real personal details if the user didn't specify demo vs. real).
3. **File Uploads (optional)**: Local file paths for photo, signature, or documents (e.g., `300x300` `.jpg` photo, `300x80` `.jpg` signature).

## Step 2: Open & Inspect the Form

1. Call `navigate` with `url` and `waitUntil: "domcontentloaded"` so the live Chromium window opens.
2. If exact CSS selectors are not already known from a JSON `locator` field, call `evaluate_js` to inspect visible form controls:
   ```javascript
   (() => {
     return Array.from(
       document.querySelectorAll('form input:not([type="hidden"]), form select, form textarea')
     ).map(el => ({
       tag: el.tagName,
       type: el.type || '',
       id: el.id || '',
       name: el.name || '',
       readonly: el.readOnly || false
     }));
   })()
   ```

## Step 3: Fill Fields in Dependency Order

Always fill forms in three passes so conditional inputs and AJAX-loaded dropdowns work reliably:

1. **Pass 1 — Base Inputs & Parent Dropdowns**
   - Use `fill_input` for text, `date` (`YYYY-MM-DD`), `tel`, `email`, and `number` fields.
   - Use `select_option` with `by: "label"` for parent `<select>` fields (e.g., Nationality, Religion, Gender, NID/Passport/Birth Reg toggles, Present/Permanent District, Exam names).
2. **Pass 2 — Conditional & AJAX-Dependent Fields**
   - Fill inputs unlocked by parent selects (e.g., `#nid_no`, `#passport_no`, `#breg_no`).
   - Select dynamically populated dropdowns (e.g., `#present_upazila`, `#permanent_upazila`, `#ssc_group`, `#hsc_group`, `#gra_subject`) **after** their parent dropdown (`district`, `exam`) has been selected.
3. **Pass 3 — Checkboxes & Scroll**
   - Use `click_element` for checkboxes (such as `#same_as_present`) when applicable.
   - Call `scroll_page` (`direction: "bottom"`) so the user can see the declaration and CAPTCHA area.

## Step 4: Human-in-the-Loop CAPTCHA & Next Step

> [!CAUTION]
> **Never** attempt to solve, decode, or bypass any CAPTCHA, Validation Code (`#captcha`), or anti-bot challenge.
> **Never** click final **Submit** on a real application without explicit user confirmation.

1. Stop when reaching the CAPTCHA / Validation Code and declaration checkbox.
2. Ask the user to enter the CAPTCHA, check the declaration box, and click **Next** (or **Preview**) in the live browser window.

## Step 5: Upload Photo / Signature & Final Review

Once the user confirms they are on the Preview / Upload step:
1. Call `evaluate_js` to locate file inputs:
   ```javascript
   (() => Array.from(document.querySelectorAll('input[type="file"]')).map(el => ({
     id: el.id || '',
     name: el.name || '',
     accept: el.accept || ''
   })))()
   ```
2. Call `upload_file` for each file input (e.g., `#photo`, `#signature`) with the exact local file paths.
3. Call `scroll_page` (`direction: "bottom"`) and ask the user to visually verify the preview, photo, and signature before clicking **Submit**.
