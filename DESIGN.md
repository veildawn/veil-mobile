---
name: Veil Mobile
description: A Codex-style conversation reader and composer for phones and tablets.
colors:
  canvas: "#FFFFFF"
  surface: "#FFFFFF"
  paper: "#F3F3F3"
  tint: "#ECECEC"
  ink: "#121212"
  secondary: "#686868"
  line: "#DFDFDF"
  accent: "#191919"
  action: "#101010"
  action-ink: "#FFFFFF"
  disabled: "#D5D5D5"
  camera: "#151515"
  danger: "#B3252B"
  addition: "#14723B"
  attention: "#FFF5E7"
  warning: "#994900"
  attention-dark: "#30251B"
  warning-dark: "#FFBB64"
  canvas-dark: "#121212"
  surface-dark: "#202020"
  paper-dark: "#272727"
  tint-dark: "#363636"
  ink-dark: "#F5F5F5"
  secondary-dark: "#B0B0B0"
  line-dark: "#424242"
  accent-dark: "#F5F5F5"
  action-dark: "#F5F5F5"
  action-ink-dark: "#121212"
  disabled-dark: "#535353"
  camera-dark: "#080808"
  danger-dark: "#FF9292"
  addition-dark: "#63D99A"
typography:
  title:
    fontFamily: "system-ui"
    fontSize: "30px"
    fontWeight: 700
    letterSpacing: "-0.75px"
  pairing:
    fontFamily: "system-ui"
    fontSize: "23px"
    fontWeight: 600
    letterSpacing: "-0.45px"
  heading:
    fontFamily: "system-ui"
    fontSize: "19px"
    lineHeight: "28px"
    fontWeight: 600
  label:
    fontFamily: "system-ui"
    fontSize: "17px"
    fontWeight: 600
    letterSpacing: "-0.25px"
  message:
    fontFamily: "system-ui"
    fontSize: "17px"
    lineHeight: "26px"
  input:
    fontFamily: "system-ui"
    fontSize: "17px"
    lineHeight: "24px"
  body:
    fontFamily: "system-ui"
    fontSize: "16px"
    lineHeight: "24px"
  thread:
    fontFamily: "system-ui"
    fontSize: "16px"
    lineHeight: "23px"
    fontWeight: 500
  button:
    fontFamily: "system-ui"
    fontSize: "16px"
    fontWeight: 600
  meta:
    fontFamily: "system-ui"
    fontSize: "14px"
    lineHeight: "20px"
  small:
    fontFamily: "system-ui"
    fontSize: "13px"
    lineHeight: "18px"
  code:
    fontFamily: "Menlo, monospace"
    fontSize: "14px"
    lineHeight: "22px"
rounded:
  block: "14px"
  field: "16px"
  raised: "17px"
  bubble: "20px"
  read-only: "22px"
  composer: "26px"
  button: "28px"
spacing:
  bar-gap: "10px"
  composer-inset: "12px"
  block-gap: "15px"
  search-inset: "16px"
  transcript-inset: "17px"
  list-inset: "18px"
  pairing-inset: "24px"
components:
  button-primary:
    backgroundColor: "{colors.action}"
    textColor: "{colors.action-ink}"
    typography: "{typography.button}"
    rounded: "{rounded.button}"
    padding: "13px 22px"
  button-secondary:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.button}"
    rounded: "{rounded.button}"
    padding: "13px 22px"
  navigation:
    backgroundColor: "{colors.canvas}"
    textColor: "{colors.ink}"
    typography: "{typography.label}"
    padding: "6px 12px"
  search:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.field}"
  thread-row:
    textColor: "{colors.ink}"
    typography: "{typography.thread}"
    padding: "9px 4px"
  prompt:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.message}"
    rounded: "{rounded.bubble}"
    padding: "11px 16px"
  reply:
    textColor: "{colors.ink}"
    typography: "{typography.message}"
  code-block:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    typography: "{typography.code}"
    rounded: "{rounded.block}"
    padding: "12px 14px"
  composer:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.ink}"
    typography: "{typography.input}"
    rounded: "{rounded.composer}"
    padding: "3px 4px"
  read-only:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.secondary}"
    typography: "{typography.meta}"
    rounded: "{rounded.read-only}"
---
# Design System: Veil Mobile

## Overview

**Creative North Star: "The Codex Conversation"**

The transcript leads. A gray prompt sits on the right and the reply starts at the left margin. Readers can select a paragraph, open a diff and copy code without losing the surrounding explanation.

The centered title keeps the Mac in view. The bottom edge holds either a two-row composer or a short explanation of view-only access. Both keep refresh within reach.

**Key Characteristics:**

- Open replies and right-aligned prompts
- Native type and symbols in Chinese and English
- Inline code disclosures with independent copy controls

## Colors

Follow system appearance. The light tokens and their `-dark` counterparts map to [the native theme](src/theme.ts).

### Primary

- **Action and action ink** provide the strongest contrast for pairing, sending and the copy confirmation. Disabled send uses a gray fill.
- **Addition and danger** distinguish inserted and removed lines. Danger also marks errors and destructive actions.

### Neutral

- **Canvas and surface** coincide in light mode. Charcoal surfaces lift controls and menus above the dark canvas.
- **Paper** groups prompts, code, search and view-only status. **Tint** marks a pressed menu item.
- **Ink** carries the conversation. **Secondary** recedes for subtitles, hints and tools. **Line** separates rows and frames code.

**The Diff Rule.** Keep the signs on changed lines and counts so the diff remains readable without color.

## Typography

Use the platform text face with native language fallback. Use Menlo on iOS and monospace on Android for code and device fingerprints. Token lengths in px represent React Native logical units before system text scaling.

### Hierarchy

- The Veil title and pairing heading identify entry screens. Centered navigation labels share their weight with Mac names.
- Messages have more leading than the composer. Use semibold for emphasis and the larger heading style for the first two Markdown levels.
- Use medium text for conversation titles, regular body text for instructions, meta for draft previews and small for the Mac subtitle.
- Inline code runs at 15. Fenced code uses a tighter line height. The selectable fingerprint uses 22 with 2 units of tracking.

## Layout

Center a single safe-area column up to 740 units wide. Align the header, transcript and bottom controls to this column on tablets. Use the list, transcript and composer insets from the spacing scale. Keep code and tables horizontally scrollable within their own bounds.

Anchor the composer below the scrolling list. Its field grows from 48 to 144 units, capped at 68 when window height is below 500. Limit pairing content to 492 wide. Use the system sheet width on iOS. Limit fallback menus to 510 wide and 88% of available height.

## Elevation & Depth

**Glass and shadows.** Use glass for raised navigation controls, action buttons, the composer and bottom menus. On iOS 26 and later, use native glass for interactive titles, scanner controls, search and pairing fields. Keep Clear and Paste on the same glass surface as their text field. Keep the conversation itself on the plain canvas. When glass is unavailable, use solid surfaces and restore the soft shadow on the composer and raised circular controls. Use SwiftUI bottom sheets on iOS. Fit short menus to their contents and let model lists expand from medium to large. Keep the primary action below the scrolling list. Fallback menus fade over a 30% black scrim. Pairing opens directly on first use and on the navigation stack for additional devices.

**The Open Reply Rule.** Set the assistant's answer directly on the canvas. Give a code block its own boundary only around the disclosure and its contents.

## Shapes

Use hairlines between device rows and above the composer tools. Use a one-unit outline for code and the composer. Give iOS glass toolbar buttons a 48-point square host and draw their icons on a 20-point grid. Let the SwiftUI button handle presses and accessibility. Keep the 34-unit fallback navigation circle and the 31-unit send circle inside targets of at least 44 on iOS and 48 on Android.

## Components

- **Project actions.** For authorized Macs, place New conversation first inside an expanded project, including an empty one. Show the project name, supervised mode and model choices in the sheet. Keep Create below the scrollable options and let the Mac supply the title.
- **Live conversations.** Show the project, Mac and sync state under the title. Tap the title or the model in the composer to see model options and quota. Keep activity groups separate by turn and give plan steps, notices, switches and failures distinct treatments. While the user reads history, preserve the scroll position and offer a shortcut to new messages.

- **Navigation and lists.** One paired Mac opens Conversations directly on first load. With several, show the Mac list first and enable switching from the Conversations subtitle. Back returns to device management. Use 78-unit minimum Mac rows and conversation rows with 44-unit iOS and 48-unit Android minimum targets. Use the matching computer illustration with a route badge in the lower right. Show one line of draft text scoped to that Mac and thread.
- **Connection settings.** Show the Mac and phone illustration above scanning and manual entry. Switch to a small router when editing a connection address. The clipboard marks code entry and the envelope marks a recognized invitation in preview mode. Let the native transport choose routes from the invitation. Keep address overrides behind a disclosure. Use a moving magnifier while reading the fingerprint, a scanning shield while awaiting approval and an amber pulse for errors. Keep the entire fingerprint still, selectable and on one line. Honor Reduce Motion and pause the artwork offscreen.
- **Project browsing.** Keep Needs attention above Recent, followed by Projects and Done & archived. Preview five recent rows when folders are present. Each conversation belongs to one section at a time. Expanded folders take their rows out of Recent. Show the agent mark, pin, task and status indicators. Tint attention rows amber. Show project names outside folders and align the latest activity time on the right. Keep View all in the Recent header.
- **Buttons.** Stack the primary scan action above manual entry on the pairing screen. Keep photo selection in the fixed scanner header only, even when camera access is denied. Use a minimum height of 52, reduce opacity when pressed or disabled, and show a spinner while busy.
- **Scanner.** Extend the camera to all screen edges. Keep controls inside safe areas, with Back and Photos above the central guide and manual entry below it. Stop the sweep for Reduce Motion. Keep the scanner open for another attempt when a code is unrecognized.
- **Pairing.** Android and Expo Go label the preview action “Check a pairing code”. In the iOS development build, ask people to wait for the fingerprint before approving on the Mac. If it fails to load, offer a retry on the phone and explain how to decline on the Mac. If the build lacks fingerprint support, explain how to decline and update Veil.
- **Transcript.** For a new writable conversation, center a 123 × 82 spectral folder and the project name above the composer. Shrink the folder to 84 × 56 when the message area is under 400 units tall. Restore the navigation title when the conversation starts. Long pressing a prompt opens selection, copy and draft actions. Cap prompts at 85% of the column inside the gutters. Place Copy, Quote when available, and Share below each reply. Render these actions at 16 units with 30 units between centers. Align the first glyph with the text. Keep adjacent targets separate and preserve the full 44 or 48 units of touch height. Quote appends Markdown to the current draft. Copy shows a check for 1.6 seconds.
- **Code and diffs.** Label the disclosure with its fence language or the localized fallback. Start collapsed at 13 lines or 1,200 characters. Keep Copy available when collapsed. Derive counts only from diff and patch fences.
- **Composer.** Darken the outline to secondary on focus in light mode and lighten it in dark mode. Keep the model selector beside the insertion tools and send on the right. Move code to the insert menu on narrow screens. Refresh stays in the conversation menu when a model is shown. Disable empty or oversized submissions. Show a spinner during delivery and retain an unconfirmed draft with a retry action.
- **View only.** Replace the composer with a lock, scope text and refresh. Keep selection, copy and share available. When reading older messages, show the down arrow in the composer toolbar or the view-only footer so it stays clear of the transcript.
- **Feedback.** Use three quiet placeholder lines while loading. Pair a failure message with a warning symbol and a retry action when available.

## Do's and Don'ts

### Do:

- **Do** keep the Mac name under the title and allow the title two lines.
- **Do** keep drafts in memory across navigation and show failed drafts in the error color.
- **Do** give icon buttons localized labels and preserve native touch targets.

### Don't:

- **Don't** add file lists, command history or model controls without corresponding host data.
- **Don't** force the reader to the bottom on refresh while they are reading earlier messages.
- **Don't** present a recognized pairing code as a successful connection.
