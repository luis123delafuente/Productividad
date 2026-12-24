// Pruebas de la barra contra un backend de prueba. Uso: ver README §5.5. Nunca contra localhost:8000.
import AppKit

var fallos = 0
func comprobar(_ que: String, _ bien: Bool) {
    print(bien ? "OK   " : "MAL  ", que)
    if !bien { fallos += 1 }
}
func esperar<T>(_ llamada: (@escaping (T) -> Void) -> Void) -> T {
    var valor: T?
    llamada { valor = $0 }
    while valor == nil { RunLoop.main.run(until: Date().addingTimeInterval(0.02)) }
    return valor!
}
func esperar(hasta condicion: () -> Bool) -> Bool {
    let limite = Date().addingTimeInterval(5)
    while !condicion(), Date() < limite { RunLoop.main.run(until: Date().addingTimeInterval(0.02)) }
    return condicion()
}

let api = API()
precondition(api.base.port != 8000, "Las pruebas no usan la app real")

comprobar("limpia espacios y saltos de línea", nombreLimpio("  comprar \n pan ") == "comprar pan")
comprobar("vacío no se apunta", nombreLimpio(" \n ") == nil)
comprobar("recorta nombres largos", recortado(String(repeating: "a", count: 90)).count == 60)

let antes = try! esperar { api.hoy($0) }.get()
comprobar("lee las tareas de Hoy", !antes.selected.isEmpty && antes.abiertas.count <= antes.selected.count)
comprobar("sin app, avisa", { if case .failure(.sinRespuesta) = esperar({ API(base: URL(string: "http://127.0.0.1:1/api")!).hoy($0) }) { return true }; return false }())

func pendientes() -> [String: [[String: Any]]] {
    let datos = try! Data(contentsOf: api.base.appendingPathComponent("tasks/pending"))
    return try! JSONSerialization.jsonObject(with: datos) as! [String: [[String: Any]]]
}
func enBandeja(_ nombre: String) -> Int { pendientes()["bandeja"]!.filter { $0["name"] as? String == nombre }.count }

// La ventana de verdad, escribiendo y pulsando Intro.
NSApplication.shared.setActivationPolicy(.accessory)
func campo(_ ventana: Captura) -> NSTextField {
    (ventana.contentView as! NSStackView).arrangedSubviews[0] as! NSTextField
}
func aviso(_ ventana: Captura) -> String {
    ((ventana.contentView as! NSStackView).arrangedSubviews[1] as! NSTextField).stringValue
}
func intro(_ ventana: Captura) {
    _ = ventana.control(campo(ventana), textView: NSTextView(), doCommandBy: #selector(NSResponder.insertNewline(_:)))
}
let ventana = Captura(api: api)
let previas = enBandeja("Llamar a «Ñandú» & Cía")  // de una pasada anterior sobre la misma demo
campo(ventana).stringValue = "  Llamar a «Ñandú» & Cía  "
intro(ventana)
intro(ventana)  // dos Intros seguidos no la apuntan dos veces
comprobar("vacía el campo al guardar", esperar { campo(ventana).stringValue.isEmpty })
comprobar("queda una sola vez en la bandeja", enBandeja("Llamar a «Ñandú» & Cía") == previas + 1)
comprobar("no entra en Hoy", try! esperar { api.hoy($0) }.get().selected == antes.selected)
comprobar("lo confirma", aviso(ventana).contains("bandeja"))

let rota = Captura(api: API(base: URL(string: "http://127.0.0.1:1/api")!))
campo(rota).stringValue = "No perder esto"
intro(rota)
comprobar("si falla, avisa", esperar { aviso(rota).contains("no responde") })
comprobar("si falla, no pierde lo escrito", campo(rota).stringValue == "No perder esto")
rota.cancelOperation(nil)
comprobar("Esc cierra y conserva lo escrito", !rota.isVisible && campo(rota).stringValue == "No perder esto")

// Con una carpeta como argumento, deja una imagen de la ventana en claro y otra en oscuro.
if CommandLine.arguments.count > 1 {
    campo(ventana).stringValue = "Pedir el presupuesto del catálogo"
    for (nombre, aspecto) in [("claro", NSAppearance.Name.aqua), ("oscuro", .darkAqua)] {
        ventana.appearance = NSAppearance(named: aspecto)
        let marco = ventana.contentView!.superview!  // incluye el fondo de la ventana
        marco.layoutSubtreeIfNeeded()
        let imagen = marco.bitmapImageRepForCachingDisplay(in: marco.bounds)!
        marco.cacheDisplay(in: marco.bounds, to: imagen)
        let destino = URL(fileURLWithPath: CommandLine.arguments[1]).appendingPathComponent("captura-\(nombre).png")
        try! imagen.representation(using: .png, properties: [:])!.write(to: destino)
    }
}
print("\(fallos) fallos")
exit(fallos == 0 ? 0 : 1)
