import { useCallback, useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { useCategories } from "./hooks/useCategories";
import { useCheckArchive } from "./hooks/useArchive";
import { blockStyle } from "./lib/blockStyle";
import { ArchiveIcon, CalendarIcon, SettingsIcon, SunIcon } from "./components/icons";
import { CategoryForm } from "./components/CategoryForm";
import { QuickCapture } from "./components/QuickCapture";
import { TaskDialog } from "./components/TaskDialog";
import { OpenTaskContext } from "./lib/openTask";
import type { Task } from "./api/types";
import { CalendarReauthBanner } from "./components/CalendarReauthBanner";
import { NewVersionNotice } from "./components/NewVersionNotice";

function Sidebar() {
  const { data: categories } = useCategories();

  return (
    <aside className="sidebar">
      <div className="sidebar__brand">Productividad</div>
      <QuickCapture />
      <nav className="sidebar__nav">
        <NavLink to="/" end className={({ isActive }) => `sidebar__tab sidebar__tab--today ${isActive ? "active" : ""}`}>
          <SunIcon />
          Hoy
        </NavLink>
        <NavLink to="/calendario" className={({ isActive }) => `sidebar__tab ${isActive ? "active" : ""}`}>
          <CalendarIcon />
          Calendario
        </NavLink>
        <h2 className="sidebar__heading">Bloques</h2>
        {categories?.filter((category) => !category.is_archived).map((category) => (
          <NavLink
            key={category.id}
            to={`/categoria/${category.slug}`}
            className={({ isActive }) => `sidebar__tab ${isActive ? "active" : ""}`}
          >
            <span className="block-dot" style={blockStyle(category.color)} aria-hidden />
            <span className="sidebar__tab-name">{category.name}</span>
            <span className="sidebar__tab-count">{category.active_project_count}</span>
          </NavLink>
        ))}
        <CategoryForm />
        <div className="sidebar__foot">
        <NavLink to="/archivo" className={({ isActive }) => `sidebar__tab ${isActive ? "active" : ""}`}>
          <ArchiveIcon />
          Archivo
        </NavLink>
        <NavLink to="/ajustes" className={({ isActive }) => `sidebar__tab ${isActive ? "active" : ""}`}>
          <SettingsIcon />
          Ajustes
        </NavLink>
        </div>
      </nav>
    </aside>
  );
}

export function App() {
  const checkArchive = useCheckArchive();
  const { key: page } = useLocation();
  // Va con la página en la que se abrió: al ir a otra, la ventana se cierra.
  const [open, setOpen] = useState<{ task: Task; page: string } | null>(null);
  const openTask = useCallback((task: Task) => setOpen({ task, page }), [page]);
  const closeTask = useCallback(() => setOpen(null), []);

  useEffect(() => {
    // El archivado semanal no depende de que la app este corriendo el domingo
    // a medianoche: se recalcula por fecha cada vez que se abre/monta la app.
    checkArchive.mutate();

    // Montar no basta: esta app se deja abierta en una pestaña durante dias,
    // asi que el efecto de arranque puede no volver a ejecutarse nunca y el
    // corte de medianoche pasaria desapercibido. Al volver el foco a la
    // pestaña se vuelve a comprobar, que es cuando el usuario mira la
    // pantalla. El backend es idempotente: si ya se hizo hoy, no hace nada.
    function handleVisibilityChange() {
      if (document.visibilityState === "visible") checkArchive.mutate();
    }
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => document.removeEventListener("visibilitychange", handleVisibilityChange);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <OpenTaskContext.Provider value={openTask}>
      <div className="app-shell">
        <Sidebar />
        <main className="main">
          <CalendarReauthBanner />
          <Outlet />
        </main>
      </div>
      <NewVersionNotice />
      {open?.page === page && <TaskDialog key={open.task.id} initial={open.task} onClose={closeTask} />}
    </OpenTaskContext.Provider>
  );
}
