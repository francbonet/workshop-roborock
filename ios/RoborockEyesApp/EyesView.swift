import SwiftUI

struct EyesView: View {
    let state: AssistantState
    private var color: Color { state == .errorSpeaking ? .red : state == .listenCommand || state == .waking ? .yellow : .cyan }
    var body: some View {
        GeometryReader { geo in
            HStack(spacing: geo.size.width * 0.13) {
                eye.frame(width: geo.size.width * 0.28, height: geo.size.height * 0.26)
                eye.frame(width: geo.size.width * 0.28, height: geo.size.height * 0.26)
            }.frame(maxWidth: .infinity, maxHeight: .infinity)
        }.modifier(EyesAnimator(state: state))
    }
    private var eye: some View { Capsule().fill(color).overlay(Capsule().stroke(Color.white.opacity(0.25), lineWidth: 2)).shadow(color: color, radius: 24).padding(12) }
}
