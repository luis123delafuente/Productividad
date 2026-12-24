import { useNewVersion } from "../hooks/useNewVersion";
import "./NewVersionNotice.css";

// La app se deja abierta días: sin esto seguiría con la versión anterior sin que se note.
// Nunca recarga sola, para no perder lo que se esté escribiendo.
export function NewVersionNotice() {
  const isNew = useNewVersion();

  return (
    <div role="status">
      {isNew && (
        <div className="new-version-notice">
          <span>Hay una versión nueva. Guarda lo que estés escribiendo antes de recargar.</span>
          <button className="btn btn--primary" onClick={() => window.location.reload()}>
            Recargar
          </button>
        </div>
      )}
    </div>
  );
}
