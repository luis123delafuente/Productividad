import { useEffect, useState } from "react";
import { splitLinks } from "../lib/links";

/** Se lee con los enlaces activos y se edita al pulsar el texto. */
export function TaskDescription({
  value,
  onSave,
}: {
  value: string | null;
  onSave: (description: string | null) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState(value ?? "");
  const [editing, setEditing] = useState(false);

  useEffect(() => setDraft(value ?? ""), [value]);

  async function handleBlur() {
    const next = draft.trim() || null;
    // Si no se pudo guardar, sigue abierta con lo escrito.
    if (next === (value ?? null) || (await onSave(next))) setEditing(false);
  }

  function handleClick(e: React.MouseEvent) {
    if ((e.target as HTMLElement).closest("a") || window.getSelection()?.toString()) return;
    setEditing(true);
  }

  return (
    <section className="task-dialog__section">
      <div className="task-dialog__section-head">
        <h3>Descripción</h3>
        {!editing && value && (
          <button type="button" onClick={() => setEditing(true)}>
            Editar
          </button>
        )}
      </div>
      {editing || !value ? (
        <textarea
          className="task-dialog__description"
          aria-label="Descripción"
          autoFocus={editing}
          placeholder="Añade una descripción o pega una imagen (⌘V)…"
          value={draft}
          onFocus={(e) => {
            setEditing(true);
            e.target.setSelectionRange(draft.length, draft.length);
          }}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={handleBlur}
        />
      ) : (
        <p className="task-dialog__description" onClick={handleClick}>
          {splitLinks(value).map((part, index) =>
            part.href ? (
              <a key={index} href={part.href} target="_blank" rel="noreferrer">
                {part.text}
              </a>
            ) : (
              part.text
            ),
          )}
        </p>
      )}
    </section>
  );
}
