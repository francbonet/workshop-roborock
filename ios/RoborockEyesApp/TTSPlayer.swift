import Foundation
import AVFoundation

final class TTSPlayer: NSObject, AVAudioPlayerDelegate {
    private let local = AVSpeechSynthesizer()
    private var remote: AVAudioPlayer?
    private var completion: (() -> Void)?

    func speakLocal(_ text: String, completion: @escaping () -> Void) {
        self.completion = completion
        let utterance = AVSpeechUtterance(string: text); utterance.voice = AVSpeechSynthesisVoice(language: "es-ES"); utterance.rate = 0.48
        local.delegate = self; local.speak(utterance)
    }
    func speakBackend(_ data: Data, completion: @escaping () -> Void) throws {
        self.completion = completion; remote = try AVAudioPlayer(data: data); remote?.delegate = self; remote?.prepareToPlay(); remote?.play()
    }
    func stop() { local.stopSpeaking(at: .immediate); remote?.stop(); completion = nil }
    func speechSynthesizer(_ synthesizer: AVSpeechSynthesizer, didFinish utterance: AVSpeechUtterance) { finish() }
    func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) { finish() }
    private func finish() { let action = completion; completion = nil; action?() }
}
