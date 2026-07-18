import SwiftUI

struct EyesAnimator: ViewModifier {
    let state: AssistantState
    @State private var pulse = false
    func body(content: Content) -> some View {
        content.scaleEffect(pulse && state == .listening ? 1.06 : 1).animation(.easeInOut(duration: state == .speaking ? 0.16 : 0.7).repeatForever(autoreverses: true), value: pulse).onAppear { pulse = true }
    }
}
