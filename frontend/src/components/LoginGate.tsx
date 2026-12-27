import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { authApi } from "../api/auth";
import { ApiError } from "../api/client";
import "./LoginGate.css";

export function LoginGate({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [required, setRequired] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    let cancelled = false;
    authApi
      .status()
      .then((status) => {
        if (cancelled) return;
        setRequired(status.required);
        setAuthenticated(status.authenticated);
        setReady(true);
      })
      .catch(() => {
        if (cancelled) return;
        // Si el backend local no responde, se deja pasar: el resto de la app
        // ya muestra sus propios errores de red.
        setRequired(false);
        setAuthenticated(true);
        setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    try {
      const status = await authApi.login(password);
      setAuthenticated(status.authenticated);
      setPassword("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "No se pudo entrar.");
    } finally {
      setPending(false);
    }
  }

  if (!ready) {
    return (
      <div className="login-gate">
        <p>Cargando…</p>
      </div>
    );
  }

  if (required && !authenticated) {
    return (
      <div className="login-gate">
        <form className="login-gate__card" onSubmit={handleSubmit}>
          <h1>Productividad</h1>
          <p>Esta copia está en el servidor. Entra con la contraseña de un solo usuario.</p>
          <label className="field">
            Contraseña
            <input
              type="password"
              name="password"
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoFocus
            />
          </label>
          {error && <p className="login-gate__error">{error}</p>}
          <button className="btn btn--primary" type="submit" disabled={!password || pending}>
            Entrar
          </button>
        </form>
      </div>
    );
  }

  return children;
}
