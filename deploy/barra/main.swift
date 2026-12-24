import AppKit
import Carbon.HIToolbox
import ServiceManagement

/// Icono en la barra de menús con lo de Hoy, y ⌃⌥N para apuntar desde cualquier programa.
final class Barra: NSObject, NSApplicationDelegate, NSMenuDelegate {
    private let api = API()
    private lazy var captura = Captura(api: api)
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
        NSApp.mainMenu = Self.menuDeEdicion()
        captura.alGuardar = { [weak self] in self?.actualizar() }
        registrarAtajo()
        pintar()
        actualizar()
        let reloj = Timer.scheduledTimer(withTimeInterval: 300, repeats: true) { [weak self] _ in self?.actualizar() }
        reloj.tolerance = 60
        if CommandLine.arguments.contains("--apuntar") { apuntar() }
    }

    /// Abrirla otra vez (Finder, Spotlight) también sirve para apuntar.
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        apuntar()
        return false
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
                let fila = accion("  " + recortado(tarea.name), #selector(abrir))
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
        accion("Abrir al iniciar sesión", #selector(cambiarInicio)).state =
            SMAppService.mainApp.status == .enabled ? .on : .off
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

    /// La ventana propia instalada desde Chrome si está; si no, el navegador.
    @objc private func abrir() {
        let instalada = FileManager.default.homeDirectoryForCurrentUser
            .appendingPathComponent("Applications/Chrome Apps.localized/Productividad.app")
        let esLaReal = api.base.port == 8000
        if esLaReal, FileManager.default.fileExists(atPath: instalada.path) {
            NSWorkspace.shared.openApplication(at: instalada, configuration: .init())
        } else {
            NSWorkspace.shared.open(api.web)
        }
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
            Unmanaged<Barra>.fromOpaque(contexto!).takeUnretainedValue().apuntar()
            return noErr
        }, 1, &tipo, Unmanaged.passUnretained(self).toOpaque(), nil)
        let id = EventHotKeyID(signature: OSType(0x5052_4F44), id: 1)
        let estado = RegisterEventHotKey(
            UInt32(kVK_ANSI_N), UInt32(controlKey | optionKey), id, GetApplicationEventTarget(), 0, &atajo)
        atajoLibre = estado == noErr
        NSLog("Atajo ⌃⌥N: \(atajoLibre ? "registrado" : "ocupado (\(estado))")")
    }

    /// Sin este menú, que no se ve, ⌘V y ⌘Z no funcionan al escribir.
    private static func menuDeEdicion() -> NSMenu {
        let edicion = NSMenu(title: "Edición")
        edicion.addItem(withTitle: "Deshacer", action: Selector(("undo:")), keyEquivalent: "z")
        edicion.addItem(withTitle: "Cortar", action: #selector(NSText.cut(_:)), keyEquivalent: "x")
        edicion.addItem(withTitle: "Copiar", action: #selector(NSText.copy(_:)), keyEquivalent: "c")
        edicion.addItem(withTitle: "Pegar", action: #selector(NSText.paste(_:)), keyEquivalent: "v")
        edicion.addItem(withTitle: "Seleccionar todo", action: #selector(NSText.selectAll(_:)), keyEquivalent: "a")
        let principal = NSMenu()
        principal.addItem(NSMenuItem())
        principal.items[0].submenu = edicion
        return principal
    }
}

let barra = Barra()
NSApplication.shared.delegate = barra
NSApp.setActivationPolicy(.accessory)
NSApp.run()
