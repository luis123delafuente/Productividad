import { buildId } from "../lib/version";

export const versionApi = {
  /** La versión que sirve ahora el servidor, sin pasar por la caché. */
  served: async (): Promise<string | null> => {
    const response = await fetch("/", { cache: "no-store", credentials: "include" });
    if (!response.ok) throw new Error(`No se pudo comprobar la versión (${response.status})`);
    return buildId(await response.text());
  },
};
