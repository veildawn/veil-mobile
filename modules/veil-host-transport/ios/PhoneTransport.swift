import CryptoKit
import Darwin
import Foundation
import Security
import SwiftProtobuf
import VeilIrohBinding
#if canImport(VeilProtocol)
import VeilProtocol
#endif

enum PhoneLinkError: LocalizedError {
    case routeMismatch, unavailable, invalid, denied, expired, incompatible, disconnected, storage

    var errorDescription: String? {
        switch self {
        case .routeMismatch: "The connection settings do not match the pairing invitation."
        case .unavailable: "Veil host connection is unavailable."
        case .invalid: "The pairing code or request is invalid."
        case .denied: "The Mac denied this device or action."
        case .expired: "The pairing invitation expired."
        case .incompatible: "This phone build and Mac host use different Veil protocols."
        case .disconnected: "Veil could not complete the connection to the Mac."
        case .storage: "Veil could not access its device-only Keychain data."
        }
    }
}

struct PhoneHost: Codable, Sendable {
    let id: String
    let name: String
    let addresses: [String]
    var grant: MobilePairingWire.Grant
    var relay: MobilePairingWire.Relay? = nil
    var model: String?
    var lastPath: String?
}

enum PhoneRoute: Sendable {
    case automatic
    case direct(String)
    case relay(String)

    static func parse(mode: String, address: String) throws -> Self {
        let value = address.trimmingCharacters(in: .whitespacesAndNewlines)
        switch mode {
        case "automatic" where value.isEmpty: return .automatic
        case "direct":
            guard value.isEmpty || validSocket(value) else { throw PhoneLinkError.invalid }
            return .direct(value)
        case "relay":
            return .relay(try MobileRelayConfiguration(address: value, code: "").origin)
        default: throw PhoneLinkError.invalid
        }
    }

    static func validSocket(_ address: String) -> Bool {
        guard address.utf8.count <= 70, !address.utf8.contains(0),
              let colon = address.lastIndex(of: ":") else { return false }
        let suffix = address[address.index(after: colon)...]
        guard suffix.utf8.allSatisfy({ (48...57).contains($0) }),
              let port = UInt16(suffix), port > 0 else { return false }
        let host = String(address[..<colon])
        if host.first == "[", host.last == "]" {
            var ip = in6_addr()
            return inet_pton(AF_INET6, String(host.dropFirst().dropLast()), &ip) == 1
        }
        var ip = in_addr()
        return inet_pton(AF_INET, host, &ip) == 1
    }

    // A typed address may change the direct socket, never the peer identity
    // or the origin receiving the single-use relay ticket.
    func addresses(for invite: MobilePairingWire.Invite) throws -> [String] {
        switch self {
        case .automatic:
            return invite.addresses
        case .direct(let socket):
            guard !socket.isEmpty || !invite.addresses.isEmpty else { throw PhoneLinkError.routeMismatch }
            return socket.isEmpty ? invite.addresses : [socket]
        case .relay(let origin):
            guard let relay = invite.relay,
                  try MobileRelayConfiguration(address: relay.url, code: "").origin == origin
            else { throw PhoneLinkError.routeMismatch }
            return invite.addresses
        }
    }
}

struct PhoneThread: Sendable {
    let summary: VPThreadSummary
    var projectName: String = ""
    var id: String { summary.id }
    var title: String { summary.title }
    var projectID: String { summary.projectID }
    var updatedAtMs: Int64 { summary.updatedAtMs }
}

struct PhoneMessage: Sendable {
    let id: String
    let role: String
    let text: String
}

struct PhonePage: Sendable {
    let response: VPThreadPageResponse
    let messages: [PhoneMessage]
    let olderCursor: String?
}

protocol PhoneVault: Sendable {
    func read(_ account: String) throws -> Data?
    func write(_ account: String, data: Data) throws
}

struct PhoneKeychain: PhoneVault {
    private let service: String

    init(service: String = "com.veildawn.veil.mobile.pairing") { self.service = service }

    private func query(_ account: String) -> [String: Any] {
        [
            kSecClass as String: kSecClassGenericPassword,
            kSecAttrService as String: service,
            kSecAttrAccount as String: account,
        ]
    }

    func read(_ account: String) throws -> Data? {
        var lookup = query(account)
        lookup[kSecReturnData as String] = true
        lookup[kSecMatchLimit as String] = kSecMatchLimitOne
        var result: CFTypeRef?
        let status = SecItemCopyMatching(lookup as CFDictionary, &result)
        if status == errSecItemNotFound { return nil }
        guard status == errSecSuccess, let data = result as? Data else { throw PhoneLinkError.storage }
        return data
    }

    func write(_ account: String, data: Data) throws {
        let lookup = query(account)
        let update = [kSecValueData as String: data]
        let status = SecItemUpdate(lookup as CFDictionary, update as CFDictionary)
        if status == errSecItemNotFound {
            var new = lookup
            new[kSecValueData as String] = data
            new[kSecAttrAccessible as String] = kSecAttrAccessibleAfterFirstUnlockThisDeviceOnly
            guard SecItemAdd(new as CFDictionary, nil) == errSecSuccess else { throw PhoneLinkError.storage }
        } else if status != errSecSuccess {
            throw PhoneLinkError.storage
        }
    }
}

/// The Expo runtime never receives raw identities or the Keychain records.
/// Relay registration tickets are used only while pairing, never saved or copied to JS.
actor PhoneTransport {
    private let vault: any PhoneVault
    private var endpoint: Endpoint?
    private var starting: Task<Endpoint, any Error>?
    private var activeRelay: MobilePairingWire.Relay?
    private var pairInProgress = false

    init(vault: any PhoneVault = PhoneKeychain()) { self.vault = vault }

    private var lastPaths: [String: String] = [:]

    private static func selectedPath(_ connection: Connection) -> String? {
        guard let path = connection.paths().first(where: { $0.isSelected }) else { return nil }
        return path.isRelay ? "relay" : path.isIp ? "direct" : nil
    }

    func listHosts() throws -> [PhoneHost] {
        try storedHosts().map { host in
            var result = host
            result.lastPath = lastPaths[host.id]
            return result
        }
    }

    func fingerprint() throws -> String {
        let raw = try identity()
        let key = try Curve25519.Signing.PrivateKey(rawRepresentation: raw)
        return Self.hex(key.publicKey.rawRepresentation.prefix(5))
    }

    func forget(_ host: String) throws {
        for (id, watch) in watches where watch.hostID == host { endThread(id) }
        lastPaths[host] = nil
        let remaining = try storedHosts().filter { $0.id != host }
        try vault.write("hosts", data: JSONEncoder().encode(remaining))
        discardEndpoint()
    }

    func pair(_ text: String, deviceName: String, route: PhoneRoute = .automatic, expectedID: String? = nil) async throws -> PhoneHost {
        guard !pairInProgress else { throw PhoneLinkError.unavailable }
        pairInProgress = true
        defer { pairInProgress = false }
        let invite: MobilePairingWire.Invite
        do { invite = try MobilePairingWire.decodeInvite(text) }
        catch MobilePairingWire.Failure.unsupportedVersion { throw PhoneLinkError.incompatible }
        catch { throw PhoneLinkError.invalid }
        guard expectedID == nil || expectedID == invite.hostID else { throw PhoneLinkError.routeMismatch }
        let addresses = try route.addresses(for: invite)
        let selectedRelay: MobilePairingWire.Relay?
        switch route {
        case .direct: selectedRelay = nil
        case .automatic, .relay: selectedRelay = invite.relay
        }
        if let relay = selectedRelay {
            guard relay.credential == .ticket, relay.token != nil else { throw PhoneLinkError.unavailable }
        }
        defer {
            // Drop the transient authenticated connection, even on denial or expiry.
            if selectedRelay != nil { discardEndpoint() }
        }
        let connection = try await connected(id: invite.hostID, addresses: addresses, relay: selectedRelay,
                                             alpn: MobilePairingWire.pairingALPN)
        defer { Self.close(connection) }
        let request = MobilePairingWire.Request(inviteSecret: invite.secret,
                                                deviceName: MobilePairingWire.label(deviceName) ? deviceName : "Veil Phone",
                                                directOnly: selectedRelay == nil)
        let reply = try await Self.withConnection(connection, timeout: .seconds(305)) {
            let stream = try await connection.openBi()
            // Keep both directions open until the complete framed reply is
            // read. A transport-level FIN is not a request delimiter.
            try await stream.send().writeAll(buf: MobilePairingWire.encodeFrame(request))
            let source = stream.recv()
            let header = try await source.readExact(size: 4)
            let length = try MobilePairingWire.payloadLength(header)
            let payload = try await source.readExact(size: UInt32(length))
            return try MobilePairingWire.decodePayload(MobilePairingWire.Reply.self, from: payload)
        }
        guard reply.version == MobilePairingWire.version else { throw PhoneLinkError.incompatible }
        switch reply.result {
        case .approved:
            guard let grant = reply.grant, grant.isValid else {
                throw PhoneLinkError.invalid
            }
            let route = try selectedRelay.map { try MobilePairingWire.Relay(url: $0.url, discoveryPort: $0.discoveryPort) }
            var host = PhoneHost(id: invite.hostID, name: invite.hostName, addresses: addresses, grant: grant,
                                 relay: route, model: invite.hostModel)
            var hosts = try storedHosts().filter { $0.id != host.id }
            hosts.insert(host, at: 0)
            try vault.write("hosts", data: JSONEncoder().encode(hosts))
            host.lastPath = Self.selectedPath(connection)
            lastPaths[host.id] = host.lastPath
            return host
        case .denied: throw PhoneLinkError.denied
        case .expired: throw PhoneLinkError.expired
        case .unsupportedVersion: throw PhoneLinkError.incompatible
        case .invalid: throw PhoneLinkError.invalid
        case .unavailable: throw PhoneLinkError.unavailable
        }
    }

    func threads(hostID: String) async throws -> [PhoneThread] {
        try await library(hostID: hostID).threads
    }

    func library(hostID: String) async throws -> (threads: [PhoneThread], projects: [VPProject]) {
        let host = try storedHost(hostID)
        var threads: [PhoneThread] = []
        var seen = Set<String>()
        var cursors = Set<String>()
        var cursor = ""
        repeat {
            try Task.checkCancellation()
            guard cursors.insert(cursor).inserted else { throw PhoneLinkError.invalid }
            let request = VPThreadListRequest.with {
                $0.limit = 200
                $0.pageToken = cursor
            }
            let reply: VPThreadListResponse = try await call(host, "thread.list", request: request)
            for row in reply.threads where host.grant.permits(row.id) && seen.insert(row.id).inserted {
                guard row.chatKind == .unspecified else { continue }
                threads.append(PhoneThread(summary: row))
            }
            cursor = reply.nextPageToken
        } while !cursor.isEmpty
        var projects: [VPProject] = []
        let current = try storedHost(hostID)
        if current.grant.canCreate || (current.grant.coversAllThreads && threads.contains(where: { !$0.projectID.isEmpty })) {
            let reply: VPProjectListResponse = try await call(host, "project.list", request: VPEmpty())
            projects = reply.projects
            let names = Dictionary(reply.projects.map { ($0.id, $0.name) }, uniquingKeysWith: { first, _ in first })
            for index in threads.indices {
                threads[index].projectName = names[threads[index].projectID] ?? ""
            }
        }
        return (threads, projects)
    }

    func conversation(hostID: String, threadID: String, before: String? = nil) async throws -> PhonePage {
        let host = try storedHost(hostID)
        guard host.grant.permits(threadID) else { throw PhoneLinkError.denied }
        let ordinal: UInt64
        if let before {
            guard let number = UInt64(before), number > 0 else { throw PhoneLinkError.invalid }
            ordinal = number
        } else { ordinal = 0 }
        let reply: VPThreadPageResponse = try await call(host, VPOperation.threadPage.rawValue, request: VPThreadPageRequest.with {
            $0.threadID = threadID
            $0.beforeOrdinal = ordinal
            $0.limit = 60
        })
        let messages = reply.items.compactMap { item -> PhoneMessage? in
            guard item.threadID == threadID, !item.id.isEmpty else { return nil }
            switch item.kind {
            case .userMessage: return .init(id: item.id, role: "user", text: item.text)
            case .assistantMessage: return .init(id: item.id, role: "assistant", text: item.text)
            default: return nil
            }
        }
        let cursor = reply.hasMoreBefore_p ? reply.items.map(\.ordinal).filter { $0 > 0 }.min() : nil
        return PhonePage(response: reply, messages: messages, olderCursor: cursor.map(String.init))
    }

    func activityDetail(hostID: String, threadID: String, itemID: String) async throws -> VPItemBodyResponse {
        let host = try storedHost(hostID)
        guard host.grant.permits(threadID), host.grant.canViewDetails, !itemID.isEmpty else { throw PhoneLinkError.denied }
        let result: VPItemBodyResponse = try await call(host, VPOperation.itemBody.rawValue, request: VPItemBodyRequest.with {
            $0.itemID = itemID
            $0.mobileThreadID = threadID
        })
        guard try storedHost(hostID).grant == host.grant else { throw PhoneLinkError.denied }
        return result
    }

    func providers(hostID: String) async throws -> VPProviderListResponse {
        try await call(storedHost(hostID), VPOperation.providerList.rawValue, request: VPEmpty())
    }

    func usage(hostID: String, instance: String) async throws -> VPProviderUsageResponse {
        try await call(storedHost(hostID), VPOperation.providerUsage.rawValue,
                       request: VPProviderUsageRequest.with { $0.instanceID = instance })
    }

    private func commandID(_ hostID: String, _ threadID: String, _ requestID: String) -> String {
        let digest = Array(SHA256.hash(data: Data("veil-mobile-queue:\(hostID):\(threadID):\(requestID)".utf8)))
        let time = digest.prefix(6).reduce(UInt64(0)) { ($0 << 8) | UInt64($1) }
        return TypeID.make("cmd", millis: time, counter: UInt16(digest[6]) << 4 | UInt16(digest[7] & 15),
                              entropy: digest.dropFirst(8))
    }

    func createThread(hostID: String, projectID: String, title: String, instance: String,
                      model: String, requestID: String, effort: String = "") async throws -> String {
        let host = try storedHost(hostID)
        guard host.grant.canCreate, !projectID.isEmpty, !instance.isEmpty,
              title.utf8.count <= 256, (1...128).contains(requestID.utf8.count) else { throw PhoneLinkError.denied }
        let response: VPThreadCreateResponse = try await call(host, VPOperation.threadCreate.rawValue, request: VPThreadCreateRequest.with {
            $0.projectID = projectID
            $0.title = title
            $0.workspaceMode = .main
            $0.workMode = .direct
            $0.runtimeMode = .supervised
            $0.selection = .with {
                $0.instanceID = instance
                $0.model = model
                if !effort.isEmpty { $0.options["effort"] = effort }
            }
        }, command: commandID(hostID, projectID, requestID))
        guard host.grant.permits(response.threadID) else { throw PhoneLinkError.invalid }
        return response.threadID
    }

    func setThreadModel(hostID: String, threadID: String, instance: String, model: String, requestID: String, effort: String = "") async throws {
        let host = try storedHost(hostID)
        guard host.grant.permits(threadID), host.grant.canSend, !instance.isEmpty,
              (1...128).contains(requestID.utf8.count) else { throw PhoneLinkError.denied }
        let _: VPEmpty = try await call(host, VPOperation.threadSetSelection.rawValue, request: VPThreadSetSelectionRequest.with {
            $0.threadID = threadID
            $0.selection = .with {
                $0.instanceID = instance
                $0.model = model
                if !effort.isEmpty { $0.options["effort"] = effort }
            }
        }, command: commandID(hostID, threadID, requestID))
    }

    func manageThread(hostID: String, threadID: String, action: String, value: String, requestID: String) async throws {
        let host = try storedHost(hostID)
        guard host.grant.canManage, host.grant.permits(threadID),
              (1...128).contains(requestID.utf8.count) else { throw PhoneLinkError.denied }
        let key = commandID(hostID, threadID, requestID)
        switch action {
        case "rename":
            guard (1...256).contains(value.utf8.count) else { throw PhoneLinkError.invalid }
            let _: VPEmpty = try await call(host, VPOperation.threadRename.rawValue, request: VPThreadRenameRequest.with {
                $0.threadID = threadID
                $0.title = value
            }, command: key, manage: true)
        case "pin", "archive":
            guard value == "true" || value == "false" else { throw PhoneLinkError.invalid }
            let _: VPEmpty = try await call(host, VPOperation.threadSetLifecycle.rawValue, request: VPThreadSetLifecycleRequest.with {
                $0.threadID = threadID
                if action == "pin" { $0.pinned = value == "true" }
                else { $0.lifecycle = value == "true" ? .archived : .active }
            }, command: key, manage: true)
        case "mode":
            let mode: VPRuntimeMode
            switch value {
            case "RUNTIME_MODE_SUPERVISED": mode = .supervised
            case "RUNTIME_MODE_AUTO_ACCEPT_EDITS": mode = .autoAcceptEdits
            case "RUNTIME_MODE_AUTO": mode = .auto
            case "RUNTIME_MODE_FULL_ACCESS": mode = .fullAccess
            default: throw PhoneLinkError.invalid
            }
            let _: VPEmpty = try await call(host, VPOperation.threadSetSelection.rawValue, request: VPThreadSetSelectionRequest.with {
                $0.threadID = threadID
                $0.runtimeMode = mode
            }, command: key, manage: true)
        default: throw PhoneLinkError.invalid
        }
    }

    func send(hostID: String, threadID: String, text: String, requestID: String, route: VPModelSelection? = nil,
              uploads: [VPBlobPutRequest] = []) async throws {
        let host = try storedHost(hostID)
        guard host.grant.permits(threadID), host.grant.canSend else { throw PhoneLinkError.denied }
        guard !text.isEmpty || !uploads.isEmpty, text.utf8.count <= 16_384, (1...128).contains(requestID.utf8.count),
              uploads.isEmpty || host.grant.canManage, uploads.count <= 10,
              uploads.reduce(0, { $0 + $1.data.count }) <= 6 * 1024 * 1024 else {
            throw PhoneLinkError.invalid
        }
        let cmd = commandID(hostID, threadID, requestID)
        let _: VPTurnSendResponse = try await call(host, VPOperation.turnSend.rawValue, request: VPTurnSendRequest.with {
            $0.threadID = threadID
            if let route { $0.route = route }
            $0.delivery = .queue
            $0.message = .with { $0.text = text; $0.clientMessageID = requestID }
            $0.mobileUploads = uploads
        }, command: cmd, manage: !uploads.isEmpty)
    }

    // Only accept the authenticated Mac's own grant. Never replace the paired
    // scope, identity or route, or resurrect a host forgotten during the handshake.
    private func hello(_ sender: SendStream, _ receiver: RecvStream, host: PhoneHost) async throws -> MobilePairingWire.Grant {
        try await Self.writeFrame(.with { $0.hello = .with {
            $0.version = VPProtocol.current
            $0.schemaFingerprint = VPProtocol.schemaFingerprint
        } }, to: sender)
        let first = try await Self.readFrame(from: receiver)
        guard case let .hello(hello) = first.kind, !hello.hasError,
              hello.kind == .host, hello.schemaFingerprint == VPProtocol.schemaFingerprint else { throw PhoneLinkError.incompatible }
        let grant = try host.grant.changingAccess(to: hello.mobileAccess).allowingDetails(hello.mobileViewDetails)
        var hosts = try storedHosts()
        guard let i = hosts.firstIndex(where: { $0.id == host.id }),
              hosts[i].grant == host.grant || hosts[i].grant == grant else { throw PhoneLinkError.disconnected }
        if hosts[i].grant != grant {
            hosts[i].grant = grant
            try vault.write("hosts", data: JSONEncoder().encode(hosts))
        }
        return grant
    }

    private struct Watch {
        let hostID: String
        let threadID: String?
        let connection: Connection
        let sender: SendStream
        let receiver: RecvStream
        var cursor: UInt64?
        var reading = false
    }
    private var watches: [String: Watch] = [:]

    // While browsing projects there is no thread stream. Keep just a VP
    // handshake open so the Mac can invalidate access without polling.
    func subscribe(hostID: String, threadID: String? = nil) async throws -> String {
        let host = try storedHost(hostID)
        guard !pairInProgress, threadID.map(host.grant.permits) ?? true else { throw PhoneLinkError.denied }
        let connection = try await connected(id: host.id, addresses: host.addresses, relay: host.relay,
                                             alpn: MobilePairingWire.messagingALPN)
        do {
            let watch = try await Self.withConnection(connection, timeout: .seconds(16)) {
                let stream = try await connection.openBi()
                let sender = stream.send(), receiver = stream.recv()
                _ = try await self.hello(sender, receiver, host: host)
                let watch = Watch(hostID: hostID, threadID: threadID, connection: connection, sender: sender, receiver: receiver)
                guard let threadID else { return watch }
                let payload = try VPThreadSubscribeRequest.with {
                    $0.threadID = threadID
                    $0.window = 60
                }.serializedData()
                // Each new connection starts with an authoritative snapshot. A
                // cursor alone cannot reconstruct append targets after disconnect.
                try await Self.writeFrame(.with { $0.streamOpen = .with {
                    $0.sid = 1
                    $0.op = VPOperation.threadSubscribe.rawValue
                    $0.payload = payload
                } }, to: sender)
                return watch
            }
            let id = UUID().uuidString
            guard try storedHost(hostID).grant.threadID == host.grant.threadID else { throw PhoneLinkError.denied }
            watches[id] = watch
            return id
        } catch {
            Self.close(connection)
            throw error
        }
    }

    // One pending read per subscriber provides backpressure across the Expo
    // bridge. It waits on the existing VP stream, without requesting a new page.
    func nextUpdate(_ id: String) async throws -> VPThreadUpdate {
        guard let watch = watches[id], !watch.reading else { throw PhoneLinkError.disconnected }
        watches[id]?.reading = true
        defer { watches[id]?.reading = false }
        let heartbeat = Task {
            do {
                while !Task.isCancelled {
                    try await Task.sleep(for: .seconds(15))
                    try await Self.writeFrame(.with { $0.ping = .with { $0.nonce = 1 } }, to: watch.sender)
                }
            } catch {
                if !Task.isCancelled { Self.close(watch.connection) }
            }
        }
        defer { heartbeat.cancel() }
        do {
            while true {
                let initial = watch.threadID != nil && watch.cursor == nil
                let frame = try await Self.withConnection(watch.connection, timeout: .seconds(initial ? 12 : 45)) {
                    try await Self.readFrame(from: watch.receiver)
                }
                guard watches[id] != nil else { throw PhoneLinkError.disconnected }
                if case .pong = frame.kind { continue }
                guard watch.threadID != nil else { throw PhoneLinkError.disconnected }
                if case let .streamEnd(end) = frame.kind, end.error.code == VPErrorCode.notAuthorized { throw PhoneLinkError.denied }
                guard case let .streamItem(event) = frame.kind, event.sid == 1 else { throw PhoneLinkError.disconnected }
                if let cursor = watch.cursor, event.seq <= cursor { continue }
                let update = try VPThreadUpdate(serializedBytes: event.payload)
                switch update.kind {
                case let .snapshot(snapshot) where snapshot.thread.id == watch.threadID: break
                case let .delta(delta) where watch.cursor != nil && (!delta.hasThread || delta.thread.id == watch.threadID): break
                default: throw PhoneLinkError.invalid
                }
                watches[id]?.cursor = event.seq
                if let path = Self.selectedPath(watch.connection) { lastPaths[watch.hostID] = path }
                return update
            }
        } catch {
            endThread(id)
            throw error
        }
    }

    func endThread(_ id: String) {
        if let watch = watches.removeValue(forKey: id) { Self.close(watch.connection) }
    }

    func endAllThreads() {
        for id in watches.keys { endThread(id) }
    }

    private func call<Request: Message, Response: Message>(
        _ host: PhoneHost, _ operation: String, request: Request, command: String = "", manage: Bool = false
    ) async throws -> Response {
        guard !pairInProgress else { throw PhoneLinkError.unavailable }
        let connection = try await connected(id: host.id, addresses: host.addresses, relay: host.relay, alpn: MobilePairingWire.messagingALPN)
        defer { Self.close(connection) }
        let payload = try request.serializedData()
        let result: Response = try await Self.withConnection(connection, timeout: .seconds(payload.count > 65_536 ? 90 : 16)) {
            let stream = try await connection.openBi()
            let sender = stream.send()
            let receiver = stream.recv()
            let grant = try await self.hello(sender, receiver, host: host)
            if operation == VPOperation.itemBody.rawValue && !grant.canViewDetails { throw PhoneLinkError.denied }
            if manage && !grant.canManage { throw PhoneLinkError.denied }
            if !grant.canSend && (operation == VPOperation.turnSend.rawValue || operation == VPOperation.threadSetSelection.rawValue) {
                throw PhoneLinkError.denied
            }
            if operation == VPOperation.threadCreate.rawValue && !grant.canCreate { throw PhoneLinkError.denied }
            try await Self.writeFrame(.with { $0.request = .with {
                $0.id = 1
                $0.op = operation
                $0.commandID = command
                $0.payload = payload
            } }, to: sender)
            let answer = try await Self.readFrame(from: receiver)
            guard case let .response(response) = answer.kind, response.id == 1 else { throw PhoneLinkError.disconnected }
            switch response.result {
            case .ok(let bytes): return try Response(serializedBytes: bytes)
            case .error(let failure) where failure.code == VPErrorCode.notAuthorized: throw PhoneLinkError.denied
            default: throw PhoneLinkError.disconnected
            }
        }
        if let path = Self.selectedPath(connection) { lastPaths[host.id] = path }
        return result
    }

    private static func url(_ relay: MobilePairingWire.Relay) throws -> String {
        let verified = try MobilePairingWire.Relay(url: relay.url, discoveryPort: relay.discoveryPort,
                                                  credential: relay.credential, token: relay.token)
        return verified.url
    }

    private func connected(id: String, addresses: [String], relay: MobilePairingWire.Relay?, alpn: String) async throws -> Connection {
        let endpoint = try await start(relay: relay)
        let route = try Self.address(id: id, addresses: addresses, relayURL: relay.map { try Self.url($0) })
        let connection: Connection
        do {
            connection = try await Self.withTimeout(.seconds(12)) {
                // Cancelling a Swift task alone does not interrupt a pending UniFFI
                // connect. Close only its endpoint so a stale grant cannot keep retrying.
                try await withTaskCancellationHandler {
                    try await endpoint.connect(addr: route, alpn: Data(alpn.utf8))
                } onCancel: {
                    Task { try? await endpoint.close() }
                }
            }
        } catch {
            if self.endpoint === endpoint { discardEndpoint() }
            throw error
        }
        guard connection.remoteId().description == id else {
            Self.close(connection)
            throw PhoneLinkError.denied
        }
        return connection
    }

    private func discardEndpoint() {
        let old = endpoint
        endpoint = nil
        activeRelay = nil
        if let old { Task { try? await old.close() } }
    }

    private func start(relay: MobilePairingWire.Relay?) async throws -> Endpoint {
        if let starting {
            guard activeRelay == relay else { throw PhoneLinkError.unavailable }
            return try await starting.value
        }
        if let endpoint, activeRelay == relay { return endpoint }
        let key = try identity()
        let mode: RelayMode
        if let relay {
            let map = RelayMap.empty()
            try map.insert(config: RelayConfig(url: Self.url(relay), quicPort: relay.discoveryPort, authToken: relay.token))
            mode = RelayMode.custom(map: map)
        } else {
            mode = RelayMode.disabled()
        }
        discardEndpoint()
        activeRelay = relay
        let task = Task { try await Endpoint.bind(options: EndpointOptions(
            preset: presetMinimal(), secretKey: key, relayMode: mode
        )) }
        starting = task
        defer { starting = nil }
        let result = try await task.value
        endpoint = result
        return result
    }

    private func identity() throws -> Data {
        if let raw = try vault.read("device-key") {
            guard raw.count == MobilePairingWire.secretLength else { throw PhoneLinkError.storage }
            return raw
        }
        let raw = Curve25519.Signing.PrivateKey().rawRepresentation
        try vault.write("device-key", data: raw)
        return raw
    }

    private func storedHosts() throws -> [PhoneHost] {
        guard let raw = try vault.read("hosts") else { return [] }
        let hosts = try JSONDecoder().decode([PhoneHost].self, from: raw)
        guard hosts.allSatisfy({ MobilePairingWire.endpointID($0.id) && $0.relay?.credential == nil && $0.relay?.token == nil }) else { throw PhoneLinkError.storage }
        return hosts
    }

    private func storedHost(_ id: String) throws -> PhoneHost {
        guard let item = try storedHosts().first(where: { $0.id == id }) else { throw PhoneLinkError.denied }
        return item
    }

    private static func writeFrame(_ frame: VPFrame, to output: SendStream) async throws {
        let body = try frame.serializedData()
        guard !body.isEmpty, body.count <= 8 * 1024 * 1024 else { throw PhoneLinkError.invalid }
        var length = UInt32(body.count).bigEndian
        let prefix = withUnsafeBytes(of: &length) { Data($0) }
        try await output.writeAll(buf: prefix + body)
    }

    private static func readFrame(from input: RecvStream) async throws -> VPFrame {
        let header = try await input.readExact(size: 4)
        let length = header.reduce(UInt32(0)) { ($0 << 8) | UInt32($1) }
        guard (1...8_388_608).contains(length) else { throw PhoneLinkError.invalid }
        return try VPFrame(serializedBytes: await input.readExact(size: length))
    }

    private static func close(_ connection: Connection) {
        try? connection.close(errorCode: 0, reason: Data())
    }

    private static func withConnection<T: Sendable>(_ connection: Connection, timeout: Duration,
                                                     operation: @escaping @Sendable () async throws -> T) async throws -> T {
        try await withTimeout(timeout) {
            try await withTaskCancellationHandler { try await operation() } onCancel: { close(connection) }
        }
    }

    private static func withTimeout<T: Sendable>(_ duration: Duration,
                                                 operation: @escaping @Sendable () async throws -> T) async throws -> T {
        try await withThrowingTaskGroup(of: T.self) { group in
            group.addTask { try await operation() }
            group.addTask { try await Task.sleep(for: duration); throw PhoneLinkError.disconnected }
            defer { group.cancelAll() }
            guard let result = try await group.next() else { throw PhoneLinkError.disconnected }
            return result
        }
    }

    static func address(id: String, addresses: [String], relayURL: String? = nil) throws -> EndpointAddr {
        guard MobilePairingWire.endpointID(id) else { throw PhoneLinkError.invalid }
        var bytes = Data()
        var index = id.startIndex
        while index < id.endIndex {
            let end = id.index(index, offsetBy: 2)
            guard let byte = UInt8(id[index..<end], radix: 16) else { throw PhoneLinkError.invalid }
            bytes.append(byte)
            index = end
        }
        let candidates = addresses.filter(PhoneRoute.validSocket)
        guard !candidates.isEmpty || relayURL != nil else { throw PhoneLinkError.invalid }
        let endpointID = try EndpointId.fromBytes(bytes: bytes)
        return EndpointAddr(id: endpointID, relayUrl: relayURL, addresses: candidates)
    }

    private static func hex(_ bytes: some Sequence<UInt8>) -> String {
        bytes.map { String(format: "%02x", $0) }.joined()
    }
}
