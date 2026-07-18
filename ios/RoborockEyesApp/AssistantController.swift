import Foundation
import Combine
import SwiftUI

@MainActor
final class AssistantController: ObservableObject {
    @Published var state: AssistantState = .stopped
    @Published var transcript = ""
    @Published var debug = ""
    @Published var isListening = false
    @Published var showingSettings = false
    @Published var lastError: String?
    @AppStorage("backendURL") var backendURL = "http://192.168.1.33:3000"
    @AppStorage("sttLanguage") var sttLanguage = "es-ES"
    @AppStorage("useBackendTTS") var useBackendTTS = true
    private let speech = SpeechManager()
    private let tts = TTSPlayer()
    private var cancellables = Set<AnyCancellable>()
    private var waitingForCommand = false
    private var shouldRun = false
    private let wakeWords = ["frankie", "franki", "franky"]

    init() {
        speech.onFinalTranscript = { [weak self] value in Task { @MainActor in self?.heard(value) } }
        speech.$isListening.receive(on: RunLoop.main).assign(to: &$isListening)
    }
    func start() async {
        guard await speech.requestPermissions() else { fail("Faltan permisos de micrófono o Speech Recognition"); return }
        do { shouldRun = true; try speech.start(language: sttLanguage); state = .idle; debug = "Wake word activa" } catch { fail(error.localizedDescription) }
    }
    func stop() { shouldRun = false; speech.stop(); tts.stop(); waitingForCommand = false; state = .stopped; debug = "Detenido" }
    private func heard(_ value: String) {
        transcript = value; debug = "Oído: \(value)"; let lower = value.lowercased()
        if waitingForCommand { sendOrder(value); return }
        guard let wake = wakeWords.first(where: { lower.contains($0) }) else { return }
        let remainder = lower.components(separatedBy: wake).dropFirst().joined().trimmingCharacters(in: .whitespacesAndNewlines.union(.punctuationCharacters))
        if !remainder.isEmpty { sendOrder(remainder); return }
        waitingForCommand = true; state = .waking; say("¿Qué? Estoy escuchando.")
    }
    private func sendOrder(_ order: String) {
        waitingForCommand = false; speech.stop(); state = .thinking
        Task {
            do { let result = try await APIClient(baseURL: backendURL).solve(order: order, language: sttLanguage); guard let answer = result.result else { throw APIError.server(result.error ?? "Sin respuesta") }; debug = "Tool: \(answer.tool?.name ?? "ninguna")"; say(answer.voice) }
            catch { fail(error.localizedDescription); say("Buf, algo se ha roto. Prueba otra vez.") }
        }
    }
    private func say(_ text: String) {
        state = .speaking
        let done = { [weak self] in Task { @MainActor in guard let self else { return }; guard self.shouldRun else { return }; self.state = .idle; try? self.speech.start(language: self.sttLanguage) } }
        if useBackendTTS { Task { do { try tts.speakBackend(await APIClient(baseURL: backendURL).tts(text: text), completion: done) } catch { tts.speakLocal(text, completion: done) } } }
        else { tts.speakLocal(text, completion: done) }
    }
    private func fail(_ message: String) { lastError = message; debug = message; state = .errorSpeaking }
}
