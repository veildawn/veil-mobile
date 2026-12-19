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
            let rowWatch = try await restored.subscribe(hostID: paired.id, window: 1, statusIDs: [created, thread.id])
            let firstRow = try await restored.nextThreadStatus(rowWatch)
            let secondRow = try await restored.nextThreadStatus(rowWatch)
            guard Set([firstRow.id, secondRow.id]) == Set([created, thread.id]) else {
                output("result", "Failed: initial list statuses"); return
            }
            for _ in 0..<4 {
                async let catalog = restored.providers(hostID: paired.id)
                let library = try await restored.library(hostID: paired.id)
                _ = try await catalog
                guard library.threads.count == 2, library.projects.count == 1 else {
                    output("result", "Failed: refresh alongside live rows"); return
                }
            }
            try await transport.manageThread(hostID: paired.id, threadID: created, action: "pin",
                                             value: "true", requestID: "pin-example")
            let pinned = try await restored.nextThreadStatus(rowWatch)
            await restored.endThread(rowWatch)
            guard pinned.id == created, pinned.pinned else {
                output("result", "Failed: live list change"); return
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
            var answered = false, approved = false, reviewed = false
            for _ in 0..<60 {
                let update = try await restored.nextUpdate(watch)
                guard case .delta = update.kind else { output("result", "Failed: expected delta"); return }
                for request in update.delta.requests where request.status == .open {
                    guard request.presentThreadID == created else { output("result", "Failed: request scope"); return }
                    let decision: String
                    switch request.kind {
                    case .question where request.questions.first?.id == "choice":
                        decision = #"{"kind":"DECISION_KIND_ANSWER","answers":[{"questionId":"choice","values":["A"]}]}"#
                        answered = true
                    case .fileChangeApproval where request.paths == ["sample.txt"]:
                        let detail = try await restored.activityDetail(hostID: paired.id, threadID: created, itemID: request.itemID)
                        guard detail.mobileFiles.first?.patch == "+example edit" else {
                            output("result", "Failed: missing edit preview"); return
                        }
                        reviewed = true
                        decision = #"{"kind":"DECISION_KIND_ACCEPT"}"#
                    case .commandApproval where request.command == "echo example":
                        decision = #"{"kind":"DECISION_KIND_ACCEPT","optionId":"accept"}"#
                        approved = true
                    default: output("result", "Failed: unexpected request"); return
                    }
                    try await transport.respond(hostID: paired.id, threadID: created, requestID: request.id,
                                                decision: decision, key: UUID().uuidString)
                }
                for row in update.delta.items {
                    kinds[row.id] = row.kind
                    if !row.text.isEmpty { bodies[row.id] = row.text }
                }
                for op in update.delta.appends {
                    if op.replace { bodies[op.itemID] = op.text }
                    else { bodies[op.itemID, default: ""] += op.text }
                }
                if bodies.contains(where: { kinds[$0.key] == .userMessage && $0.value == text }) &&
                    bodies.contains(where: { kinds[$0.key] == .assistantMessage && $0.value.hasSuffix("![Preview](./图%20片.png) [Audio](large.wav)") }) {
                    guard answered && reviewed && approved else { output("result", "Failed: missing phone decisions"); return }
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
                    for level in ["read", "send"] {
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
                        guard current?.canCreate == (level == "send"), current?.canSend == (level == "send"),
                              current?.canManage == (level == "send"), current?.canViewMedia == true,
                              current?.canViewDetails == true else {
                            output("result", "Failed: permission refresh"); return
                        }
                        if level == "read" {
                            do {
                                _ = try await create()
                                output("result", "Failed: read-only project creation"); return
                            } catch PhoneLinkError.denied {}
                            guard let item = latest.snapshot.items.first(where: { $0.kind == .assistantMessage }),
                                  let home = item.text.firstMatch(of: #/!\[Home\]\((/tmp/vp-mobile-[^/]+/home.png)\)/#) else {
                                output("result", "Failed: missing reply"); return
                            }
                            for path in [String(home.1), "./图 片.png", "large.wav"] {
                                let id = UUID().uuidString
                                let uri = try await restored.messageMedia(hostID: paired.id, threadID: created, itemID: item.id, path: path, id: id)
                                let file = URL(string: uri)!
                                let bytes = try Data(contentsOf: file)
                                guard path.hasSuffix(".png") ? UIImage(data: bytes) != nil : bytes.count == (4 << 20) + 12 else {
                                    output("result", "Failed: media bytes"); return
                                }
                                await restored.releaseMedia(id)
                                guard !FileManager.default.fileExists(atPath: file.path) else {
                                    output("result", "Failed: media cleanup"); return
                                }
                            }
                        }
                    }
                    output("result", "Passed: concurrent list refresh, approval diff, updated temporary screenshot, workspace image, multi-chunk audio, cleanup, iOS Keychain, model, live device status, direct path, idempotent project conversation, selected model, live cross-client VP deltas, reconnect, pagination and permission changes without pairing.")
                    return
                }
            }
            output("result", "Failed: no streamed host reply")
        } catch {
            output("result", "Failed: " + String(describing: type(of: error)) + " " + ((error as? PhoneLinkError)?.errorDescription ?? ""))
        }
    }
}
