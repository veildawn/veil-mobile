import ExpoModulesCore
import UIKit
import SwiftProtobuf

private func hostInfo(_ host: PhoneHost) -> [String: Any] {
    ["id": host.id, "name": host.name, "canSend": host.grant.canSend, "canCreate": host.grant.canCreate,
     "model": host.model ?? "", "lastPath": host.lastPath ?? "",
     "mode": host.relay == nil ? "direct" : host.addresses.isEmpty ? "relay" : "automatic",
     "address": host.relay?.url ?? host.addresses.first ?? ""]
}

private func threadInfo(_ thread: PhoneThread) -> [String: Any] {
    let row = thread.summary
    let status: String = switch row.status {
    case .queued, .preparing: "queued"
    case .starting, .running: "running"
    case .waitingApproval, .waitingAnswer: "waiting"
    case .failed, .limited: "failed"
    case .cannotRun, .interrupted, .waitingGate: "blocked"
    case .waitingHandback: "handback"
    default: "idle"
    }
    let lifecycle: String = switch row.lifecycle {
    case .done: "done"
    case .later: "later"
    case .archived: "archived"
    default: "active"
    }
    return ["id": row.id, "title": row.title, "projectId": row.projectID, "projectName": thread.projectName,
            "updatedAtMs": row.updatedAtMs, "pinned": row.pinned, "driver": row.driver,
            "status": status, "lifecycle": lifecycle, "pending": Int(row.pendingRequests),
            "needsYou": row.group == .needsYou, "task": !row.taskID.isEmpty,
            "delegated": !row.roleID.isEmpty && !row.parentThreadID.isEmpty && row.pipelineTemplate.isEmpty]
}

public final class VeilHostTransportModule: Module {
    private let transport = PhoneTransport()

    public func definition() -> ModuleDefinition {
        let link = transport
        Name("VeilHostTransport")
        Constant("contractVersion") { 2 }

        AsyncFunction("fingerprint") { () async throws -> String in
            try await link.fingerprint()
        }

        AsyncFunction("listHosts") { () async throws -> sending [[String: Any]] in
            try await link.listHosts().map(hostInfo)
        }

        AsyncFunction("validAddress") { (mode: String, address: String) -> Bool in
            (try? PhoneRoute.parse(mode: mode, address: address)) != nil
        }

        AsyncFunction("pairConfigured") {
            (code: String, mode: String, address: String, expectedID: String?) async throws -> sending [String: Any] in
            let name = await MainActor.run { UIDevice.current.name }
            do {
                let route = try PhoneRoute.parse(mode: mode, address: address)
                let host = try await link.pair(code, deviceName: name, route: route, expectedID: expectedID)
                return hostInfo(host)
            } catch PhoneLinkError.routeMismatch {
                return ["mismatch": true]
            } catch let error as PhoneLinkError {
                throw error
            } catch {
                // Native transport diagnostics must not include invitation data.
                throw PhoneLinkError.disconnected
            }
        }

        AsyncFunction("forget") { (id: String) async throws in
            try await link.forget(id)
        }

        AsyncFunction("listThreads") { (hostID: String) async throws -> sending [[String: Any]] in
            try await link.threads(hostID: hostID).map(threadInfo)
        }

        AsyncFunction("library") { (hostID: String) async throws -> sending [String: Any] in
            let result = try await link.library(hostID: hostID)
            return ["threads": result.threads.map(threadInfo),
                    "projects": result.projects.map { ["id": $0.id, "name": $0.name] }]
        }
        AsyncFunction("providers") { (hostID: String) async throws -> String in
            try await link.providers(hostID: hostID).jsonString()
        }
        AsyncFunction("usage") { (hostID: String, instance: String) async throws -> String in
            try await link.usage(hostID: hostID, instance: instance).jsonString()
        }
        AsyncFunction("createThread") {
            (hostID: String, projectID: String, title: String, instance: String, model: String, key: String) async throws -> String in
            try await link.createThread(hostID: hostID, projectID: projectID, title: title, instance: instance,
                                        model: model, requestID: key)
        }
        AsyncFunction("sendWithModel") {
            (hostID: String, threadID: String, text: String, key: String, instance: String, model: String) async throws in
            try await link.send(hostID: hostID, threadID: threadID, text: text, requestID: key,
                                route: .with { $0.instanceID = instance; $0.model = model })
        }

        AsyncFunction("conversation") { (hostID: String, threadID: String, before: String?) async throws -> sending [String: Any] in
            let page = try await link.conversation(hostID: hostID, threadID: threadID, before: before)
            var result: [String: Any] = [
                "messages": page.messages.map { ["id": $0.id, "role": $0.role, "text": $0.text] },
            ]
            if let cursor = page.olderCursor { result["olderCursor"] = cursor }
            return result
        }

        // ProtoJSON is only the local Swift-to-JS representation. The wire
        // remains the desktop binary VP protocol, including 64-bit ordinals.
        AsyncFunction("threadPage") { (hostID: String, threadID: String, before: String?) async throws -> String in
            try await link.conversation(hostID: hostID, threadID: threadID, before: before).response.jsonString()
        }
        AsyncFunction("subscribeAccess") { (hostID: String) async throws -> String in
            try await link.subscribe(hostID: hostID)
        }
        AsyncFunction("waitForAccessChange") { (id: String) async in
            // Access-only connections receive pongs until invalidated by the Mac.
            _ = try? await link.nextUpdate(id)
        }
        AsyncFunction("subscribeThread") { (hostID: String, threadID: String) async throws -> String in
            try await link.subscribe(hostID: hostID, threadID: threadID)
        }
        AsyncFunction("nextThreadUpdate") { (id: String) async throws -> String in
            try await link.nextUpdate(id).jsonString()
        }
        AsyncFunction("endThread") { (id: String) async in await link.endThread(id) }
        OnDestroy { Task { await link.endAllThreads() } }

        AsyncFunction("send") { (hostID: String, threadID: String, text: String, requestID: String) async throws in
            try await link.send(hostID: hostID, threadID: threadID, text: text, requestID: requestID)
        }
    }
}
