import Foundation
import SwiftProtobuf
import VeilClientRuntime
import VeilHostServices
import VeilIrohBinding
import VeilProtocol
import VeilProviders
import VeilTransport
import os

private enum FixtureFailure: Error {
    case check(String)
    case badFrame
}

private struct EphemeralPhoneVault: PhoneVault {
    let data: OSAllocatedUnfairLock<[String: Data]>
    init(key: Data) { data = .init(initialState: ["device-key": key]) }
    func read(_ account: String) throws -> Data? { data.withLock { $0[account] } }
    func write(_ account: String, data value: Data) throws { data.withLock { $0[account] = value } }
}

@main struct PairingLoopback {
    static func main() async {
        do {
            let args = CommandLine.arguments
            guard args.count == 2 || (args.count == 4 && args[2] == "--simulator") else {
                throw FixtureFailure.check("expected explicit sidecar path")
            }
            let sidecar = URL(fileURLWithPath: args[1])
            if args.count == 4 {
                guard args[3].hasPrefix("/tmp/veil-simulator-") else {
                    throw FixtureFailure.check("expected a new private simulator fixture directory")
                }
                try await run(sidecar: sidecar, simulator: args[3])
            } else {
                try await run(sidecar: sidecar)
            }
        } catch FixtureFailure.check(let stage) {
            print("Pairing fixture failed: \(stage)")
            exit(1)
        } catch {
            print("Pairing fixture failed: \(type(of: error))")
            if let error = error as? VPRemoteError { print("Fixture VP code: \(error.code)") }
            exit(1)
        }
    }

    static func require(_ condition: Bool, _ message: String) throws {
        guard condition else { throw FixtureFailure.check(message) }
    }

    static func run(sidecar: URL, simulator: String? = nil) async throws {
        let path = "/tmp/vp-mobile-\(UUID().uuidString.prefix(8))"
        try FileManager.default.createDirectory(atPath: path, withIntermediateDirectories: false, attributes: [.posixPermissions: 0o700])
        defer { try? FileManager.default.removeItem(atPath: path) }
        let socket = path + "/local.sock"
        let reply = simulator == nil ? "Replay-only reply to the paired phone." :
            "![Home](\(path)/home.png)\n\n![Preview](./图%20片.png) [Audio](large.wav)"
        if simulator != nil {
            let png = Data(base64Encoded: "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=")!
            try png.write(to: URL(fileURLWithPath: path + "/图 片.png"))
            try Data("partial".utf8).write(to: URL(fileURLWithPath: path + "/home.png"))
            try (Data("RIFF0000WAVE".utf8) + Data(repeating: 5, count: 4 << 20))
                .write(to: URL(fileURLWithPath: path + "/large.wav"))
        }
        let requests = simulator != nil && ProcessInfo.processInfo.environment["VEIL_TEST_REQUESTS"] == "1"
        var steps: [ReplayScript.Action] = []
        if requests { steps.append(.question(id: "choice", text: "Which version?", options: ["A", "B"])) }
        if requests {
            steps.append(.writeFile(id: "edit", path: "sample.txt", content: "example edit\n", approval: true))
        }
        steps.append(.command(id: "step", command: "echo example", approval: requests, exitCode: 0, output: "example\n"))
        steps.append(.message(id: "m1", text: reply))
        let driver = ReplayDriver(script: ReplayScript(turns: [steps], models: [
            .init(id: "replay", isDefault: true, efforts: ["low", "high"], defaultEffort: "low")
        ]))
        var configuration = VeilHost.Configuration(dataDirectory: path, socketPath: socket,
            worktreesRoot: path + "/worktrees", scratchRoot: path + "/scratch",
            drivers: [driver], resolveLoginShell: false, appVersion: "phone-loopback-fixture", probeOnStart: false)
        configuration.mobileLinkExecutable = sidecar
        configuration.mobileLinkVault = InMemorySecretVault()
        configuration.secretVault = InMemorySecretVault()
        configuration.apiKeyVault = InMemorySecretVault()
        configuration.inboundMCPSecretVault = InMemorySecretVault()
        let host = try await VeilHost.start(configuration)
        do {
            if let simulator {
                try await serveSimulator(host: host, socket: socket, output: simulator)
            } else {
                try await exercise(host: host, socket: socket, reply: reply)
            }
            await host.shutdown()
        } catch {
            await host.shutdown()
            throw error
        }
    }

    /// Manual/XCTest UI access only. Writes a synthetic invitation to a
    /// private temporary directory and waits for the test runner to approve
    /// the matching fingerprint. Never consumes customer accounts or data.
    static func serveSimulator(host: VeilHost, socket: String, output: String) async throws {
        try FileManager.default.createDirectory(atPath: output, withIntermediateDirectories: false,
                                                attributes: [.posixPermissions: 0o700])
        try await host.probeProviders()
        let local = VPClient(transport: try UnixSocketConnector.connect(path: socket))
        defer { local.close() }
        _ = try await local.handshake(kind: .cli, appVersion: "expo-simulator-fixture")
        let providers: VPProviderListResponse = try await local.call(.providerList)
        guard let provider = providers.providers.first(where: { $0.driver == "replay" && $0.state == .ready }) else {
            throw FixtureFailure.check("replay provider")
        }
        let project: VPProjectAddResponse = try await local.call(.projectAdd, VPProjectAddRequest.with {
            $0.path = URL(fileURLWithPath: socket).deletingLastPathComponent().path
            $0.name = "Example"
        })
        let _: VPThreadCreateResponse = try await local.call(.threadCreate, VPThreadCreateRequest.with {
            $0.projectID = project.projectID
            $0.workspaceMode = .main
            $0.title = "Check navigation"
            $0.selection = .with { $0.instanceID = provider.id }
        })
        let requested: VPMobileRemoteBeginResponse = try await local.call(.mobileRemoteBegin, VPMobileRemoteBeginRequest.with {
            $0.threadID = MobilePairingWire.Grant.allThreads
            $0.allowSending = true
        })
        let invite = try MobilePairingWire.decodeInvite(requested.invite)
        guard let address = invite.addresses.first(where: { !$0.hasPrefix("[") }),
              let port = address.split(separator: ":").last else { throw FixtureFailure.check("IPv4 loopback port") }
        let onlyLocal = MobilePairingWire.Invite(hostID: invite.hostID, hostName: "Veil Pairing Fixture",
            secret: invite.secret, addresses: ["127.0.0.1:\(port)"], hostModel: "Mac mini")
        let dir = URL(fileURLWithPath: output, isDirectory: true)
        let code = dir.appendingPathComponent("invite")
        try MobilePairingWire.encodeInvite(onlyLocal).write(to: code, atomically: true, encoding: .utf8)
        let approvals = dir.appendingPathComponent("approve")
        let pendingFile = dir.appendingPathComponent("pending-device")
        let accessFile = dir.appendingPathComponent("access")
        let done = dir.appendingPathComponent("stop")
        for _ in 0..<2_700 {
            if FileManager.default.fileExists(atPath: done.path) { return }
            let current: VPMobileRemoteStatusResponse = try await local.call(.mobileRemoteStatus)
            if let device = current.devices.first, let level = try? String(contentsOf: accessFile, encoding: .utf8) {
                if level == "read" {
                    // Finish writing an existing screenshot after the reply.
                    let root = URL(fileURLWithPath: socket).deletingLastPathComponent()
                    let writer = try FileHandle(forWritingTo: root.appendingPathComponent("home.png"))
                    try writer.write(contentsOf: Data(contentsOf: root.appendingPathComponent("图 片.png")))
                    try writer.close()
                }
                let _: VPEmpty = try await local.call(.mobileRemoteSetAccess, VPMobileRemoteSetAccessRequest.with {
                    $0.endpointID = device.endpointID
                    $0.access = level == "read" ? .readOnly : .send
                })
                try FileManager.default.removeItem(at: accessFile)
            }
            if current.hasPending {
                let expected = String(current.pending.device.endpointID.prefix(10))
                try expected.write(to: pendingFile, atomically: true, encoding: .utf8)
                if let observed = try? String(contentsOf: approvals, encoding: .utf8),
                   observed.trimmingCharacters(in: .whitespacesAndNewlines) == expected {
                    let _: VPEmpty = try await local.call(.mobileRemoteDecide, VPMobileRemoteDecideRequest.with {
                        $0.approvalID = current.pending.approvalID
                        $0.allow = true
                    })
                    try? FileManager.default.removeItem(at: code)
                    try? FileManager.default.removeItem(at: approvals)
                }
            }
            try await Task.sleep(for: .milliseconds(200))
        }
    }

    static func exercise(host: VeilHost, socket: String, reply: String) async throws {
        try await host.probeProviders()
        let local = VPClient(transport: try UnixSocketConnector.connect(path: socket))
        defer { local.close() }
        _ = try await local.handshake(kind: .cli, appVersion: "phone-loopback-fixture")
        func status() async throws -> VPMobileRemoteStatusResponse { try await local.call(.mobileRemoteStatus) }
        let off = try await status()
        try require(off.sidecarAvailable && !off.running && off.devices.isEmpty, "remote default off")
        let providers: VPProviderListResponse = try await local.call(.providerList)
        guard let provider = providers.providers.first(where: { $0.driver == "replay" && $0.state == .ready }) else {
            throw FixtureFailure.check("local replay provider")
        }
        func thread() async throws -> String {
            let response: VPThreadCreateResponse = try await local.call(.threadCreate, VPThreadCreateRequest.with {
                $0.workspaceMode = .scratch
                $0.selection = .with { $0.instanceID = provider.id }
            })
            return response.threadID
        }
        let permitted = try await thread()
        let other = try await thread()
        func begin(_ canSend: Bool, all: Bool = false) async throws -> (MobilePairingWire.Invite, String) {
            let response: VPMobileRemoteBeginResponse = try await local.call(.mobileRemoteBegin, VPMobileRemoteBeginRequest.with {
                $0.threadID = all ? MobilePairingWire.Grant.allThreads : permitted
                $0.allowSending = canSend
            })
            let invite = try MobilePairingWire.decodeInvite(response.invite)
            guard let address = invite.addresses.first(where: { !$0.hasPrefix("[") }),
                  let port = address.split(separator: ":").last else { throw FixtureFailure.check("IPv4 loopback port") }
            let localOnly = MobilePairingWire.Invite(hostID: invite.hostID, hostName: invite.hostName,
                secret: invite.secret, addresses: ["127.0.0.1:\(port)"])
            return (localOnly, try MobilePairingWire.encodeInvite(localOnly))
        }
        func decision(_ allow: Bool, fingerprint: String) async throws {
            for _ in 0..<200 {
                let current = try await status()
                if current.hasPending {
                    try require(String(current.pending.device.endpointID.prefix(10)) == fingerprint, "verified phone fingerprint")
                    let _: VPEmpty = try await local.call(.mobileRemoteDecide, VPMobileRemoteDecideRequest.with {
                        $0.approvalID = current.pending.approvalID
                        $0.allow = allow
                    })
                    return
                }
                try await Task.sleep(for: .milliseconds(30))
            }
            throw FixtureFailure.check("Mac approval request not received")
        }
        let key = Data(repeating: 0x49, count: 32)
        let vault = EphemeralPhoneVault(key: key)
        let phone = PhoneTransport(vault: vault)
        let fingerprint = try await phone.fingerprint()
        let (invite, code) = try await begin(true)
        for socket in ["192.0.2.1:443", "[2001:db8::1]:2345"] {
            let route = try PhoneRoute.parse(mode: "direct", address: socket)
            try require(try route.addresses(for: invite) == [socket], "manual socket override")
        }
        for invalid in ["example.com:4", "127.0.0.1:0", "127.0.0.1:65536", "127.0.0.1", "[123]:7"] {
            try require(!PhoneRoute.validSocket(invalid), "invalid direct address")
        }
        let relay = try MobilePairingWire.Relay(url: "https://relay.example.com/", credential: .ticket, token: "example")
        let invitation = MobilePairingWire.Invite(hostID: invite.hostID, hostName: invite.hostName,
                                                  secret: invite.secret, addresses: [], relay: relay)
        let matched = try PhoneRoute.parse(mode: "relay", address: "https://RELAY.example.com:443")
        try require(try matched.addresses(for: invitation).isEmpty, "relay origin normalization")
        for route in [PhoneRoute.direct(""), .relay("https://other.example.com/")] {
            do {
                _ = try route.addresses(for: invitation)
                throw FixtureFailure.check("route mismatch accepted")
            } catch PhoneLinkError.routeMismatch {}
        }
        do {
            _ = try await phone.pair(code, deviceName: "Fixture Phone", route: matched)
            throw FixtureFailure.check("relay mode used a direct-only invite")
        } catch PhoneLinkError.routeMismatch {}
        let dual = MobilePairingWire.Invite(hostID: invite.hostID, hostName: invite.hostName,
                                           secret: invite.secret, addresses: invite.addresses, relay: relay)
        let dualCode = try MobilePairingWire.encodeInvite(dual)
        async let requested = phone.pair(dualCode, deviceName: "Fixture Phone", route: .direct(invite.addresses[0]))
        try await decision(true, fingerprint: fingerprint)
        let paired = try await requested
        try require(paired.relay == nil && paired.addresses == invite.addresses, "direct ignores invitation relay")
        try require(paired.grant.threadID == permitted && paired.grant.canSend, "persisted exact approval")
        let presence = await phone.startHostStatus(hostID: paired.id)
        try require(await phone.nextHostStatus(presence) == "direct", "live direct path")
        let cancelled = await phone.startHostStatus(hostID: paired.id)
        await phone.endThread(cancelled)
        try require(await phone.nextHostStatus(cancelled) == "offline", "cancelled status")
        let threads = try await phone.threads(hostID: paired.id)
        try require(threads.map(\.id) == [permitted], "limited thread list")
        try await probe(invite, key: key, op: .threadPage, payload: VPThreadPageRequest.with {
            $0.threadID = other
        }.serializedData())
        try await probe(invite, key: key, op: .mobileRemoteStatus, payload: VPEmpty().serializedData())
        do {
            _ = try await phone.pair(code, deviceName: "Fixture Phone")
            throw FixtureFailure.check("reused code approved")
        } catch is PhoneLinkError { }
        let (_, denyCode) = try await begin(false)
        async let denied = phone.pair(denyCode, deviceName: "Fixture Phone")
        try await decision(false, fingerprint: fingerprint)
        do {
            _ = try await denied
            throw FixtureFailure.check("local denial approved")
        } catch PhoneLinkError.denied { }

        let text = "A local synthetic phone message."
        try await phone.send(hostID: paired.id, threadID: permitted, text: text, requestID: "fixture-only")
        try await phone.send(hostID: paired.id, threadID: permitted, text: text, requestID: "fixture-only")
        var messages: [PhoneMessage] = []
        for _ in 0..<100 {
            let page = try await phone.conversation(hostID: paired.id, threadID: permitted)
            messages = page.messages
            if messages.contains(where: { $0.text == reply }) { break }
            try await Task.sleep(for: .milliseconds(50))
        }
        try require(messages.filter { $0.role == "user" && $0.text == text }.count == 1, "delivered once")
        try require(messages.contains { $0.role == "assistant" && $0.text == reply }, "returned a real host response")
        guard let endpoint = try await status().devices.first?.endpointID else { throw FixtureFailure.badFrame }
        func change(_ access: VPMobileAccess) async throws {
            let _: VPEmpty = try await local.call(.mobileRemoteSetAccess, VPMobileRemoteSetAccessRequest.with {
                $0.endpointID = endpoint
                $0.access = access
            })
        }
        // Summaries stay compact. Details are available on demand at either level.
        let page = try await phone.conversation(hostID: paired.id, threadID: permitted).response
        guard let step = page.items.first(where: { $0.kind == .command }) else { throw FixtureFailure.badFrame }
        try require(step.command.command == "echo" && step.command.outputSummary.isEmpty, "summary only")
        let detail = try await phone.activityDetail(hostID: paired.id, threadID: permitted, itemID: step.id)
        try require(detail.command == "echo example" && detail.text == "example\n", "authorized Shell details")
        try await probe(invite, key: key, op: .itemBody, payload: VPItemBodyRequest.with {
            $0.itemID = step.id
            $0.mobileThreadID = other
        }.serializedData())
        let previous = try await phone.subscribe(hostID: paired.id, threadID: permitted)
        _ = try await phone.nextUpdate(previous)
        async let disconnected = phone.nextHostStatus(presence)
        try await change(.readOnly)
        try require(await disconnected == "offline", "live disconnect")
        func requireClosed(_ id: String) async throws {
            for _ in 0..<10 {
                do { _ = try await phone.nextUpdate(id) }
                catch { return }
            }
            throw FixtureFailure.check("old permission remained active")
        }
        try await requireClosed(previous)
        let accessWatch = try await phone.subscribe(hostID: paired.id)
        try require(try await phone.listHosts().first?.grant.canSend == false, "downgrade without pairing")
        let readDetail = try await phone.activityDetail(hostID: paired.id, threadID: permitted, itemID: step.id)
        try require(readDetail.text == detail.text, "read-only Shell details")
        try await probe(invite, key: key, op: .mobileRemoteSetAccess, payload: VPMobileRemoteSetAccessRequest.with {
            $0.endpointID = endpoint
            $0.access = .send
        }.serializedData())
        try await change(.send)
        try await requireClosed(accessWatch)
        let live = try await phone.subscribe(hostID: paired.id, threadID: permitted)
        _ = try await phone.nextUpdate(live)
        let restored = try await phone.listHosts().first?.grant
        try require(restored?.canSend == true && restored?.canCreate == false && restored?.threadID == permitted,
                    "reconnected phone retained original scope")
        await phone.endThread(live)
        // Pair a synthetic all-conversation device with write access.
        let (_, allCode) = try await begin(true, all: true)
        async let allRequest = phone.pair(allCode, deviceName: "Fixture Phone")
        try await decision(true, fingerprint: fingerprint)
        let all = try await allRequest
        try require(all.grant.canManage && all.grant.canCreate && all.grant.canViewMedia && all.grant.canViewDetails,
                    "full access immediately after pairing")
        func manage(_ action: String, _ value: String) async throws {
            try await phone.manageThread(hostID: paired.id, threadID: other, action: action, value: value,
                                         requestID: UUID().uuidString)
        }
        try await manage("rename", "Mobile example")
        try await manage("pin", "true")
        try await manage("mode", "RUNTIME_MODE_AUTO")
        try await phone.setThreadModel(hostID: paired.id, threadID: other, instance: provider.id, model: "replay",
                                       requestID: "effort", effort: "high")
        let changed = try await phone.subscribe(hostID: paired.id, threadID: other)
        let summary = try await phone.nextUpdate(changed).snapshot.thread
        try require(summary.title == "Mobile example" && summary.pinned && summary.runtimeMode == .auto,
                    "confirmed title, pin and mode on a new subscription")
        try require(summary.selection.options["effort"] == "high", "effort round-trip")
        await phone.endThread(changed)
        try await manage("archive", "true")
        try await manage("archive", "false")
        let uploads = [VPBlobPutRequest.with {
            $0.fileName = "notes.txt"; $0.mediaType = "text/plain"; $0.data = Data("hello".utf8)
        }]
        for _ in 0..<2 {
            try await phone.send(hostID: paired.id, threadID: other, text: "", requestID: "file-only", uploads: uploads)
        }
        let sent = try await phone.conversation(hostID: paired.id, threadID: other).response
        let files = sent.items.flatMap(\.attachments)
        try require(files.count == 1 && files.first?.fileName == "notes.txt" && files.first?.byteSize == 5,
                    "attachment-only retry delivered once")
        let (_, readOnlyCode) = try await begin(false)
        async let readOnly = phone.pair(readOnlyCode, deviceName: "Fixture Phone")
        try await decision(true, fingerprint: fingerprint)
        let narrowed = try await readOnly
        try require(!narrowed.grant.canSend, "read-only approval")
        try await probe(invite, key: key, op: .turnSend, payload: VPTurnSendRequest.with {
            $0.threadID = permitted
            $0.message = .with { $0.text = "This should be refused." }
        }.serializedData())
        let after = try await status()
        guard let device = after.devices.first else { throw FixtureFailure.check("no enrolled phone") }
        let _: VPEmpty = try await local.call(.mobileRemoteRevoke, VPMobileRemoteRevokeRequest.with {
            $0.endpointID = device.endpointID
        })
        let revoked = try await status()
        try require(revoked.devices.isEmpty, "revoked registration")
        do {
            _ = try await phone.threads(hostID: paired.id)
            throw FixtureFailure.check("revoked endpoint accessed list")
        } catch is PhoneLinkError { } catch is IrohError { }
        let _: VPEmpty = try await local.call(.mobileRemoteStop)
        let stopped = try await status()
        try require(!stopped.running, "local stop")
        let offline = await phone.startHostStatus(hostID: paired.id)
        try require(await phone.nextHostStatus(offline) == "offline", "stopped Mac with a previous direct path")
        print("Passed: live route, cancellation, disconnect, offline, opt-in, fingerprint and approval, denied/reused code, one-thread access, denied admin/other thread, idempotent text/reply, read-only activity details, management, mode, attachment retry, read-only, revoke and stop.")
    }

    private static func probe(_ invite: MobilePairingWire.Invite, key: Data, op: VPOperation, payload: Data) async throws {
        // Use the same authorized key to make a deliberately out-of-policy
        // read or write against a synthetic loopback thread, no external API.
        let endpoint = try await Endpoint.bind(options: EndpointOptions(
            preset: presetMinimal(), secretKey: key, relayMode: RelayMode.disabled()))
        let address = try PhoneTransport.address(id: invite.hostID, addresses: invite.addresses)
        let connection = try await endpoint.connect(addr: address, alpn: Data(MobilePairingWire.messagingALPN.utf8))
        let stream = try await connection.openBi()
        let send = stream.send(), recv = stream.recv()
        func exchange(_ outbound: VPFrame) async throws -> VPFrame {
            let data = try outbound.serializedData()
            var length = UInt32(data.count).bigEndian
            try await send.writeAll(buf: withUnsafeBytes(of: &length) { Data($0) } + data)
            let prefix = try await recv.readExact(size: 4)
            let count = prefix.reduce(UInt32(0)) { ($0 << 8) | UInt32($1) }
            guard (1...8_388_608).contains(count) else { throw FixtureFailure.badFrame }
            return try VPFrame(serializedBytes: await recv.readExact(size: count))
        }
        let hello = try await exchange(.with { $0.hello = .with {
            $0.kind = .cli
            $0.version = VPProtocol.current
            $0.schemaFingerprint = VPProtocol.schemaFingerprint
        } })
        try require(hello.hello.schemaFingerprint == VPProtocol.schemaFingerprint, "authenticated VP Hello")
        let result = try await exchange(.with { $0.request = .with {
            $0.id = 1; $0.op = op.rawValue; $0.payload = payload
        } })
        try require(result.response.error.code == VPErrorCode.notAuthorized, "deny-by-default VP allowlist")
        try? connection.close(errorCode: 0, reason: Data())
        try await endpoint.close()
    }
}
