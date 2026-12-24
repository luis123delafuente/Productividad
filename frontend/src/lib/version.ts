/**
 * Huella de una versión compilada: los ficheros `/assets/...` que carga su index.html (llevan un hash en el nombre).
 * null si no hay ninguno, como en desarrollo o con una respuesta que no es la app.
 */
export function buildId(html: string): string | null {
  const assets = html.match(/\/assets\/[^"'\s>]+/g);
  return assets ? [...new Set(assets)].sort().join(" ") : null;
}

export function hasNewVersion(running: string | null, served: string | null | undefined): boolean {
  return Boolean(running && served && running !== served);
}
