import Foundation
import SwiftProtobuf
import UIKit

@main final class NativeProbe: UIResponder, UIApplicationDelegate {
    var window: UIWindow?
    func application(_ application: UIApplication, didFinishLaunchingWithOptions options: [UIApplication.LaunchOptionsKey: Any]?) -> Bool {
        let screen = UIViewController()
        screen.view.backgroundColor = .systemBackground
        let window = UIWindow(frame: UIScreen.main.bounds)
        window.rootViewController = screen
        window.makeKeyAndVisible()
        self.window = window
        Task { await Self.test() }
        return true
    }
    static func test() async {
        let env = ProcessInfo.processInfo.environment
        guard let hostPath = env["VEIL_FIXTURE_DIR"] else { return }
        let dir = URL(fileURLWithPath: hostPath, isDirectory: true)
        func output(_ name: String, _ text: String) {
            try? text.write(to: dir.appendingPathComponent(name), atomically: true, encoding: .utf8)
        }
        do {
            let transport = PhoneTransport(vault: PhoneKeychain(service: "com.veildawn.veil.PairingProbe"))
            let code = try String(contentsOf: dir.appendingPathComponent("invite"), encoding: .utf8)
            let key = try await transport.fingerprint()
            output("phone-fingerprint", key)
            let paired = try await transport.pair(code, deviceName: "Isolated iOS Simulator")
            let restored = PhoneTransport(vault: PhoneKeychain(service: "com.veildawn.veil.PairingProbe"))
            let stored = try await restored.listHosts()
            guard stored.first?.id == paired.id, stored.first?.model == "Mac mini" else { output("result", "Failed: iOS Keychain restore"); return }
            let presence = await restored.startHostStatus(hostID: paired.id)
            guard await restored.nextHostStatus(presence) == "direct" else {
                output("result", "Failed: live device route"); return
            }
            let threads = try await restored.threads(hostID: paired.id)
            await restored.endThread(presence)
            guard threads.count == 1, let thread = threads.first, paired.grant.coversAllThreads,
                  !thread.summary.driver.isEmpty, !thread.projectID.isEmpty, thread.projectName == "Example", thread.updatedAtMs > 0 else {
                output("result", "Failed: project metadata"); return
            }
            let providers = try await restored.providers(hostID: paired.id)
            guard paired.grant.canCreate, let source = providers.providers.first(where: { $0.driver == "replay" }),
                  let model = source.models.first, source.executablePath.isEmpty, !source.hasAccount else {
                output("result", "Failed: project grant or model catalog"); return
            }
            func create() async throws -> String {
                try await restored.createThread(hostID: paired.id, projectID: thread.projectID, title: "Example",
                                                instance: source.id, model: model.id, requestID: "create-example")
            }
            let created = try await create()
            guard try await create() == created, created != thread.id else {
                output("result", "Failed: repeated project creation"); return
            }
            let watch = try await restored.subscribe(hostID: paired.id, threadID: created)
            let initial = try await restored.nextUpdate(watch)
            guard case .snapshot = initial.kind, initial.snapshot.thread.id == created, initial.snapshot.thread.selection.model == model.id else {
                output("result", "Failed: initial stream snapshot"); return
            }
            let text = "Synthetic text from the isolated iOS simulator."
            try await transport.send(hostID: paired.id, threadID: created, text: text, requestID: "ios-native-qa",
                                     route: .with { $0.instanceID = source.id; $0.model = model.id })
            var bodies: [String: String] = [:]
            var kinds: [String: VPItemKind] = [:]
            for _ in 0..<60 {
                let update = try await restored.nextUpdate(watch)
                guard case .delta = update.kind else { output("result", "Failed: expected delta"); return }
                for row in update.delta.items {
                    kinds[row.id] = row.kind
                    if !row.text.isEmpty { bodies[row.id] = row.text }
                }
                for op in update.delta.appends {
                    if op.replace { bodies[op.itemID] = op.text }
                    else { bodies[op.itemID, default: ""] += op.text }
                }
                if bodies.contains(where: { kinds[$0.key] == .userMessage && $0.value == text }) &&
                    bodies.contains(where: { kinds[$0.key] == .assistantMessage && $0.value == "Replay-only reply to the paired phone." }) {
                    await restored.endThread(watch)
                    let reconnect = try await restored.subscribe(hostID: paired.id, threadID: created)
                    let latest = try await restored.nextUpdate(reconnect)
                    await restored.endThread(reconnect)
                    let page = try await restored.conversation(hostID: paired.id, threadID: created)
                    guard latest.snapshot.items.contains(where: { $0.text == text }),
                          page.messages.contains(where: { $0.text == text }),
                          try latest.jsonString().contains("ITEM_KIND_USER_MESSAGE") else {
                        output("result", "Failed: reconnect or history"); return
                    }
                    for level in ["read", "create"] {
                        let id = try await restored.subscribe(hostID: paired.id)
                        output("access", level)
                        do {
                            _ = try await restored.nextUpdate(id)
                            output("result", "Failed: unexpected item on access connection")
                            return
                        } catch { /* The Mac closes the previous grant's connection. */ }
                        let fresh = try await restored.subscribe(hostID: paired.id, threadID: created)
                        _ = try await restored.nextUpdate(fresh)
                        await restored.endThread(fresh)
                        let current = try await restored.listHosts().first?.grant
                        guard current?.canCreate == (level == "create"), current?.canSend == (level == "create") else {
                            output("result", "Failed: permission refresh"); return
                        }
                        if level == "read" {
                            do {
                                _ = try await create()
                                output("result", "Failed: read-only project creation"); return
                            } catch PhoneLinkError.denied {}
                        }
                    }
                    output("result", "Passed: iOS Keychain, model, live device status, direct path, idempotent project conversation, selected model, live cross-client VP deltas, reconnect, pagination and permission changes without pairing.")
                    return
                }
            }
            output("result", "Failed: no streamed host reply")
        } catch {
            output("result", "Failed: " + String(describing: type(of: error)) + " " + ((error as? PhoneLinkError)?.errorDescription ?? ""))
        }
    }
}
