# Veil Mobile

An Expo SDK 58 client (Expo 58.1.4, React Native 0.88.2 and React 19.3.0) for a pairing-enabled Veil Mac. Both development and internal iOS builds include the native transport for live connections. Expo Go and Android can preview the UI without simulating connections or messages.

## Connecting to a Mac

On first launch or when adding a Mac, open **Settings → Host → Phone Access** on the Mac. On your phone, tap **Scan pairing QR code** or **Use a pairing code**. Veil automatically uses the direct addresses and available relay information from the code. Compare the fingerprint and approve the phone on the Mac to save the connection.

[Full-screen scanner](design/screens/scanner-photo.png) · [Scanner video](design/screens/scanner.mp4) · [Pairing flow](design/screens/pairing-flow.png) · [Pairing animations](design/screens/pairing-motion.mp4). These iOS Simulator previews use a simulated camera feed, a test QR code and simulated Mac approval.

- Leave **Advanced connection settings** blank for automatic routing. To use a specific direct socket, enter an IP address and UDP port such as `192.0.2.1:1234` or `[2001:db8::1]:1234`.
- Center the QR code on your Mac in the full-screen scanner. Tap **Use a pairing code** at the bottom to switch to manual entry.
- Tap **Scan pairing QR code**, then **Choose from Photos** at the top right of the scanner. The phone reads the image locally without camera access. If the image contains multiple distinct pairing codes, crop it to one code and try again.
- Entering an HTTPS address pins the relay to that origin. A mismatch stops pairing. Keep the relay registration code on the Mac.
- Open **… → Connection settings** next to a Mac to review the address. Changes require a new pairing code from that Mac.

The device list and Mac switcher monitor visible Macs and offer name search for larger lists. Green links indicate a direct connection, a blue globe indicates a Mac connected to the relay, and a gray minus indicates offline. The updated iOS module and registry-mode relay share one status stream per group of up to 48 Macs on the same relay. The phone checks the actual route for local network candidates. Older relays, an interrupted feed, and revoked grants leave the affected status badge and text hidden.

## Using conversations

[Conversation preview](design/screens/timeline/refined.png) · [All 11 message kinds](design/screens/timeline/overview.png) · [Dark mode](design/screens/timeline/refined-live-dark.png). These iOS Simulator captures use synthetic data.

- With one paired Mac, Veil opens its conversation list directly. With several, choose a Mac first. Tap the device name above the list to switch, or go back to add or forget a Mac.
- Check **Needs attention** for attention requests. **Recent** comes before **Projects**, with pinned conversations first, then latest activity. When projects are available, tap **View all** to see more than five. Expanding a project moves its conversations out of Recent. Conversations without a project remain in Recent.
- Search project names or conversation titles, or filter by **Needs attention** or **Running**. Expand **Done & archived** to read inactive conversations. Unarchive a conversation before sending. The list refreshes while visible. Pull down for an immediate update. Open a conversation to subscribe to live updates. Load older messages at the top. Returning to the foreground or reconnecting restores a fresh snapshot.
- Tap the model below the composer to open the picker at the current account and model. Browse accounts or search across them. Tap the lightbulb at the bottom to choose a supported reasoning level. The checkmark saves the model and level together for the conversation. The lightbulb below the composer changes the level directly. Tap the remaining percentage for a popup showing usage windows, reset times and credits when available. The percentage follows the first window reported by the provider.
- Expand a project and tap **New conversation** at the top. The composer opens with a default model selected. Sending the first message starts a supervised conversation in the project folder. No title is required. On the Mac, open **Settings → Host → Phone Access** and select **Send and create conversations** next to the phone. You can switch back to **Read only** or **Send messages** at any time. The phone reconnects without pairing again. Both apps must use the same protocol version.
- [iOS timeline preview](design/screens/timeline/timeline.mp4) uses synthetic messages. Activity groups start collapsed. Tap a group to see individual commands or image previews. Tap a command to open its Shell card, copy the command and output separately, or switch line wrapping. Tap a thumbnail to enlarge it.
- By default only summaries are shared. On the Mac, turn on **View commands, output and images** under **Settings → Host → Phone Access** for a trusted device. This is a separate permission even for devices with management access. Commands and output can contain secrets. The phone requests details only when opened and shows up to the last 256 KiB of output. Expand an image viewing activity to see thumbnails.
- Enable **View conversation media** separately in Phone Access to display local images in assistant replies, play video and audio, and load the original when you tap an activity thumbnail. This permission is off by default. The Mac resolves relative references such as `![Home](./images/home.png)` in the conversation’s workspace and only returns unchanged files in that workspace or local temporary directories. Images are limited to 24 MiB and audio and video to 128 MiB. Playback depends on device codec support. Tap external media to connect to the displayed site.
- Copy, quote or share a reply. Code blocks scroll horizontally and copy separately. Only `diff` and `patch` blocks show counts of added and removed lines.
- Scroll up to pause automatic scrolling. Tap **New messages** above the composer to catch up. Tap a plan or activity heading to toggle its details.
- Tap or long press your message to copy its text or append it to your current draft.
- Tap **+** to use Camera, Photos or Files. Attach up to 10 nonempty files totaling 6 MiB, with or without text. Messages and code blocks appear in full. Plans and activity start collapsed.
- In **Settings → Host → Phone Access** on the Mac, explicitly enable **Manage conversations and permissions** for a trusted phone to send attachments, pin, rename or archive conversations and change permissions. Tap the shield below the input to see the current agent’s modes. Full access requires confirmation and can allow changes outside the workspace. View-only conversations support reading, copying, sharing and refreshing.
- Draft previews appear in the conversation list. A failed send keeps the draft for retry. Drafts stay in memory per Mac and conversation until sent, cleared, forgotten with the Mac, or the app process exits.

The [pairing screen](design/screens/pairing.png), [expanded project](design/screens/expanded.png), [light conversation](design/screens/conversation.png), [dark conversation](design/screens/conversation-dark.png), [device picker](design/screens/devices.png) and [conversation list](design/screens/threads.png) are simulator captures with test data.

## Development

```sh
npm ci
npm run check:deps
npm run typecheck
npm test
npm run export:mobile
```

On iOS, menus use SwiftUI bottom sheets from `@expo/ui`. iOS 26 and later use native glass buttons and `expo-glass-effect` for interactive titles and text fields. Earlier iOS versions keep solid buttons and fields. Rebuild existing development clients to include `react-native-svg` for the toolbar and message actions.

Android builds use [react-native-liquid-glassmorphism](https://github.com/himanshu-lal4/react-native-liquid-glassmorphism) for refraction on Android 13+, blur on Android 12 and tinted surfaces on older versions. Run `npm run android` to build the native module. Expo Go on Android shows solid controls.

### Native iOS build

Use Xcode, CocoaPods, iOS 17.5 or later, and the local Mac source implementing **phone pairing protocol 1**. Preparation copies the matching VP definitions and verifies the pinned iroh Swift v1.2.0 sources and binary against SHA-256 digests.

```sh
VEIL_MACOS_DIR=/path/to/veil-macos-pairing-branch npm run native:prepare
if [ -d ios ]; then (cd ios && pod install); fi
npm run ios
```

Photo selection uses the native image picker. Rebuild existing iOS development clients after installing dependencies to enable it.

Rebuild both the Mac host and the iOS native module for live subscriptions, usage, model selection and project conversation creation. Native preparation also imports supported English and Chinese error and notice labels from the Mac catalog. For later JavaScript changes, run `npm run start:dev`. Repeat preparation and rebuild when the Mac protocol definitions change.

The Mac also needs the pairing implementation and its matching `veil-link` sidecar. The published Mac 0.1.6 does not provide this combination. See `Docs/MobilePairing.zh-CN.md` in the Mac pairing branch for the wire contract. Release-ready binary packaging for both Mac architectures is not included.

1. In Veil on the Mac, open Phone Access and show the pairing code. Leave access read-only unless the phone should also submit text.
2. Scan the Mac’s QR code or paste the invitation in the iOS app. Match the device fingerprint on both screens before accepting on the Mac.
3. New pairings can open all current and future conversations. Pair again to upgrade a single-conversation grant. Messages stream while the conversation is open. Remove the device on the Mac to revoke access.

The Expo SDK 58 development build ran on an arm64 iOS 26.5 simulator. A local Mac test host with a synthetic conversation exercised pairing, approval, sending and receiving text, streaming updates across clients, creating a project conversation, choosing a model and restoring a draft. Separate isolated tests covered device-only Keychain storage, denied access, de-duplication, and revocation. No physical iPhone or public relay was tested. Direct connections and registry-based HTTPS relays are supported on iOS. Configure the relay on the Mac before pairing. Native Android connections are unavailable.

### Internal iPhone distribution with Expo

The `preview` profile produces a standalone Release build of `com.veildawn.code.mobile` with Ad Hoc signing. Run `native:prepare` as described above before the first build and whenever the protocol changes. The upload rules in `.easignore` include the locally prepared Swift protocol and iroh dependencies. Expo regenerates the iOS project in the cloud.

Run these commands from the project root. The `ios:preview` script uses EAS CLI 28.5.0 and works outside a Git repository. Older versions can report [iTunes service key is empty](https://github.com/expo/eas-cli/issues/4392) during Apple sign-in.

1. For new devices only, run `EAS_NO_VCS=1 npx eas-cli@28.5.0 device:create`. Choose **Developer Portal** and select just the test devices, or choose **Website** and scan the QR code on the iPhone.
2. Run `npm run ios:preview`. When prompted, sign in to your Apple Developer account, complete two-factor authentication and confirm the device list.
3. Open the resulting install link on a registered iPhone and tap **Install**. To add a device later, register it and run `EAS_NO_VCS=1 npx eas-cli@28.5.0 build:resign --platform ios --target-profile preview` to sign the existing build again.

[简体中文](README.zh-CN.md)
