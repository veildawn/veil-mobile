import ExpoModulesCore
import UIKit
import SwiftProtobuf

private func hostInfo(_ host: PhoneHost) -> [String: Any] {
    ["id": host.id, "name": host.name, "canSend": host.grant.canSend,
     "singleThread": !host.grant.coversAllThreads, "model": host.model ?? "",
     "mode": host.relay == nil ? "direct" : host.addresses.isEmpty ? "relay" : "automatic",
     "address": host.relay?.url ?? host.addresses.first ?? ""]
}

private func threadState(_ row: VPThreadSummary) -> [String: Any] {
    let status: String = switch row.status {
    case .idle: "idle"
    case .queued: "queued"
    case .preparing: "preparing"
    case .starting: "starting"
    case .running: "running"
    case .waitingApproval: "waitingApproval"
    case .waitingAnswer: "waitingAnswer"
    case .waitingGate: "waitingGate"
    case .failed: "failed"
    case .limited: "limited"
    case .cannotRun: "cannotRun"
    case .interrupted: "interrupted"
    case .waitingHandback: "handback"
    case .unspecified, .UNRECOGNIZED: "unknownStatus"
    }
    let lifecycle: String = switch row.lifecycle {
    case .done: "done"
    case .later: "later"
    case .archived: "archived"
    default: "active"
    }
    return ["id": row.id, "title": row.title, "pinned": row.pinned,
            "status": status, "lifecycle": lifecycle, "pending": Int(row.pendingRequests)]
}

private func threadInfo(_ thread: PhoneThread) -> [String: Any] {
    let row = thread.summary
    var info = threadState(row)
    info["projectId"] = row.projectID
    info["projectName"] = thread.projectName
    info["updatedAtMs"] = row.updatedAtMs
    info["driver"] = row.driver
    info["needsYou"] = row.group == .needsYou
    info["task"] = !row.taskID.isEmpty
    info["delegated"] = !row.roleID.isEmpty && !row.parentThreadID.isEmpty && row.pipelineTemplate.isEmpty
    return info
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
            (hostID: String, projectID: String, title: String, instance: String, model: String, key: String, effort: String?) async throws -> String in
            try await link.createThread(hostID: hostID, projectID: projectID, title: title, instance: instance,
                                        model: model, requestID: key, effort: effort ?? "")
        }
        AsyncFunction("setThreadModel") {
            (hostID: String, threadID: String, instance: String, model: String, key: String, effort: String?) async throws in
            try await link.setThreadModel(hostID: hostID, threadID: threadID, instance: instance, model: model, requestID: key, effort: effort ?? "")
        }
        AsyncFunction("respondToRequest") {
            (hostID: String, threadID: String, requestID: String, decision: String, key: String) async throws in
            try await link.respond(hostID: hostID, threadID: threadID, requestID: requestID, decision: decision, key: key)
        }
        AsyncFunction("manageThread") {
            (hostID: String, threadID: String, action: String, value: String, key: String) async throws in
            try await link.manageThread(hostID: hostID, threadID: threadID, action: action, value: value, requestID: key)
        }
        AsyncFunction("sendTurn") {
            (hostID: String, threadID: String, text: String, key: String, selection: [String: String],
             files: [[String: String]]) async throws in
            guard files.count <= 10 else { throw PhoneLinkError.invalid }
            var remaining = 6 * 1024 * 1024
            let uploads = try files.map { file -> VPBlobPutRequest in
                guard let name = file["name"], let encoded = file["base64"], encoded.count <= 8_388_608,
                      let bytes = Data(base64Encoded: encoded), !bytes.isEmpty, bytes.count <= remaining
                else { throw PhoneLinkError.invalid }
                remaining -= bytes.count
                return .with {
                    $0.fileName = name
                    $0.mediaType = file["type"] ?? "application/octet-stream"
                    $0.data = bytes
                }
            }
            let route: VPModelSelection? = selection["instanceId"].map { instance in
                .with {
                    $0.instanceID = instance
                    $0.model = selection["model"] ?? ""
                    $0.options["effort"] = selection["effort"]
                }
            }
            try await link.send(hostID: hostID, threadID: threadID, text: text, requestID: key, route: route, uploads: uploads)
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
        AsyncFunction("mediaPreview") { (host: String, thread: String, item: String, path: String) async throws -> String in
            try await link.mediaPreview(hostID: host, threadID: thread, itemID: item, path: path).jsonString()
        }
        AsyncFunction("messageMedia") { (host: String, thread: String, item: String, path: String, id: String) async throws -> String in
            try await link.messageMedia(hostID: host, threadID: thread, itemID: item, path: path, id: id)
        }
        AsyncFunction("releaseMedia") { (id: String) async in
            await link.releaseMedia(id)
        }
        AsyncFunction("activityDetail") { (hostID: String, threadID: String, itemID: String) async throws -> String in
            try await link.activityDetail(hostID: hostID, threadID: threadID, itemID: itemID).jsonString()
        }
        AsyncFunction("threadPage") { (hostID: String, threadID: String, before: String?) async throws -> String in
            try await link.conversation(hostID: hostID, threadID: threadID, before: before).response.jsonString()
        }
        AsyncFunction("startRelayPresence") { (ids: [String]) async throws -> String in
            try await link.startRelayPresence(ids)
        }
        AsyncFunction("nextRelayPresence") { (id: String) async -> [String: String] in
            await link.nextRelayPresence(id)
        }
        AsyncFunction("startHostStatus") { (hostID: String) async -> String in
            await link.startHostStatus(hostID: hostID)
        }
        AsyncFunction("nextHostStatus") { (id: String) async -> String in
            await link.nextHostStatus(id)
        }
        AsyncFunction("subscribeAccess") { (hostID: String) async throws -> String in
            try await link.subscribe(hostID: hostID)
        }
        AsyncFunction("waitForAccessChange") { (id: String) async in
            // Access-only connections receive pongs until invalidated by the Mac.
            _ = try? await link.nextUpdate(id)
        }
        AsyncFunction("subscribeThreadStatuses") { (hostID: String, threadIDs: [String]) async throws -> String in
            try await link.subscribe(hostID: hostID, window: 1, statusIDs: threadIDs)
        }
        AsyncFunction("nextThreadStatus") { (id: String) async throws -> sending [String: Any] in
            threadState(try await link.nextThreadStatus(id))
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
