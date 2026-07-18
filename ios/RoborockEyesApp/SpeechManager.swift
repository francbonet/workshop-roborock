import Foundation
import Speech
import AVFoundation

final class SpeechManager: NSObject, ObservableObject {
    @Published private(set) var isListening = false
    var onFinalTranscript: ((String) -> Void)?
    private let audioEngine = AVAudioEngine()
    private var request: SFSpeechAudioBufferRecognitionRequest?
    private var task: SFSpeechRecognitionTask?
    private var recognizer: SFSpeechRecognizer?

    func requestPermissions() async -> Bool {
        let speech = await withCheckedContinuation { continuation in SFSpeechRecognizer.requestAuthorization { continuation.resume(returning: $0 == .authorized) } }
        let microphone = await withCheckedContinuation { continuation in
            AVAudioSession.sharedInstance().requestRecordPermission { continuation.resume(returning: $0) }
        }
        return speech && microphone
    }

    func start(language: String) throws {
        stop(); recognizer = SFSpeechRecognizer(locale: Locale(identifier: language))
        guard let recognizer, recognizer.isAvailable else { throw APIError.server("Reconocimiento de voz no disponible") }
        let request = SFSpeechAudioBufferRecognitionRequest(); request.shouldReportPartialResults = false; request.requiresOnDeviceRecognition = false; self.request = request
        let session = AVAudioSession.sharedInstance(); try session.setCategory(.record, mode: .measurement, options: [.duckOthers]); try session.setActive(true, options: .notifyOthersOnDeactivation)
        let input = audioEngine.inputNode; input.removeTap(onBus: 0); input.installTap(onBus: 0, bufferSize: 1024, format: input.outputFormat(forBus: 0)) { [weak self] buffer, _ in self?.request?.append(buffer) }
        audioEngine.prepare(); try audioEngine.start(); isListening = true
        task = recognizer.recognitionTask(with: request) { [weak self] result, error in
            guard let self else { return }
            if let text = result?.bestTranscription.formattedString, result?.isFinal == true { self.onFinalTranscript?(text) }
            if error != nil { self.isListening = false }
        }
    }

    func stop() { task?.cancel(); task = nil; request?.endAudio(); request = nil; if audioEngine.isRunning { audioEngine.stop() }; audioEngine.inputNode.removeTap(onBus: 0); isListening = false }
}
