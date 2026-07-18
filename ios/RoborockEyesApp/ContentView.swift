import SwiftUI

struct ContentView: View {
    @EnvironmentObject var assistant: AssistantController
    var body: some View {
        ZStack {
            Color.black.ignoresSafeArea(); EyesView(state: assistant.state)
            VStack { HStack { VStack(alignment: .leading) { Text("FRANKIE").font(.caption.monospaced()).foregroundStyle(.cyan); Text(assistant.state.rawValue).font(.caption2.monospaced()).foregroundStyle(assistant.isListening ? .green : .red) }; Spacer(); Button { assistant.showingSettings = true } label: { Image(systemName: "gearshape").foregroundStyle(.cyan).padding() } }.padding(); Spacer(); Text(assistant.debug).font(.caption2.monospaced()).foregroundStyle(.cyan.opacity(0.7)).lineLimit(2).padding(.horizontal); Button(assistant.state == .stopped ? "Start" : "Stop") { if assistant.state == .stopped { Task { await assistant.start() } } else { assistant.stop() } }.buttonStyle(.borderedProminent).tint(.cyan).padding(.bottom, 28) }
        }.sheet(isPresented: $assistant.showingSettings) { SettingsView().environmentObject(assistant) }
    }
}
