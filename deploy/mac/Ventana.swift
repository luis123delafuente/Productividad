import AppKit
import WebKit

/// La ventana de la app: las pantallas de la web, servidas por el servidor local, sin navegador.
final class Ventana: NSWindow, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate {
    let pagina: WKWebView
    /// Lo que se ve mientras el servidor no responde (p. ej. recién encendido el Mac).
    let espera = NSStackView()
    private let web: URL
    private let abrirFuera: (URL) -> Void
    private var reintento: Timer?

    init(web: URL, abrirFuera: @escaping (URL) -> Void = { NSWorkspace.shared.open($0) }) {
        self.web = web
        self.abrirFuera = abrirFuera
        // La web lo mira para dejar sitio a los botones de la ventana (main.tsx).
        let configuracion = WKWebViewConfiguration()
        configuracion.applicationNameForUserAgent = "ProductividadMac"
        pagina = WKWebView(frame: .zero, configuration: configuracion)
        super.init(
            contentRect: NSRect(x: 0, y: 0, width: 1280, height: 820),
            styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView], backing: .buffered, defer: false
        )
        title = "Productividad"
        // El menú lateral llega hasta arriba: la barra de título es transparente, y se sigue arrastrando por ahí.
        titleVisibility = .hidden
        titlebarAppearsTransparent = true
        if #available(macOS 26.0, *) { pagina.obscuredContentInsets = NSEdgeInsetsZero }
        isReleasedWhenClosed = false
        minSize = NSSize(width: 720, height: 480)
        tabbingMode = .disallowed
        delegate = self
        // Los fondos de la web (--color-paper), para que no haya un destello blanco al abrir.
        let papel = NSColor(name: nil) {
            $0.bestMatch(from: [.aqua, .darkAqua]) == .darkAqua
                ? NSColor(srgbRed: 0x12 / 255, green: 0x19 / 255, blue: 0x1c / 255, alpha: 1)
                : NSColor(srgbRed: 0xf2 / 255, green: 0xf5 / 255, blue: 0xf4 / 255, alpha: 1)
        }
        backgroundColor = papel
        pagina.underPageBackgroundColor = papel
        pagina.navigationDelegate = self
        pagina.uiDelegate = self
        pagina.allowsBackForwardNavigationGestures = true
        pagina.isHidden = true
        montar()
        center()
        setFrameAutosaveName("Principal")
        cargar()
    }

    private func montar() {
        let texto = NSTextField(labelWithString: "El servidor de Productividad no responde. Se sigue intentando…")
        texto.textColor = .secondaryLabelColor
        espera.addArrangedSubview(texto)
        espera.addArrangedSubview(NSButton(title: "Reintentar ahora", target: self, action: #selector(cargar)))
        espera.orientation = .vertical
        espera.spacing = 12
        espera.isHidden = true

        let fondo = NSView()
        for vista in [pagina, espera] {
            vista.translatesAutoresizingMaskIntoConstraints = false
            fondo.addSubview(vista)
        }
        contentView = fondo
        NSLayoutConstraint.activate([
            pagina.topAnchor.constraint(equalTo: fondo.topAnchor),
            pagina.bottomAnchor.constraint(equalTo: fondo.bottomAnchor),
            pagina.leadingAnchor.constraint(equalTo: fondo.leadingAnchor),
            pagina.trailingAnchor.constraint(equalTo: fondo.trailingAnchor),
            espera.centerXAnchor.constraint(equalTo: fondo.centerXAnchor),
            espera.centerYAnchor.constraint(equalTo: fondo.centerYAnchor),
        ])
    }

    func mostrar() {
        if isMiniaturized { deminiaturize(nil) }
        NSApp.activate()
        makeKeyAndOrderFront(nil)
        makeFirstResponder(pagina)
    }

    /// Cambia de pantalla pulsando el enlace del menú lateral, sin recargar la página.
    func ir(_ ruta: String) {
        pagina.evaluateJavaScript("document.querySelector('.sidebar a[href=\"\(ruta)\"]')?.click()")
    }

    /// Hace que la página vuelva a pedir los datos, como al volver a una pestaña del navegador.
    func refrescar() {
        pagina.evaluateJavaScript("document.dispatchEvent(new Event('visibilitychange', { bubbles: true }))")
    }

    func windowDidBecomeKey(_ notification: Notification) { refrescar() }

    @objc private func cargar() {
        reintento?.invalidate()
        pagina.load(URLRequest(url: web, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 10))
    }

    // MARK: Navegación

    func webView(
        _ webView: WKWebView, decidePolicyFor accion: WKNavigationAction,
        decisionHandler: @escaping @MainActor (WKNavigationActionPolicy) -> Void
    ) {
        guard let url = accion.request.url, accion.targetFrame?.isMainFrame != false, !esDeLaApp(url, web) else {
            return decisionHandler(.allow)
        }
        fuera(url)
        decisionHandler(.cancel)
    }

    /// Enlaces que piden pestaña nueva y son de la propia app: aquí no hay pestañas.
    func webView(
        _ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
        for accion: WKNavigationAction, windowFeatures: WKWindowFeatures
    ) -> WKWebView? {
        if accion.request.url != nil { webView.load(accion.request) }
        return nil
    }

    /// Solo webs y correo: un enlace escrito en una tarea no debe abrir ficheros ni otros programas.
    private func fuera(_ url: URL) {
        if ["http", "https", "mailto"].contains(url.scheme?.lowercased()) { abrirFuera(url) }
    }

    /// No espera a didFinish: con mala conexión, las fuentes de Google retrasarían la ventana entera.
    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {
        pagina.isHidden = false
        espera.isHidden = true
        if isKeyWindow { makeFirstResponder(pagina) }
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        // Cancelada, o un enlace que se ha abierto fuera (102 de WebKit): la página sigue ahí.
        let error = error as NSError
        if error.code == NSURLErrorCancelled || (error.domain == "WebKitErrorDomain" && error.code == 102) { return }
        pagina.isHidden = true
        espera.isHidden = false
        reintento?.invalidate()
        reintento = Timer.scheduledTimer(withTimeInterval: 3, repeats: false) { [weak self] _ in self?.cargar() }
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { cargar() }

    // MARK: Diálogos

    /// Sin esto, el botón de adjuntar imágenes no hace nada.
    func webView(
        _ webView: WKWebView, runOpenPanelWith parametros: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo,
        completionHandler: @escaping @MainActor ([URL]?) -> Void
    ) {
        let panel = NSOpenPanel()
        panel.allowsMultipleSelection = parametros.allowsMultipleSelection
        panel.allowedContentTypes = [.image]
        panel.beginSheetModal(for: self) { completionHandler($0 == .OK ? panel.urls : nil) }
    }
}
