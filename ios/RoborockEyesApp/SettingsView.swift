import SwiftUI

struct SettingsView: View {
    @EnvironmentObject var assistant: AssistantController
    @Environment(\.dismiss) private var dismiss
    var body: some View { NavigationStack { Form { Section("Backend") { TextField("URL", text: $assistant.backendURL).textInputAutocapitalization(.never).keyboardType(.URL); Toggle("TTS del backend", isOn: $assistant.useBackendTTS) } Section("Voz") { TextField("Idioma STT", text: $assistant.sttLanguage) } Section { Text("La URL debe ser accesible desde la red local del iPhone.").font(.footnote) } }.navigationTitle("Ajustes").toolbar { Button("Hecho") { dismiss() } } } }
}
