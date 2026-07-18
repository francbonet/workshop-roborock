import Foundation

enum APIError: LocalizedError { case invalidURL, server(String)
    var errorDescription: String? { switch self { case .invalidURL: return "URL del backend inválida"; case .server(let message): return message } }
}

struct APIClient {
    let baseURL: String
    private var root: URL? { URL(string: baseURL.trimmingCharacters(in: CharacterSet(charactersIn: "/"))) }

    func solve(order: String, language: String) async throws -> SolveResponse {
        guard let url = root?.appendingPathComponent("solve") else { throw APIError.invalidURL }
        var request = URLRequest(url: url); request.httpMethod = "POST"; request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONEncoder().encode(SolveRequest(order: order, lang: language, agent: "Frankie"))
        let (data, response) = try await URLSession.shared.data(for: request)
        let decoded = try JSONDecoder().decode(SolveResponse.self, from: data)
        guard ((response as? HTTPURLResponse)?.statusCode ?? 500) < 300, decoded.ok else { throw APIError.server(decoded.error ?? "El backend no responde") }
        return decoded
    }

    func tts(text: String) async throws -> Data {
        guard let url = root?.appendingPathComponent("tts") else { throw APIError.invalidURL }
        var request = URLRequest(url: url); request.httpMethod = "POST"; request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONSerialization.data(withJSONObject: ["text": text, "mood": "answer", "agent": "Frankie"])
        let (data, response) = try await URLSession.shared.data(for: request)
        guard ((response as? HTTPURLResponse)?.statusCode ?? 500) < 300 else { throw APIError.server("TTS del backend no disponible") }
        return data
    }
}
