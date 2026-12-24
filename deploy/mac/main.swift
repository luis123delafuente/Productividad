import AppKit
import Carbon.HIToolbox
import ServiceManagement
import WebKit

/// La app: ventana propia, icono en la barra de menús con lo de Hoy y ⌃⌥N para apuntar desde cualquier programa.
final class Productividad: NSObject, NSApplicationDelegate, NSMenuDelegate, NSMenuItemValidation {
    private let api = API()
    private lazy var captura = Captura(api: api)
    private lazy var ventana = Ventana(web: api.web)
    private let icono = NSStatusBar.system.statusItem(withLength: NSStatusItem.variableLength)
    private let menu = NSMenu()
    private var hoy: Result<Hoy, Fallo>?
    private var atajo: EventHotKeyRef?
    private var atajoLibre = true

    func applicationDidFinishLaunching(_ notification: Notification) {
        icono.button?.image = NSImage(systemSymbolName: "checklist", accessibilityDescription: "Productividad")
        icono.button?.imagePosition = .imageLeading
        menu.delegate = self
        icono.menu = menu
        NSApp.mainMenu = menuPrincipal()
        captura.alGuardar = { [weak self] in
            self?.actualizar()
            self?.ventana.refrescar()
        }
        registrarAtajo()
        pintar()
        actualizar()
        let reloj = Timer.scheduledTimer(withTimeInterval: 300, repeats: true) { [weak self] _ in self?.actualizar() }
        reloj.tolerance = 60
        if CommandLine.arguments.contains("--apuntar") {
            apuntar()
        } else if !Self.abiertaAlIniciarSesion() {
            abrir()
        }
    }

    /// Pulsar el icono del Dock, o abrirla otra vez, trae la ventana.
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        abrir()
        return false
    }

    /// Cerrar la ventana no la cierra: siguen el icono de la barra y el atajo.
    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { false }

    /// Al iniciar sesión arranca sin abrir la ventana.
    private static func abiertaAlIniciarSesion() -> Bool {
        guard let evento = NSAppleEventManager.shared().currentAppleEvent, evento.eventID == AEEventID(kAEOpenApplication)
        else { return false }
        return evento.paramDescriptor(forKeyword: AEKeyword(keyAEPropData))?.enumCodeValue == OSType(keyAELaunchedAsLogInItem)
    }

    func menuWillOpen(_ menu: NSMenu) { actualizar() }

    private func actualizar() {
        api.hoy { [weak self] resultado in
            self?.hoy = resultado
            self?.pintar()
        }
    }

    private func pintar() {
        menu.removeAllItems()
        switch hoy {
        case .success(let hoy):
            icono.button?.title = hoy.abiertas.isEmpty ? "" : " \(hoy.abiertas.count)"
            texto(hoy.resumen)
            for tarea in hoy.abiertas {
                let fila = accion("  " + recortado(tarea.name), #selector(abrirHoy))
                fila.toolTip = tarea.blocked ? "\(tarea.name) (bloqueada)" : tarea.name
                if tarea.blocked { fila.image = NSImage(systemSymbolName: "hourglass", accessibilityDescription: "Bloqueada") }
            }
        case .failure:
            icono.button?.title = ""
            texto("Productividad no responde")
        case nil:
            texto("Cargando…")
        }
        menu.addItem(.separator())
        let nueva = accion("Apuntar una tarea…", #selector(apuntar))
        if atajoLibre {
            nueva.keyEquivalent = "n"
            nueva.keyEquivalentModifierMask = [.control, .option]
        } else {
            texto("⌃⌥N lo está usando otro programa")
        }
        accion("Abrir Productividad", #selector(abrir))
        menu.addItem(.separator())
        accion("Abrir al iniciar sesión", #selector(cambiarInicio))
        accion("Salir", #selector(salir))
    }

    private func texto(_ titulo: String) {
        let fila = NSMenuItem(title: titulo, action: nil, keyEquivalent: "")
        fila.isEnabled = false
        menu.addItem(fila)
    }

    @discardableResult
    private func accion(_ titulo: String, _ que: Selector) -> NSMenuItem {
        let fila = NSMenuItem(title: titulo, action: que, keyEquivalent: "")
        fila.target = self
        menu.addItem(fila)
        return fila
    }

    @objc private func apuntar() { captura.mostrar() }
    @objc private func salir() { NSApp.terminate(nil) }

    @objc private func abrir() { ventana.mostrar() }
    @objc private func abrirHoy() { ir("/") }
    @objc private func irA(_ fila: NSMenuItem) { ir(fila.representedObject as! String) }

    private func ir(_ ruta: String) {
        ventana.mostrar()
        ventana.ir(ruta)
    }

    func validateMenuItem(_ fila: NSMenuItem) -> Bool {
        if fila.action == #selector(cambiarInicio) { fila.state = SMAppService.mainApp.status == .enabled ? .on : .off }
        return fila.action != nil
    }

    @objc private func cambiarInicio() {
        do {
            if SMAppService.mainApp.status == .enabled {
                try SMAppService.mainApp.unregister()
            } else {
                try SMAppService.mainApp.register()
            }
        } catch {
            NSLog("Inicio de sesión: \(error)")
            SMAppService.openSystemSettingsLoginItems()
        }
        pintar()
    }

    /// RegisterEventHotKey no pide permiso de accesibilidad ni ve lo que se teclea.
    private func registrarAtajo() {
        var tipo = EventTypeSpec(eventClass: OSType(kEventClassKeyboard), eventKind: UInt32(kEventHotKeyPressed))
        InstallEventHandler(GetApplicationEventTarget(), { _, _, contexto in
            Unmanaged<Productividad>.fromOpaque(contexto!).takeUnretainedValue().apuntar()
            return noErr
        }, 1, &tipo, Unmanaged.passUnretained(self).toOpaque(), nil)
        let id = EventHotKeyID(signature: OSType(0x5052_4F44), id: 1)
        let estado = RegisterEventHotKey(
            UInt32(kVK_ANSI_N), UInt32(controlKey | optionKey), id, GetApplicationEventTarget(), 0, &atajo)
        atajoLibre = estado == noErr
        NSLog("Atajo ⌃⌥N: \(atajoLibre ? "registrado" : "ocupado (\(estado))")")
    }

    private func menuPrincipal() -> NSMenu {
        let principal = NSMenu()
        @discardableResult
        func menu(_ titulo: String, _ filas: [NSMenuItem]) -> NSMenu {
            let hijo = NSMenu(title: titulo)
            filas.forEach(hijo.addItem)
            let fila = NSMenuItem(title: titulo, action: nil, keyEquivalent: "")
            fila.submenu = hijo
            principal.addItem(fila)
            return hijo
        }
        /// Sin destino: la recibe la ventana o el campo que esté activo.
        func fila(_ titulo: String, _ que: Selector, _ tecla: String = "", _ mas: NSEvent.ModifierFlags = []) -> NSMenuItem {
            let nueva = NSMenuItem(title: titulo, action: que, keyEquivalent: tecla)
            nueva.keyEquivalentModifierMask = mas.union(.command)
            return nueva
        }
        func propia(_ titulo: String, _ que: Selector, _ tecla: String = "") -> NSMenuItem {
            let nueva = fila(titulo, que, tecla)
            nueva.target = self
            return nueva
        }
        func pantalla(_ titulo: String, _ ruta: String, _ tecla: String) -> NSMenuItem {
            let nueva = propia(titulo, #selector(irA), tecla)
            nueva.representedObject = ruta
            return nueva
        }

        menu("Productividad", [
            fila("Acerca de Productividad", #selector(NSApplication.orderFrontStandardAboutPanel(_:))),
            .separator(),
            pantalla("Ajustes…", "/ajustes", ","),
            propia("Abrir al iniciar sesión", #selector(cambiarInicio)),
            .separator(),
            fila("Ocultar Productividad", #selector(NSApplication.hide(_:)), "h"),
            fila("Ocultar otros", #selector(NSApplication.hideOtherApplications(_:)), "h", .option),
            .separator(),
            fila("Salir de Productividad", #selector(NSApplication.terminate(_:)), "q"),
        ])
        menu("Archivo", [
            propia("Apuntar una tarea…", #selector(apuntar), "n"),
            .separator(),
            fila("Cerrar ventana", #selector(NSWindow.performClose(_:)), "w"),
        ])
        // Sin este menú, ⌘V y ⌘Z no funcionan al escribir.
        menu("Edición", [
            fila("Deshacer", Selector(("undo:")), "z"),
            fila("Rehacer", Selector(("redo:")), "z", .shift),
            .separator(),
            fila("Cortar", #selector(NSText.cut(_:)), "x"),
            fila("Copiar", #selector(NSText.copy(_:)), "c"),
            fila("Pegar", #selector(NSText.paste(_:)), "v"),
            fila("Seleccionar todo", #selector(NSText.selectAll(_:)), "a"),
        ])
        menu("Ir", [
            pantalla("Hoy", "/", "1"),
            pantalla("Calendario", "/calendario", "2"),
            pantalla("Archivo", "/archivo", "3"),
            .separator(),
            fila("Atrás", #selector(WKWebView.goBack(_:) as (WKWebView) -> (Any?) -> Void), "["),
            fila("Adelante", #selector(WKWebView.goForward(_:) as (WKWebView) -> (Any?) -> Void), "]"),
        ])
        menu("Visualización", [
            fila("Recargar", #selector(WKWebView.reload(_:)), "r"),
            .separator(),
            fila("Pantalla completa", #selector(NSWindow.toggleFullScreen(_:)), "f", .control),
        ])
        NSApp.windowsMenu = menu("Ventana", [
            fila("Minimizar", #selector(NSWindow.performMiniaturize(_:)), "m"),
            propia("Ventana principal", #selector(abrir), "0"),
        ])
        return principal
    }
}

let app = Productividad()
NSApplication.shared.delegate = app
NSApp.setActivationPolicy(.regular)
NSApp.run()
