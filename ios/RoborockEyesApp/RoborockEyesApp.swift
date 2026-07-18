import SwiftUI

@main
struct RoborockEyesApp: App {
    @StateObject private var controller = AssistantController()

    var body: some Scene {
        WindowGroup { ContentView().environmentObject(controller) }
    }
}
