import SwiftUI
import ReplayKit

// Keep the property-wrapper implementation available on iOS 16+.
private typealias ViewState<Value> = SwiftUI.State<Value>

@main struct ProCastApp: App {
    var body: some Scene { WindowGroup { JoinView().preferredColorScheme(.dark) } }
}

struct BroadcastButton: UIViewRepresentable {
    func makeUIView(context: Context) -> RPSystemBroadcastPickerView {
        let picker = RPSystemBroadcastPickerView(frame: CGRect(x: 0, y: 0, width: 56, height: 56))
        picker.preferredExtension = (Bundle.main.bundleIdentifier ?? "") + ".broadcast"
        picker.showsMicrophoneButton = false
        picker.tintColor = .white
        picker.accessibilityLabel = "Open screen broadcast controls"
        return picker
    }
    func updateUIView(_ uiView: RPSystemBroadcastPickerView, context: Context) {}
}

struct JoinView: View {
    private let accent = Color(red: 0.76, green: 0.96, blue: 0.31)
    private let background = Color(red: 0.045, green: 0.06, blue: 0.09)
    @ViewState<String> private var invite = ""
    @ViewState<String> private var name = "iPhone Player"
    @ViewState<Bool> private var audio = true
    @ViewState<Bool> private var saved = false
    @ViewState<String?> private var error = nil
    @ViewState<String> private var room = ""
    @ViewState<Bool> private var paired = false
    @ViewState<Bool> private var showHelp = false

    init() {
        if let config = try? Connection.load() {
            _invite = ViewState(wrappedValue: config.inviteURL)
            _name = ViewState(wrappedValue: config.name)
            _audio = ViewState(wrappedValue: config.audio)
            _room = ViewState(wrappedValue: config.room)
            _paired = ViewState(wrappedValue: config.token.isEmpty)
            _saved = ViewState(wrappedValue: true)
        }
    }

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 26) {
                header
                VStack(alignment: .leading, spacing: 10) {
                    Text("Your game.\nDirector’s screen.")
                        .font(.system(.largeTitle, design: .rounded, weight: .bold))
                        .fixedSize(horizontal: false, vertical: true)
                    Text("Join your studio. Share your gameplay.")
                        .font(.subheadline).foregroundStyle(.secondary)
                }
                connectionCard
                playerCard
                if let error = error {
                    Label(error, systemImage: "exclamationmark.circle.fill")
                        .font(.subheadline).foregroundStyle(.orange)
                        .fixedSize(horizontal: false, vertical: true)
                        .accessibilityLabel("Connection setup error: " + error)
                }
                actionArea
                HStack(alignment: .top, spacing: 8) {
                    Image(systemName: "rectangle.on.rectangle")
                    Text("Your whole screen can be shared. Hide private notifications before starting.")
                        .fixedSize(horizontal: false, vertical: true)
                }
                .font(.caption).foregroundStyle(.secondary)
            }
            .padding(24).frame(maxWidth: 560).frame(maxWidth: .infinity)
        }
        .background(background.ignoresSafeArea())
        .tint(accent)
        .scrollDismissesKeyboard(.interactively)
        .onChange(of: room) { _ in refreshSavedState() }
        .onChange(of: invite) { _ in refreshSavedState() }
        .onChange(of: name) { _ in refreshSavedState() }
        .onChange(of: audio) { _ in refreshSavedState() }
        .onOpenURL { url in
            paired = false; invite = url.absoluteString; saved = false; error = nil
        }
        .sheet(isPresented: $showHelp) { help }
    }

    private var header: some View {
        HStack {
            HStack(spacing: 10) {
                Image(systemName: "dot.radiowaves.left.and.right")
                    .font(.title3.bold()).foregroundStyle(accent)
                    .frame(width: 42, height: 42)
                    .background(accent.opacity(0.1), in: RoundedRectangle(cornerRadius: 13))
                Text("ProCast").font(.title2.bold())
            }
            Spacer()
            Button { showHelp = true } label: {
                Image(systemName: "questionmark.circle").font(.title3)
                    .foregroundStyle(.secondary).frame(width: 44, height: 44)
            }.accessibilityLabel("Help and broadcast details")
        }
    }

    private var connectionCard: some View {
        VStack(alignment: .leading, spacing: 20) {
            HStack {
                Label("STUDIO", systemImage: "antenna.radiowaves.left.and.right")
                    .font(.caption.weight(.semibold)).foregroundStyle(.secondary)
                Spacer()
                Text(saved ? "SAVED" : "SETUP")
                    .font(.caption2.bold()).tracking(1)
                    .foregroundStyle(saved ? accent : .secondary)
                    .padding(.horizontal, 10).padding(.vertical, 6)
                    .background(Color.white.opacity(0.06), in: Capsule())
            }
            if paired {
                VStack(alignment: .leading, spacing: 8) {
                    Text("Room code").font(.subheadline).foregroundStyle(.secondary)
                    TextField("000000", text: $room)
                        .font(.system(.largeTitle, design: .monospaced, weight: .bold))
                        .tracking(5).keyboardType(.numberPad)
                        .textInputAutocapitalization(.never).autocorrectionDisabled()
                        .accessibilityLabel("Six digit room code")
                    HStack {
                        Label("Studio remembered", systemImage: "checkmark.shield")
                            .font(.caption).foregroundStyle(.secondary)
                        Spacer()
                        Button("Change") { paired = false; saved = false; error = nil }
                            .font(.caption.weight(.semibold)).frame(minHeight: 44)
                            .accessibilityLabel("Change paired studio")
                    }
                }
            } else {
                VStack(alignment: .leading, spacing: 12) {
                    Text("Connect your studio").font(.title3.bold())
                    Text("Paste your director’s invite once.")
                        .font(.subheadline).foregroundStyle(.secondary)
                    TextField("Studio invite", text: $invite, axis: .vertical)
                        .lineLimit(2...3).font(.callout)
                        .textInputAutocapitalization(.never).autocorrectionDisabled()
                        .padding(14)
                        .background(Color.black.opacity(0.2), in: RoundedRectangle(cornerRadius: 12))
                        .accessibilityLabel("Private studio invite")
                }
            }
        }.padding(20).background(cardBackground)
    }

    private var playerCard: some View {
        VStack(spacing: 16) {
            HStack(spacing: 14) {
                Image(systemName: "person.crop.circle").font(.title2).foregroundStyle(.secondary)
                VStack(alignment: .leading, spacing: 5) {
                    Text("PLAYER NAME").font(.caption2.weight(.semibold)).foregroundStyle(.secondary)
                    TextField("Your name", text: $name)
                        .font(.body.weight(.medium)).textInputAutocapitalization(.never)
                        .autocorrectionDisabled().accessibilityLabel("Player display name")
                }
            }
            Divider().overlay(Color.white.opacity(0.04))
            Toggle(isOn: $audio) {
                Label("Game audio", systemImage: audio ? "speaker.wave.2" : "speaker.slash")
                    .font(.subheadline.weight(.medium))
            }.accessibilityHint("Include supported game sound. Microphone is not shared.")
        }.padding(20).background(cardBackground)
    }

    private var actionArea: some View {
        VStack(spacing: 12) {
            if saved {
                HStack(spacing: 16) {
                    VStack(alignment: .leading, spacing: 5) {
                        Text("Start broadcast").font(.headline)
                        Text("Tap the record button →")
                            .font(.caption).foregroundStyle(.secondary)
                    }
                    Spacer(minLength: 0)
                    BroadcastButton().frame(width: 56, height: 56)
                        .background(accent.opacity(0.18), in: Circle())
                }
                .padding(18)
                .background(RoundedRectangle(cornerRadius: 22).fill(accent.opacity(0.08)))
                .overlay(RoundedRectangle(cornerRadius: 22).stroke(accent.opacity(0.4), lineWidth: 1))
                Text("Ready to start · Feed approval happens in your studio")
                    .font(.caption).foregroundStyle(.secondary).multilineTextAlignment(.center)
            } else {
                Button(action: saveStudio) {
                    HStack {
                        Text(paired ? "Save room" : "Connect studio")
                        Spacer()
                        Image(systemName: "arrow.right")
                    }
                    .font(.headline).foregroundStyle(background)
                    .padding(20).frame(maxWidth: .infinity)
                    .background(accent, in: RoundedRectangle(cornerRadius: 18))
                }
                .disabled(name.trimmingCharacters(in: .whitespaces).isEmpty || invite.isEmpty)
                .opacity(name.trimmingCharacters(in: .whitespaces).isEmpty || invite.isEmpty ? 0.45 : 1)
            }
        }
    }

    private var cardBackground: some View {
        RoundedRectangle(cornerRadius: 22).fill(Color.white.opacity(0.045))
            .overlay(RoundedRectangle(cornerRadius: 22).stroke(Color.white.opacity(0.07), lineWidth: 1))
    }

    private var help: some View {
        NavigationStack {
            List {
                Section("Start sharing") {
                    Label("Save your studio, then tap the record button.", systemImage: "1.circle")
                    Label("Choose ProCast Broadcast and confirm Start Broadcast.", systemImage: "2.circle")
                    Label("Open your game. Your director reviews the feed.", systemImage: "3.circle")
                }
                Section("Privacy") {
                    Text("Other apps and notifications may appear in the broadcast. Use Do Not Disturb. Microphone audio is not sent.")
                    Text("Stop from the iPhone recording indicator or Control Center.")
                }
                Section("Connection") {
                    Text("For this local test, use the same Wi-Fi as your studio. Saved means your invite is stored, not that the feed is connected.")
                    Text("The app retries temporary network failures while the system broadcast remains active. Your director may need to review the feed again.")
                }
                Section("Test build") {
                    Text("Screen and supported game audio, up to 720p12. Face camera is not included. Real network recovery testing is pending.")
                }
            }
            .navigationTitle("Quick help").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { showHelp = false } } }
        }.tint(accent)
    }

    private func draft() throws -> Connection {
        var config = try Connection.parse(invite, name: name, audio: audio)
        if paired {
            guard room.range(of: "^[0-9]{6}$", options: .regularExpression) != nil else {
                throw Connection.failure("Enter a six-digit room code.")
            }
            config.room = room
        }
        return config
    }
    private func refreshSavedState() {
        error = nil
        guard let config = try? draft(), let stored = try? Connection.load() else { saved = false; return }
        saved = config.inviteURL == stored.inviteURL && config.name == stored.name && config.audio == stored.audio
    }
    private func saveStudio() {
        do {
            let config = try draft()
            try config.save()
            invite = config.inviteURL; room = config.room; paired = config.token.isEmpty
            saved = true; error = nil
        } catch { saved = false; self.error = error.localizedDescription }
    }
}
