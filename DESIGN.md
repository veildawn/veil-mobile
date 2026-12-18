---
name: Veil Mobile
description: A Codex-style conversation reader and composer for phones and tablets.
colors:
  canvas: "#FFFFFF"
  bubble: "#FFF3ED"
  bubble-ink: "#90401A"
  activity-icon: "#909090"
  prompt: "#DCE8FC"
  prompt-ink: "#0F2747"
  disclosure: "#1D559F"
  activity: "#757575"
  shell: "#F8F8F8"
  composer: "#FFFFFF"
  composer-ink: "#1D1D1F"
  composer-focus: "#1A6FD8"
  send: "#2B6CD9"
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
  bubble-dark: "#42291E"
  bubble-ink-dark: "#FFD7BC"
  activity-icon-dark: "#A0A0A0"
  prompt-dark: "#193E76"
  prompt-ink-dark: "#F2F6FD"
  disclosure-dark: "#BCD9FF"
  activity-dark: "#ACACAC"
  shell-dark: "#1D1D1D"
  composer-dark: "#343434"
  composer-ink-dark: "#ECECEC"
  composer-focus-dark: "#5AA9FF"
  send-dark: "#2C67C5"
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
    fontSize: "16.5px"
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
  raised: "22px"
  bubble: "20px"
  read-only: "22px"
  composer: "26px"
  button: "28px"
spacing:
  bar-gap: "10px"
  composer-inset: "18px"
  block-gap: "15px"
  search-inset: "19px"
  transcript-inset: "24px"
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
    padding: "0 19px 8px"
  search:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.field}"
  thread-row:
    textColor: "{colors.ink}"
    typography: "{typography.thread}"
    padding: "9px 4px"
  prompt:
    backgroundColor: "{colors.bubble}"
    textColor: "{colors.bubble-ink}"
    typography: "{typography.message}"
    rounded: "{rounded.bubble}"
    padding: "9px 15px"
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
    backgroundColor: "{colors.composer}"
    textColor: "{colors.composer-ink}"
    typography: "{typography.input}"
    rounded: "{rounded.composer}"
    padding: "2px"
  read-only:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.secondary}"
    typography: "{typography.meta}"
    rounded: "{rounded.read-only}"
---
# Design System: Veil Mobile

## Overview

**Creative North Star: "The Codex Conversation"**

The transcript leads. A warm peach prompt sits on the right and the reply starts at the left margin. Readers can select a paragraph, open a diff and copy code without losing the surrounding explanation.

The conversation header places the Mac and project beneath a left-aligned title. The bottom edge holds either a two-row composer or a short explanation of view-only access. Both keep refresh within reach.

**Key Characteristics:**

- Open replies and right-aligned prompts
- Native type and symbols in Chinese and English
- Inline code disclosures with independent copy controls

## Colors

Follow system appearance. The light tokens and their `-dark` counterparts map to [the native theme](src/theme.ts).

### Primary

- **Action and action ink** provide the strongest contrast for pairing and the copy confirmation. Match the Mac input, focus ring and blue Send control in both appearances. Disabled send uses a gray fill.
- **Addition and danger** distinguish inserted and removed lines. Danger also marks errors and destructive actions.

### Neutral

- **Canvas and surface** coincide in light mode. Charcoal surfaces lift controls and menus above the dark canvas.
- **Paper** groups code, search and view-only status. **Tint** marks a pressed menu item.
- **Ink** carries the conversation. **Secondary** recedes for subtitles, hints and tools. **Line** separates rows and frames code.

**The Diff Rule.** Keep the signs on changed lines and counts so the diff remains readable without color.

## Typography

Use the platform text face with native language fallback. Use Menlo on iOS and monospace on Android for code and device fingerprints. Token lengths in px represent React Native logical units before system text scaling.

### Hierarchy

- The Veil title and pairing heading identify entry screens. Centered navigation labels share their weight with Mac names.
- Use a 26-unit line height for messages and 24 for the composer. Use semibold for emphasis and the larger heading style for the first two Markdown levels.
- Use medium text for conversation titles, regular body text for instructions, meta for draft previews and small for the Mac subtitle.
- Inline code runs at 15. Fenced code uses a tighter line height. The selectable fingerprint uses 22 with 2 units of tracking.

## Layout

Center a single safe-area column up to 740 units wide. Align the header, transcript and bottom controls to this column on tablets. Use the list, transcript and composer insets from the spacing scale. Keep code and tables horizontally scrollable within their own bounds.

Anchor the composer below the scrolling list. Its field grows from 48 to 144 units, capped at 68 when window height is below 500. Limit pairing content to 492 wide. Use the system sheet width on iOS. Limit fallback menus to 510 wide and 88% of available height.

## Elevation & Depth

**Glass and shadows.** Use glass for raised navigation controls, action buttons, the composer and bottom menus. On iOS 26 and later, use native glass for the Mac switcher, scanner controls, search and pairing fields. Keep Clear and Paste on the same glass surface as their text field. Keep the conversation itself on the plain canvas. When glass is unavailable, use solid surfaces and restore the soft shadow on the composer and raised circular controls. Use SwiftUI bottom sheets on iOS. Fit short menus to their contents and let model lists expand from medium to large. Put confirmation beside the model picker title. Fallback menus fade over a 30% black scrim. Pairing opens directly on first use and on the navigation stack for additional devices.

**The Open Reply Rule.** Set the assistant's answer directly on the canvas. Give a code block its own boundary only around the disclosure and its contents.

## Shapes

Use hairlines between device rows. Use a one-unit outline for code and the composer. Set the toolbar 19 units inside each safe edge with 11 units between the title and controls. Render 22-unit icons in 44-point circles on iOS and 48-unit circles on Android. Use the same ink for all enabled toolbar icons, including Filter. Use light ink over the camera. Draw paths at their final size with a 2-unit stroke, round caps and round joins. Outline circles and capsules with the same 0.5-unit rim. Use a capsule of the same height for labeled controls or paired actions. Give Refresh and More separate 49-unit targets in the conversation capsule. Keep SwiftUI hit testing and accessibility on native glass. Keep the 34-unit send circle inside a target of at least 44 on iOS and 48 on Android.

## Components

- **Project actions.** For authorized Macs, place New conversation first inside an expanded project, including an empty one. Open a focused, empty composer using an available default model. Send the first message to start a supervised thread in the project folder. Let the Mac supply the title.
- **Conversation menu.** Open More at the top right of the conversation. Align the 250-unit glass menu with the top and right edges of the capsule. Start with New thread. Group Pin, Rename, Copy thread ID and Archive under the current title. Finish with Subagents, Changes and Files. Draw each outline at 22 units with a 1.75-unit stroke. Reserve red for Archive. Require the Mac management grant to change conversations and scope detail views to loaded messages.
- **Live conversations.** Keep the 15/20 semibold title on one line directly on the canvas and fade its trailing edge. Set the Mac name and project name in 12/16 secondary text on the next line, separated by a middle dot. Let the Mac name truncate first. Replace that line with a warning while reconnecting. Keep the title static. Tap the model below the input to browse accounts and models. Keep search global and make account browsing independent of model selection. Use a sidebar for accounts and horizontal tabs at large text sizes. Open both lists at the current selection. Keep the chosen model and account visible in the footer alongside the reasoning effort button. Apply the model and effort to the conversation together on confirmation. Keep activity groups separate by turn and give plan steps, notices, switches and failures distinct treatments. While the user reads history, preserve the scroll position and offer a shortcut to new messages.

- **Navigation and lists.** One paired Mac opens Conversations directly on first load. With several, show the Mac list first and enable switching from the Conversations subtitle. Back returns to device management. Use 78-unit minimum Mac rows and conversation rows with 44-unit iOS and 48-unit Android minimum targets. Use the matching computer illustration with a route badge in the lower right. Show one line of draft text scoped to that Mac and thread.
- **Connection settings.** Show the Mac and phone illustration above scanning and manual entry. Switch to a small router when editing a connection address. The clipboard marks code entry and the envelope marks a recognized invitation in preview mode. Let the native transport choose routes from the invitation. Keep address overrides behind a disclosure. Use a moving magnifier while reading the fingerprint, a scanning shield while awaiting approval and an amber pulse for errors. Keep the entire fingerprint still, selectable and on one line. Honor Reduce Motion and pause the artwork offscreen.
- **Project browsing.** Keep Needs attention above Recent, followed by Projects and Done & archived. Preview five recent rows when folders are present. Each conversation belongs to one section at a time. Expanded folders take their rows out of Recent. Show the agent mark, pin, task and status indicators. Tint attention rows amber. Show project names outside folders and align the latest activity time on the right. Keep View all in the Recent header.
- **Buttons.** Stack the primary scan action above manual entry on the pairing screen. Keep photo selection in the fixed scanner header only, even when camera access is denied. Use a minimum height of 52, reduce opacity when pressed or disabled, and show a spinner while busy.
- **Scanner.** Extend the camera to all screen edges. Keep controls inside safe areas, with Back and Photos above the central guide and manual entry below it. Stop the sweep for Reduce Motion. Keep the scanner open for another attempt when a code is unrecognized.
- **Pairing.** Android and Expo Go label the preview action “Check a pairing code”. In the iOS development build, ask people to wait for the fingerprint before approving on the Mac. If it fails to load, offer a retry on the phone and explain how to decline on the Mac. If the build lacks fingerprint support, explain how to decline and update Veil.
- **Transcript.** Leave the empty transcript blank and keep the project name in the navigation bar. Long pressing a prompt opens selection, copy and draft actions. Cap prompts at 68% of the column inside the gutters. Display prompts and replies in full. Render Markdown images and players in reading order. Respect Reduce Motion. Place Copy, Quote when available, and Share below each final reply. Tap a progress update to show its actions. Render these actions at 16 units with 30 units between centers. Align the first glyph with the text. Keep adjacent targets separate and preserve the full 44 or 48 units of touch height. Quote places a removable two-line preview above the editable draft. Send quotes in order as Markdown before the reply. Mark quoted text with the quote icon and quieter 14-unit type directly on the composer or prompt surface. Separate the reply with a horizontal hairline. Keep the composer quote and close icons aligned with the add and send buttons. Copy shows a check for 1.6 seconds.
- **Activity.** Use one muted row per activity and show a chevron only when details exist. Use the tool name or target supplied by the host. Group consecutive completed calls with the same name, identical command summaries or image views within one turn. Keep running and failed steps separate. Show duration in the expanded command and page through repeated commands individually. Load details only on expansion with explicit Mac permission. Offer separate copy actions for the command and output, a wrap toggle and image thumbnails that open the original on tap with media permission.
- **Agent handoffs.** Match the Mac timeline with a centered title between two rules. Pair each agent mark with its name and emphasize the destination. Let long labels wrap. Show the summary below the title when available and offer a disclosure only when the Mac supplies handoff text.
- **Code and diffs.** Show code directly with its fence language or the localized fallback and a separate Copy action. Start plans and activity groups collapsed. Derive counts only from diff and patch fences.
- **Composer.** Place Add, the input and Send on one row. Draw 20-unit icons with rounded 1.75-unit strokes. Below the field, give the model, reasoning effort, permissions and remaining quota separate controls. Float effort and usage popups over the conversation without moving the input. Mark the current effort with a checkmark. Use the same effort popup in the model picker. Compact permission labels to icons when space is tight. Use orange for full access. Show Camera, Photos and Files above Add. Keep Refresh in the top capsule. Accept attachments without text. Show a spinner during delivery and retain an unconfirmed draft with a retry action.
- **Thinking.** Follow the Mac thinking orb at 18 points and 30 fps. Morph the blue sphere into a dotted V and back every 8.24 seconds. Show the static V when Reduce Motion is enabled.
- **View only.** Replace the composer with a lock, scope text and refresh. Keep selection, copy and share available. When reading older messages, show the down arrow above the composer or in the view-only footer so it stays clear of the transcript.
- **Feedback.** Use three quiet placeholder lines while loading. Pair a failure message with a warning symbol and a retry action when available.
- **Conversation loading failures.** When the list is unavailable, center the Mac and speech bubble illustration above the recovery steps, a primary retry button and a link to connection settings. Keep the illustration in place during retries and show progress inside the button. If conversations or projects are already available, preserve them and show a compact refresh warning above the list.

## Do's and Don'ts

### Do:

- **Do** keep the conversation title and its subtitle aligned to the same leading edge.
- **Do** keep drafts in memory across navigation and show failed drafts in the error color.
- **Do** give icon buttons localized labels and preserve native touch targets.

### Don't:

- **Don't** add file lists, command history or model controls without corresponding host data.
- **Don't** force the reader to the bottom on refresh while they are reading earlier messages.
- **Don't** present a recognized pairing code as a successful connection.
