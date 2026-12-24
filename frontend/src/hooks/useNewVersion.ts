import { useQuery } from "@tanstack/react-query";
import { versionApi } from "../api/version";
import { buildId, hasNewVersion } from "../lib/version";

// La que está en marcha: se lee una vez, al cargar la página.
const running = buildId(document.documentElement.outerHTML);

/** true si el servidor ya sirve una versión distinta de la abierta. Se mira al volver a la ventana y cada 5 minutos. */
export function useNewVersion(): boolean {
  const { data: served } = useQuery({
    queryKey: ["version"],
    queryFn: versionApi.served,
    enabled: running !== null,
    staleTime: 0,
    refetchInterval: 5 * 60 * 1000,
    refetchOnWindowFocus: "always",
    retry: false,
  });
  return hasNewVersion(running, served);
}
