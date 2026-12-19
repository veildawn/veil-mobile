import CryptoKit
import Darwin
import Foundation
import Network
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

// Never forward a device signature or list of pairings to a redirected origin.
private final class NoPresenceRedirect: NSObject, URLSessionTaskDelegate {
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping @Sendable (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

/// The Expo runtime never receives raw identities or the Keychain records.
/// Relay registration tickets are used only while pairing, never saved or copied to JS.
actor PhoneTransport {
    // All calls and subscriptions from this launch share the same marker.
    // Pairing and grant checks still use the device's persistent identity.
    private static let launchID = UUID().uuidString
    private let vault: any PhoneVault
    // Macs using the same relay share the phone's identity on one endpoint.
    // Keep different relay configurations independent while browsing the list.
    private struct Binding {
        let task: Task<Endpoint, any Error>
        var users = 0
    }
    private var bindings: [String: Binding] = [:]
    private var idleBinding: String?
    private var pairInProgress = false

    init(vault: any PhoneVault = PhoneKeychain()) { self.vault = vault }

    private static func selectedPath(_ connection: Connection) -> String? {
        guard let path = connection.paths().first(where: { $0.isSelected }) else { return nil }
        return path.isRelay ? "relay" : path.isIp ? "direct" : nil
    }

    func listHosts() throws -> [PhoneHost] {
        try storedHosts()
    }

    func fingerprint() throws -> String {
        let raw = try identity()
        let key = try Curve25519.Signing.PrivateKey(rawRepresentation: raw)
        return Self.hex(key.publicKey.rawRepresentation.prefix(5))
    }

    func forget(_ host: String) throws {
        for (id, feed) in feeds where feed.hosts.contains(host) { endThread(id) }
        for (id, status) in statuses where status.hostID == host { endThread(id) }
        for (id, watch) in watches where watch.hostID == host { endThread(id) }
        discardIdleBinding()
        let remaining = try storedHosts().filter { $0.id != host }
        try saveHosts(remaining)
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
        let connection = try await connected(id: invite.hostID, addresses: addresses, relay: selectedRelay,
                                             alpn: MobilePairingWire.pairingALPN)
        defer { Self.close(connection); release(selectedRelay) }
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
            let host = PhoneHost(id: invite.hostID, name: invite.hostName, addresses: addresses, grant: grant,
                                 relay: route, model: invite.hostModel)
            var hosts = try storedHosts().filter { $0.id != host.id }
            hosts.insert(host, at: 0)
            try saveHosts(hosts)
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
        if current.grant.coversAllThreads && (current.grant.canSend || threads.contains(where: { !$0.projectID.isEmpty })) {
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

    // Keep media out of JS memory. A mounted preview owns a private temporary
    // file. Releasing it also cancels subsequent chunks of a pending download.
    private var mediaFiles: [String: URL] = [:]

    func releaseMedia(_ id: String) {
        if let url = mediaFiles.removeValue(forKey: id) { try? FileManager.default.removeItem(at: url) }
    }

    func mediaPreview(hostID: String, threadID: String, itemID: String, path: String) async throws -> VPItemBodyResponse {
        let host = try storedHost(hostID)
        guard host.grant.permits(threadID), !itemID.isEmpty, !path.isEmpty else { throw PhoneLinkError.denied }
        let request = VPItemBodyRequest.with {
            $0.mobileThreadID = threadID
            $0.itemID = itemID
            $0.mobileMediaDigest = Data(SHA256.hash(data: Data(path.utf8)))
            $0.mobileMediaPreview = true
        }
        let response: VPItemBodyResponse = try await call(host, VPOperation.itemBody.rawValue, request: request, media: true)
        // Older hosts can reply with a file chunk. Never pass it to JavaScript.
        guard try storedHost(hostID).grant == host.grant, response.mediaChunk.isEmpty,
              response.imageJpeg.count <= 2 << 20, response.mobileMediaDurationMs > 0 else { throw PhoneLinkError.denied }
        return .with {
            $0.imageJpeg = response.imageJpeg
            $0.mediaSize = response.mediaSize
            $0.mobileMediaDurationMs = response.mobileMediaDurationMs
        }
    }

    func messageMedia(hostID: String, threadID: String, itemID: String, path: String, id: String) async throws -> String {
        let host = try storedHost(hostID)
        let ext = path.isEmpty ? "img" : (path as NSString).pathExtension.lowercased()
        guard host.grant.permits(threadID), !itemID.isEmpty, !id.isEmpty,
              mediaFiles[id] == nil, (1...8).contains(ext.count), ext.allSatisfy({ $0.isASCII && ($0.isLetter || $0.isNumber) })
        else { throw PhoneLinkError.denied }
        let file = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString).appendingPathExtension(ext)
        try Data().write(to: file, options: [.withoutOverwriting, .completeFileProtection])
        mediaFiles[id] = file
        do {
            let handle = try FileHandle(forWritingTo: file)
            defer { try? handle.close() }
            var request = VPItemBodyRequest.with {
                $0.mobileThreadID = threadID
                $0.itemID = itemID
                if path.isEmpty { $0.mobileOriginalImage = true }
                else { $0.mobileMediaDigest = Data(SHA256.hash(data: Data(path.utf8))) }
            }
            var size: UInt64 = 0
            repeat {
                let result: VPItemBodyResponse = try await call(host, VPOperation.itemBody.rawValue, request: request, media: true)
                guard mediaFiles[id] == file, try storedHost(hostID).grant == host.grant,
                      result.mediaSize <= 128 << 20, size == 0 || size == result.mediaSize,
                      request.mobileMediaOffset < result.mediaSize,
                      result.mediaChunk.count == min(4 << 20, Int(result.mediaSize - request.mobileMediaOffset))
                else { throw PhoneLinkError.denied }
                size = result.mediaSize
                try handle.write(contentsOf: result.mediaChunk)
                request.mobileMediaOffset += UInt64(result.mediaChunk.count)
            } while request.mobileMediaOffset < size
            return file.absoluteString
        } catch {
            releaseMedia(id)
            throw error
        }
    }

    func activityDetail(hostID: String, threadID: String, itemID: String) async throws -> VPItemBodyResponse {
        let host = try storedHost(hostID)
        guard host.grant.permits(threadID), !itemID.isEmpty else { throw PhoneLinkError.denied }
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
        guard host.grant.canSend, host.grant.coversAllThreads, !projectID.isEmpty, !instance.isEmpty,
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

    func respond(hostID: String, threadID: String, requestID: String, decision: String, key: String) async throws {
        let host = try storedHost(hostID)
        guard host.grant.canSend, host.grant.permits(threadID),
              TypeID.isValid(requestID, prefix: "req"), (1...128).contains(key.utf8.count),
              decision.utf8.count <= 256 * 1024,
              let choice = try? VPDecision(jsonString: decision) else { throw PhoneLinkError.invalid }
        let input = VPRequestRespondRequest.with {
            $0.requestID = requestID
            $0.decision = choice
        }
        let _: VPEmpty = try await call(host, VPOperation.requestRespond.rawValue, request: input,
                                       command: commandID(hostID, threadID, key))
    }

    func manageThread(hostID: String, threadID: String, action: String, value: String, requestID: String) async throws {
        let host = try storedHost(hostID)
        guard host.grant.canSend, host.grant.permits(threadID),
              (1...128).contains(requestID.utf8.count) else { throw PhoneLinkError.denied }
        let key = commandID(hostID, threadID, requestID)
        switch action {
        case "rename":
            guard (1...256).contains(value.utf8.count) else { throw PhoneLinkError.invalid }
            let _: VPEmpty = try await call(host, VPOperation.threadRename.rawValue, request: VPThreadRenameRequest.with {
                $0.threadID = threadID
                $0.title = value
            }, command: key)
        case "pin", "archive":
            guard value == "true" || value == "false" else { throw PhoneLinkError.invalid }
            let _: VPEmpty = try await call(host, VPOperation.threadSetLifecycle.rawValue, request: VPThreadSetLifecycleRequest.with {
                $0.threadID = threadID
                if action == "pin" { $0.pinned = value == "true" }
                else { $0.lifecycle = value == "true" ? .archived : .active }
            }, command: key)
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
            }, command: key)
        default: throw PhoneLinkError.invalid
        }
    }

    func send(hostID: String, threadID: String, text: String, requestID: String, route: VPModelSelection? = nil,
              uploads: [VPBlobPutRequest] = []) async throws {
        let host = try storedHost(hostID)
        guard host.grant.permits(threadID), host.grant.canSend else { throw PhoneLinkError.denied }
        guard !text.isEmpty || !uploads.isEmpty, text.utf8.count <= 16_384, (1...128).contains(requestID.utf8.count),
              uploads.count <= 10,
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
        }, command: cmd)
    }

    // Only accept the authenticated Mac's own grant. Never replace the paired
    // scope, identity or route, or resurrect a host forgotten during the handshake.
    private func hello(_ sender: SendStream, _ receiver: RecvStream, host: PhoneHost) async throws -> MobilePairingWire.Grant {
        try await Self.writeFrame(.with { $0.hello = .with {
            $0.version = VPProtocol.current
            $0.clientInstanceID = Self.launchID
            $0.schemaFingerprint = VPProtocol.schemaFingerprint
        } }, to: sender)
        let first = try await Self.readFrame(from: receiver)
        guard case let .hello(hello) = first.kind, !hello.hasError,
              hello.kind == .host, hello.schemaFingerprint == VPProtocol.schemaFingerprint else { throw PhoneLinkError.incompatible }
        try Task.checkCancellation()
        let grant = try host.grant.changingAccess(to: hello.mobileAccess).allowingDetails(hello.mobileViewDetails)
            .allowingMedia(hello.mobileViewMedia)
        var hosts = try storedHosts()
        guard let i = hostIndex[host.id],
              hosts[i].grant == host.grant || hosts[i].grant == grant else { throw PhoneLinkError.disconnected }
        if hosts[i].grant != grant {
            hosts[i].grant = grant
            try saveHosts(hosts)
        }
        return grant
    }

    private struct RelayFeed {
        let hosts: Set<String>
        var task: Task<Void, Never>?
        var snapshot: [String: Bool]?
        var states: [String: String] = [:]
        var latest: [String: String]?
        var waiting: CheckedContinuation<[String: String], Never>?
    }
    private var feeds: [String: RelayFeed] = [:]
    private var networkMonitor: NWPathMonitor?

    // Re-evaluate local routes when the phone moves between Wi-Fi and cellular,
    // even when the relay's set of online Macs has not changed.
    private func monitorNetwork() {
        guard networkMonitor == nil else { return }
        let monitor = NWPathMonitor()
        monitor.pathUpdateHandler = { [weak self] _ in
            Task { await self?.networkChanged() }
        }
        monitor.start(queue: DispatchQueue(label: "veil.phone.presence"))
        networkMonitor = monitor
    }

    private func networkChanged() {
        for id in feeds.keys { publishPresence(id) }
    }

    private func publishPresence(_ id: String) {
        guard let feed = feeds[id], let snapshot = feed.snapshot else { return }
        let nearby = Self.localCandidates(snapshot.keys.compactMap { try? storedHost($0) })
        var states: [String: String] = [:]
        for (hostID, online) in snapshot {
            states[hostID] = nearby.contains(hostID) ? "probe" : online ? "relay" : "offline"
        }
        guard feed.states != states else { return }
        feeds[id]?.states = states
        if let waiting = feed.waiting {
            feeds[id]?.waiting = nil
            waiting.resume(returning: states)
        } else { feeds[id]?.latest = states }
    }

    // A caller can select paired IDs, never an arbitrary URL or signing input.
    func startRelayPresence(_ ids: [String]) throws -> String {
        guard (1...48).contains(ids.count), let first = ids.first,
              let relay = try storedHost(first).relay else { throw PhoneLinkError.invalid }
        let origin = try MobileRelayConfiguration(address: relay.url, code: "").origin
        for hostID in ids {
            guard let route = try storedHost(hostID).relay,
                  try MobileRelayConfiguration(address: route.url, code: "").origin == origin
            else { throw PhoneLinkError.routeMismatch }
        }
        let path = "/v1/devices/presence"
        guard let url = URL(string: String(origin.dropLast()) + path) else { throw PhoneLinkError.invalid }
        let key = try Curve25519.Signing.PrivateKey(rawRepresentation: identity())
        let device = Self.hex(key.publicKey.rawRepresentation)
        let nonce = Self.hex((0..<16).map { _ in UInt8.random(in: .min ... .max) })
        let timestamp = String(Int(Date().timeIntervalSince1970))
        let body = try JSONSerialization.data(withJSONObject: ["operation": "presence", "hosts": ids])
        let message = ["veil-relay-v1", origin, device, "POST", path, timestamp, nonce,
                       Self.hex(SHA256.hash(data: body))].joined(separator: "\n")
        var request = URLRequest(url: url, timeoutInterval: 28)
        request.httpMethod = "POST"
        request.httpBody = body
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue(device, forHTTPHeaderField: "X-Veil-Host")
        request.setValue(timestamp, forHTTPHeaderField: "X-Veil-Timestamp")
        request.setValue(nonce, forHTTPHeaderField: "X-Veil-Nonce")
        request.setValue(Self.hex(try key.signature(for: Data(message.utf8))), forHTTPHeaderField: "X-Veil-Signature")
        let id = UUID().uuidString
        feeds[id] = RelayFeed(hosts: Set(ids))
        monitorNetwork()
        feeds[id]?.task = Task {
            let session = URLSession(configuration: .ephemeral)
            defer { session.invalidateAndCancel(); endThread(id) }
            do {
                let (bytes, response) = try await session.bytes(for: request, delegate: NoPresenceRedirect())
                guard (response as? HTTPURLResponse)?.statusCode == 200,
                      response.mimeType == "application/x-ndjson" else { return }
                var line = Data()
                for try await byte in bytes {
                    if byte != 10 {
                        guard line.count < 4096 else { return }
                        line.append(byte)
                        continue
                    }
                    if line.isEmpty { continue }
                    let snapshot = try JSONDecoder().decode([String: Bool].self, from: line)
                    line.removeAll(keepingCapacity: true)
                    guard !snapshot.isEmpty, let feed = feeds[id], feed.hosts.isSuperset(of: snapshot.keys) else { return }
                    feeds[id]?.snapshot = snapshot
                    publishPresence(id)
                }
            } catch { /* Closing a feed clears its badges. No per-device fallback. */ }
        }
        return id
    }

    func nextRelayPresence(_ id: String) async -> [String: String] {
        guard let feed = feeds[id], feed.waiting == nil else { return [:] }
        if let latest = feed.latest {
            feeds[id]?.latest = nil
            return latest
        }
        return await withCheckedContinuation { feeds[id]?.waiting = $0 }
    }

    // A relay sees registrations, not the active peer-to-peer route. Only
    // local candidates need an authenticated path observation alongside a feed.
    private static func localCandidates(_ hosts: [PhoneHost]) -> Set<String> {
        var nearby = Set<String>()
        var head: UnsafeMutablePointer<ifaddrs>?
        guard getifaddrs(&head) == 0, let head else { return nearby }
        defer { freeifaddrs(head) }
        for entry in sequence(first: head, next: { $0.pointee.ifa_next }) {
            guard let local = entry.pointee.ifa_addr, let mask = entry.pointee.ifa_netmask,
                  entry.pointee.ifa_flags & UInt32(IFF_UP) != 0 else { continue }
            let family = Int32(local.pointee.sa_family)
            let ip: Data, bits: Data
            switch family {
            case AF_INET:
                ip = withUnsafeBytes(of: UnsafeRawPointer(local).load(as: sockaddr_in.self).sin_addr) { Data($0) }
                bits = withUnsafeBytes(of: UnsafeRawPointer(mask).load(as: sockaddr_in.self).sin_addr) { Data($0) }
            case AF_INET6:
                ip = withUnsafeBytes(of: UnsafeRawPointer(local).load(as: sockaddr_in6.self).sin6_addr) { Data($0) }
                bits = withUnsafeBytes(of: UnsafeRawPointer(mask).load(as: sockaddr_in6.self).sin6_addr) { Data($0) }
            default: continue
            }
            for host in hosts where !nearby.contains(host.id) {
                for socket in host.addresses {
                    guard let colon = socket.lastIndex(of: ":") else { continue }
                    let address = String(socket[..<colon]).trimmingCharacters(in: CharacterSet(charactersIn: "[]"))
                    let peer = family == AF_INET ? IPv4Address(address)?.rawValue : IPv6Address(address)?.rawValue
                    if let peer, ip.indices.allSatisfy({ ip[$0] & bits[$0] == peer[$0] & bits[$0] }) {
                        nearby.insert(host.id)
                        break
                    }
                }
            }
        }
        return nearby
    }

    private final class PathObserver: PathChangeCallback {
        let changed: @Sendable () async -> Void
        init(_ changed: @escaping @Sendable () async -> Void) { self.changed = changed }
        func onChange(paths: [PathSnapshot]) async throws { await changed() }
    }

    private struct Status {
        let hostID: String
        var task: Task<Void, Never>?
        var observer: WatchHandle?
        var delivered: String?
        var waiting: CheckedContinuation<String, Never>?
    }
    private var statuses: [String: Status] = [:]

    // Return a handle before dialing so scrolling away can cancel even a slow Mac.
    func startHostStatus(hostID: String) -> String {
        let id = UUID().uuidString
        statuses[id] = Status(hostID: hostID)
        statuses[id]?.task = Task { [self] in
            do {
                _ = try await subscribe(hostID: hostID, id: id)
                guard let watch = watches[id] else { return }
                statuses[id]?.observer = watch.connection.watchPaths(callback: PathObserver { [weak self] in
                    await self?.publishPath(id)
                })
                publishPath(id)
                // An access stream carries only heartbeats and the Mac's close signal.
                _ = try await nextUpdate(id)
            } catch {
                endThread(id)
            }
        }
        return id
    }

    // One pending read per visible row. Coalesce changes while JS is busy.
    func nextHostStatus(_ id: String) async -> String {
        guard let status = statuses[id], status.waiting == nil else { return "offline" }
        return await withCheckedContinuation { continuation in
            statuses[id]?.waiting = continuation
            publishPath(id)
        }
    }

    private func publishPath(_ id: String) {
        guard let watch = watches[id], let waiting = statuses[id]?.waiting else { return }
        let path = watch.connection.closeReason() == nil ? Self.selectedPath(watch.connection) ?? "online" : "offline"
        guard statuses[id]?.delivered != path else { return }
        statuses[id]?.delivered = path
        statuses[id]?.waiting = nil
        waiting.resume(returning: path)
    }

    private struct Watch {
        let relay: MobilePairingWire.Relay?
        let hostID: String
        let threadID: String?
        let connection: Connection
        let sender: SendStream
        let receiver: RecvStream
        var statusThreads: Set<String> = []
        var rowCursors = [String: UInt64]()
        var cursor: UInt64?
        var reading = false
    }
    private var watches: [String: Watch] = [:]

    // Without a thread, keep only the VP handshake for access invalidation.
    func subscribe(hostID: String, threadID: String? = nil, window: UInt32 = 60, statusIDs: [String] = [],
                   id: String = UUID().uuidString) async throws -> String {
        try Task.checkCancellation()
        let host = try storedHost(hostID)
        guard !pairInProgress, threadID.map(host.grant.permits) ?? true,
              statusIDs.count <= 24, statusIDs.isEmpty || threadID == nil,
              statusIDs.allSatisfy(host.grant.permits) else { throw PhoneLinkError.denied }
        let connection = try await connected(id: host.id, addresses: host.addresses, relay: host.relay,
                                             alpn: MobilePairingWire.messagingALPN)
        do {
            let watch = try await Self.withConnection(connection, timeout: .seconds(16)) {
                let stream = try await connection.openBi()
                let sender = stream.send(), receiver = stream.recv()
                _ = try await self.hello(sender, receiver, host: host)
                let watch = Watch(relay: host.relay, hostID: hostID, threadID: threadID, connection: connection,
                                  sender: sender, receiver: receiver, statusThreads: Set(statusIDs))
                guard threadID != nil || !statusIDs.isEmpty else { return watch }
                let payload = try VPThreadSubscribeRequest.with {
                    $0.threadID = threadID ?? ""
                    $0.mobileStatusIds = statusIDs
                    $0.window = window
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
            try Task.checkCancellation()
            guard try storedHost(hostID).grant.threadID == host.grant.threadID else { throw PhoneLinkError.denied }
            watches[id] = watch
            return id
        } catch {
            Self.close(connection)
            release(host.relay)
            throw error
        }
    }

    // One pending read per subscriber provides backpressure across the Expo
    // bridge. It waits on the existing VP stream, without requesting a new page.
    func nextUpdate(_ id: String) async throws -> VPThreadUpdate {
        guard let watch = watches[id], !watch.reading else { throw PhoneLinkError.disconnected }
        watches[id]?.reading = true
        defer { watches[id]?.reading = false }
        let monitoring = statuses[id] != nil
        let heartbeat = Task {
            do {
                while !Task.isCancelled {
                    try await Task.sleep(for: .seconds(monitoring ? 4 : 15))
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
                let frame = try await Self.withConnection(watch.connection, timeout: .seconds(monitoring || initial ? 12 : 45)) {
                    try await Self.readFrame(from: watch.receiver)
                }
                guard watches[id] != nil else { throw PhoneLinkError.disconnected }
                if case .pong = frame.kind { continue }
                guard watch.threadID != nil || !watch.statusThreads.isEmpty else { throw PhoneLinkError.disconnected }
                if case let .streamEnd(end) = frame.kind, end.error.code == VPErrorCode.notAuthorized { throw PhoneLinkError.denied }
                guard case let .streamItem(event) = frame.kind, event.sid == 1 else { throw PhoneLinkError.disconnected }
                if let cursor = watch.cursor, event.seq <= cursor { continue }
                let update = try VPThreadUpdate(serializedBytes: event.payload)
                if !watch.statusThreads.isEmpty {
                    let row: String
                    switch update.kind {
                    case let .snapshot(snapshot): row = snapshot.thread.id
                    case let .delta(delta) where delta.hasThread && watch.rowCursors[delta.thread.id] != nil:
                        row = delta.thread.id
                    default: throw PhoneLinkError.invalid
                    }
                    guard watch.statusThreads.contains(row) else { throw PhoneLinkError.invalid }
                    if let cursor = watch.rowCursors[row], event.seq <= cursor { continue }
                    watches[id]?.rowCursors[row] = event.seq
                    return update
                }
                switch update.kind {
                case let .snapshot(snapshot) where snapshot.thread.id == watch.threadID: break
                case let .delta(delta) where watch.cursor != nil && (!delta.hasThread || delta.thread.id == watch.threadID): break
                default: throw PhoneLinkError.invalid
                }
                watches[id]?.cursor = event.seq
                return update
            }
        } catch {
            endThread(id)
            throw error
        }
    }

    // The phone gateway supports thread streams, but no whole-library stream.
    // Do not send message bodies or token-by-token appends to the list in JS.
    func nextThreadStatus(_ id: String) async throws -> VPThreadSummary {
        while true {
            switch try await nextUpdate(id).kind {
            case let .snapshot(snapshot): return snapshot.thread
            case let .delta(delta) where delta.hasThread: return delta.thread
            default: continue
            }
        }
    }

    func endThread(_ id: String) {
        if let feed = feeds.removeValue(forKey: id) {
            if feeds.isEmpty {
                networkMonitor?.cancel()
                networkMonitor = nil
            }
            feed.task?.cancel()
            feed.waiting?.resume(returning: [:])
        }
        if let status = statuses.removeValue(forKey: id) {
            status.task?.cancel()
            status.waiting?.resume(returning: "offline")
        }
        if let watch = watches.removeValue(forKey: id) {
            Self.close(watch.connection)
            release(watch.relay)
        }
    }

    func endAllThreads() {
        for id in feeds.keys { endThread(id) }
        for id in statuses.keys { endThread(id) }
        for id in watches.keys { endThread(id) }
        discardIdleBinding()
    }

    // The link admits two connections per device. All visible rows share a
    // status stream, leaving one lane for requests, including media chunks.
    private var requests: [String: [CheckedContinuation<Void, Never>]] = [:]

    private func enterRequest(_ host: String) async {
        if requests[host] == nil { requests[host] = []; return }
        await withCheckedContinuation { requests[host, default: []].append($0) }
    }

    private func leaveRequest(_ host: String) {
        if requests[host]?.isEmpty == false { requests[host]?.removeFirst().resume() }
        else { requests[host] = nil }
    }

    private func call<Request: Message, Response: Message>(
        _ host: PhoneHost, _ operation: String, request: Request, command: String = "", media: Bool = false
    ) async throws -> Response {
        await enterRequest(host.id)
        defer { leaveRequest(host.id) }
        try Task.checkCancellation()
        guard !pairInProgress, try storedHost(host.id).grant == host.grant else { throw PhoneLinkError.unavailable }
        let connection = try await connected(id: host.id, addresses: host.addresses, relay: host.relay, alpn: MobilePairingWire.messagingALPN)
        defer { Self.close(connection); release(host.relay, reuse: true) }
        let payload = try request.serializedData()
        let result: Response = try await Self.withConnection(connection, timeout: .seconds(media || payload.count > 65_536 ? 90 : 16)) {
            let stream = try await connection.openBi()
            let sender = stream.send()
            let receiver = stream.recv()
            let grant = try await self.hello(sender, receiver, host: host)
            // All mutations carry an idempotency key. Recheck after the live handshake.
            if !command.isEmpty && !grant.canSend { throw PhoneLinkError.denied }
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
        return result
    }

    private static func url(_ relay: MobilePairingWire.Relay) throws -> String {
        let verified = try MobilePairingWire.Relay(url: relay.url, discoveryPort: relay.discoveryPort,
                                                  credential: relay.credential, token: relay.token)
        return verified.url
    }

    private func connected(id: String, addresses: [String], relay: MobilePairingWire.Relay?, alpn: String) async throws -> Connection {
        let route = try Self.address(id: id, addresses: addresses, relayURL: relay.map { try Self.url($0) })
        let binding = try acquire(relay)
        do {
            let endpoint = try await binding.value
            try Task.checkCancellation()
            // UniFFI connect can outlive Swift cancellation. Stop waiting immediately,
            // without shutting down other Macs sharing the same endpoint.
            let connection = try await Self.withTimeout(.seconds(12)) {
                let attempts = AsyncThrowingStream<Connection, Error> { stream in
                    let dial = Task {
                        do {
                            let result = try await endpoint.connect(addr: route, alpn: Data(alpn.utf8))
                            if case .terminated = stream.yield(result) { Self.close(result) }
                            stream.finish()
                        } catch { stream.finish(throwing: error) }
                    }
                    stream.onTermination = { _ in dial.cancel() }
                }
                for try await result in attempts { return result }
                throw PhoneLinkError.disconnected
            }
            guard connection.remoteId().description == id else {
                Self.close(connection)
                throw PhoneLinkError.denied
            }
            return connection
        } catch {
            release(relay)
            throw error
        }
    }

    private func bindingKey(_ relay: MobilePairingWire.Relay?) -> String {
        guard let relay else { return "direct" }
        return relay.credential == nil ? "\(relay.url)#\(relay.discoveryPort ?? 0)" : "pairing"
    }

    private func discardIdleBinding() {
        guard let key = idleBinding else { return }
        idleBinding = nil
        if let binding = bindings.removeValue(forKey: key) {
            Task { try? await binding.task.value.close() }
        }
    }

    private func release(_ relay: MobilePairingWire.Relay?, reuse: Bool = false) {
        let key = bindingKey(relay)
        bindings[key]?.users -= 1
        guard bindings[key]?.users == 0 else { return }
        // Keep one endpoint warm between paginated requests. Pairing tickets
        // and list-only connections are always released with their last user.
        if reuse {
            discardIdleBinding()
            idleBinding = key
        } else if let binding = bindings.removeValue(forKey: key) {
            Task { try? await binding.task.value.close() }
        }
    }

    private func acquire(_ relay: MobilePairingWire.Relay?) throws -> Task<Endpoint, any Error> {
        let name = bindingKey(relay)
        if idleBinding == name { idleBinding = nil }
        else { discardIdleBinding() }
        if let binding = bindings[name] {
            bindings[name]?.users += 1
            return binding.task
        }
        let key = try identity()
        let mode: RelayMode
        if let relay {
            let map = RelayMap.empty()
            try map.insert(config: RelayConfig(url: Self.url(relay), quicPort: relay.discoveryPort, authToken: relay.token))
            mode = RelayMode.custom(map: map)
        } else {
            mode = RelayMode.disabled()
        }
        let task = Task { try await Endpoint.bind(options: EndpointOptions(
            preset: presetMinimal(), secretKey: key, relayMode: mode
        )) }
        bindings[name] = Binding(task: task, users: 1)
        return task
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

    // This actor is the sole writer. A visible-row handshake must not repeatedly
    // decode and scan every pairing in the Keychain.
    private var cachedHosts: [PhoneHost]?
    private var hostIndex: [String: Int] = [:]

    private func cache(_ hosts: [PhoneHost]) {
        cachedHosts = hosts
        hostIndex = Dictionary(hosts.indices.map { (hosts[$0].id, $0) }, uniquingKeysWith: { first, _ in first })
    }

    private func saveHosts(_ hosts: [PhoneHost]) throws {
        try vault.write("hosts", data: JSONEncoder().encode(hosts))
        cache(hosts)
    }

    private func storedHosts() throws -> [PhoneHost] {
        if let cachedHosts { return cachedHosts }
        guard let raw = try vault.read("hosts") else { return [] }
        let hosts = try JSONDecoder().decode([PhoneHost].self, from: raw)
        guard hosts.allSatisfy({ MobilePairingWire.endpointID($0.id) && $0.relay?.credential == nil && $0.relay?.token == nil }) else { throw PhoneLinkError.storage }
        cache(hosts)
        return hosts
    }

    private func storedHost(_ id: String) throws -> PhoneHost {
        let hosts = try storedHosts()
        guard let index = hostIndex[id] else { throw PhoneLinkError.denied }
        return hosts[index]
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
