# Veil Mobile

<!-- impeccable:product-schema 1 -->

## Platform

adaptive

## Users

People who already use Veil on a Mac can pick up an existing conversation from their phone. Prioritize reading code, copying and quoting replies, refreshing messages and returning to drafts.

## Operating context

The iOS development build pairs with a Mac through a QR code or a pasted invitation. The person verifies a device fingerprint on the Mac and approves the phone there. Android and builds without the native transport support preview only. See README.md and README.zh-CN.md.

## Capabilities and constraints

- The host grants access to conversations and separately permits text submission. Keep view-only access usable. A missing transport never implies a successful pairing.
- Open the conversations directly on launch when exactly one Mac is paired. With multiple Macs let the user choose first. Back navigation always allows device management.
- The current bridge supplies device names and families, route details, project names and IDs, thread titles, activity times, driver and status indicators, and all VP timeline item kinds via snapshots, deltas and paginated history. Show safe activity summaries, model choices and usage windows. Only newly approved create grants can add supervised project conversations.
- Drafts stay in memory, scoped to a Mac and conversation. The native layer owns pairing secrets. Forgetting a Mac on the phone clears local state. Revocation happens on the Mac.
- Support Chinese and English and follow the system appearance and text size.

## Brand commitments

Keep the Veil name. The user chose the Codex conversation design in design/conversation/veil-codex-v2.png for the whole app.
