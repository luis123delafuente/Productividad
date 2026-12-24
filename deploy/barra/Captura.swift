import AppKit

/// Ventana pequeña para apuntar una tarea sin salir del programa en el que se está.
final class Captura: NSPanel, NSTextFieldDelegate {
    private let campo = NSTextField()
    private let aviso = NSTextField(labelWithString: "")
    private let api: API
    private var guardando = false
    var alGuardar: () -> Void = {}

    static let ayuda = "Intro para guardar en la bandeja de entrada · Esc para salir"

    init(api: API) {
        self.api = api
        super.init(
            contentRect: NSRect(x: 0, y: 0, width: 520, height: 92),
            // No activa la app: al cerrarse, el teclado vuelve solo al programa de antes.
            styleMask: [.nonactivatingPanel, .titled, .fullSizeContentView], backing: .buffered, defer: false
        )
        titleVisibility = .hidden
        titlebarAppearsTransparent = true
        isMovableByWindowBackground = true
        isReleasedWhenClosed = false
        hidesOnDeactivate = false
        level = .floating
        collectionBehavior = [.canJoinAllSpaces, .fullScreenAuxiliary]
        for boton in [NSWindow.ButtonType.closeButton, .miniaturizeButton, .zoomButton] {
            standardWindowButton(boton)?.isHidden = true
        }

        campo.placeholderString = "¿Qué quieres apuntar?"
        campo.font = .systemFont(ofSize: 20)
        campo.isBordered = false
        campo.drawsBackground = false
        campo.focusRingType = .none
        campo.usesSingleLineMode = true
        campo.cell?.isScrollable = true
        campo.setAccessibilityLabel("Tarea")
        campo.delegate = self
        aviso.font = .systemFont(ofSize: 12)
        decir(Self.ayuda)

        let pila = NSStackView(views: [campo, aviso])
        pila.orientation = .vertical
        pila.alignment = .leading
        pila.spacing = 10
        pila.edgeInsets = NSEdgeInsets(top: 20, left: 20, bottom: 16, right: 20)
        contentView = pila
        campo.widthAnchor.constraint(equalTo: pila.widthAnchor, constant: -40).isActive = true
    }

    override var canBecomeKey: Bool { true }

    func mostrar() {
        decir(Self.ayuda)
        if let pantalla = NSScreen.main?.visibleFrame {
            setFrameOrigin(NSPoint(x: pantalla.midX - frame.width / 2, y: pantalla.minY + pantalla.height * 0.68))
        }
        makeKeyAndOrderFront(nil)
        makeFirstResponder(campo)
    }

    /// Al salir sin guardar, lo escrito se conserva para la próxima vez.
    override func cancelOperation(_ sender: Any?) { orderOut(nil) }

    override func resignKey() {
        super.resignKey()
        orderOut(nil)
    }

    func control(_ control: NSControl, textView: NSTextView, doCommandBy orden: Selector) -> Bool {
        switch orden {
        case #selector(NSResponder.insertNewline(_:)):
            guardar()
            return true
        case #selector(NSResponder.cancelOperation(_:)):
            cancelOperation(nil)
            return true
        default:
            return false
        }
    }

    private func guardar() {
        guard !guardando, let nombre = nombreLimpio(campo.stringValue) else { return }
        guardando = true
        decir("Guardando…")
        api.apuntar(nombre) { [weak self] resultado in
            guard let self else { return }
            guardando = false
            switch resultado {
            case .success:
                campo.stringValue = ""
                decir("Apuntada en la bandeja de entrada")
                alGuardar()
                DispatchQueue.main.asyncAfter(deadline: .now() + 0.7) { [weak self] in
                    // Si ya se está escribiendo otra, no se cierra.
                    if let self, campo.stringValue.isEmpty { orderOut(nil) }
                }
            case .failure(let fallo):
                decir(fallo.texto, error: true)
                if !isVisible { mostrar(); decir(fallo.texto, error: true) }
            }
        }
    }

    private func decir(_ texto: String, error: Bool = false) {
        aviso.stringValue = texto
        aviso.textColor = error ? .systemRed : .secondaryLabelColor
    }
}
