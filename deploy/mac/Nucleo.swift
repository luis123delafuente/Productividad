import Foundation

/// Lo que la app de Mac necesita del servidor. Habla solo con la API local, igual que el servidor MCP.
struct TareaHoy: Decodable, Equatable {
    let name: String
    let status: String
    let blocked: Bool

    var hecha: Bool { status == "Terminado" }
}

struct Hoy: Decodable {
    let selected: [TareaHoy]

    var abiertas: [TareaHoy] { selected.filter { !$0.hecha } }

    var resumen: String {
        if selected.isEmpty { return "Nada elegido para Hoy" }
        return "Hoy: \(selected.count - abiertas.count) de \(selected.count) hechas"
    }
}

enum Fallo: Error, Equatable {
    case sinRespuesta
    case rechazada(Int)

    var texto: String {
        switch self {
        case .sinRespuesta: return "Productividad no responde. No se ha guardado."
        case .rechazada(let codigo): return "No se ha podido guardar (error \(codigo))."
        }
    }
}

struct API {
    var base = URL(string: ProcessInfo.processInfo.environment["PRODUCTIVIDAD_API_URL"] ?? "http://localhost:8000/api")!

    /// Página web de la app: la API sin el «/api» final.
    var web: URL { base.deletingLastPathComponent() }

    func hoy(_ fin: @escaping (Result<Hoy, Fallo>) -> Void) {
        pedir(URLRequest(url: base.appendingPathComponent("today"))) { resultado in
            fin(resultado.flatMap { datos in
                (try? JSONDecoder().decode(Hoy.self, from: datos)).map(Result.success) ?? .failure(.sinRespuesta)
            })
        }
    }

    /// Sin proyecto y sin entrar en Hoy: va a la bandeja de entrada.
    func apuntar(_ nombre: String, _ fin: @escaping (Result<Void, Fallo>) -> Void) {
        var peticion = URLRequest(url: base.appendingPathComponent("tasks"))
        peticion.httpMethod = "POST"
        peticion.setValue("application/json", forHTTPHeaderField: "Content-Type")
        peticion.httpBody = try? JSONEncoder().encode(["name": nombre])
        pedir(peticion) { fin($0.map { _ in }) }
    }

    private func pedir(_ peticion: URLRequest, _ fin: @escaping (Result<Data, Fallo>) -> Void) {
        var peticion = peticion
        peticion.timeoutInterval = 5
        peticion.cachePolicy = .reloadIgnoringLocalCacheData
        URLSession.shared.dataTask(with: peticion) { datos, respuesta, _ in
            let codigo = (respuesta as? HTTPURLResponse)?.statusCode
            DispatchQueue.main.async {
                guard let codigo, let datos else { return fin(.failure(.sinRespuesta)) }
                fin((200..<300).contains(codigo) ? .success(datos) : .failure(.rechazada(codigo)))
            }
        }.resume()
    }
}

/// Si la dirección es de la propia app. Lo demás (enlaces, el permiso de Google) se abre en el navegador:
/// Google no deja dar permiso desde una ventana incrustada, y el servidor recibe la respuesta igual.
func esDeLaApp(_ url: URL, _ web: URL) -> Bool {
    url.scheme == web.scheme && url.host == web.host && url.port == web.port
}

/// nil si no hay nada que apuntar.
func nombreLimpio(_ texto: String) -> String? {
    let limpio = texto.split(whereSeparator: \.isWhitespace).joined(separator: " ")
    return limpio.isEmpty ? nil : limpio
}

func recortado(_ texto: String, _ maximo: Int = 60) -> String {
    texto.count <= maximo ? texto : texto.prefix(maximo - 1).trimmingCharacters(in: .whitespaces) + "…"
}
