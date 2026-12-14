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
    @ViewState<Bool> private var connecting = false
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
            _room = ViewState(wrappedValue: config.studioCode ?? config.room)
            _paired = ViewState(wrappedValue: config.token.isEmpty)
            _saved = ViewState(wrappedValue: config.studioCode != nil)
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
            VStack(alignment: .leading, spacing: 10) {
                Text("Studio code").font(.subheadline).foregroundStyle(.secondary)
                TextField("000000", text: $room)
                    .font(.system(.largeTitle, design: .monospaced, weight: .bold))
                    .tracking(5).keyboardType(.numberPad)
                    .textInputAutocapitalization(.never).autocorrectionDisabled()
                    .accessibilityLabel("Six digit studio code")
                Text("Get this code from your director.").font(.caption).foregroundStyle(.secondary)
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
                Text("Studio found · Start broadcast to send a join request")
                    .font(.caption).foregroundStyle(.secondary).multilineTextAlignment(.center)
            } else {
                Button(action: saveStudio) {
                    HStack {
                        Text(connecting ? "Connecting…" : "Join studio")
                        Spacer()
                        Image(systemName: "arrow.right")
                    }
                    .font(.headline).foregroundStyle(background)
                    .padding(20).frame(maxWidth: .infinity)
                    .background(accent, in: RoundedRectangle(cornerRadius: 18))
                }
                .disabled(connecting || name.trimmingCharacters(in: .whitespaces).isEmpty || room.count != 6)
                .opacity(connecting || name.trimmingCharacters(in: .whitespaces).isEmpty || room.count != 6 ? 0.45 : 1)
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
                    Text("Enter the studio code. This build uses its configured connection server. The local test server is only reachable on the test network; a deployed server supports other networks.")
                    Text("The app retries temporary network failures while the system broadcast remains active. Your director may need to review the feed again.")
                }
                Section("Test build") {
                    Text("Screen and supported game audio. Quality adapts to network conditions. Face camera is not included.")
                }
            }
            .navigationTitle("Quick help").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { showHelp = false } } }
        }.tint(accent)
    }

    private func refreshSavedState() {
        error = nil
        guard let stored = try? Connection.load() else { saved = false; return }
        saved = stored.studioCode == room && stored.name == name && stored.audio == audio
    }
    private func saveStudio() {
        guard !connecting else {return}
        connecting=true;error=nil
        let requestedCode=room, requestedName=name, requestedAudio=audio
        Task { @MainActor in
            defer { connecting=false }
            do {
                let config=try await Connection.resolve(code:requestedCode,name:requestedName,audio:requestedAudio)
                guard room==requestedCode,name==requestedName,audio==requestedAudio else {return}
                try config.save();saved=true
            } catch { saved=false;self.error=error.localizedDescription }
        }
    }
}
