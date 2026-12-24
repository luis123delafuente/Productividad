/** Se está escribiendo o hay una ventana abierta: los atajos de una tecla no deben actuar. */
export function shortcutsPaused(target: EventTarget | null): boolean {
  if (document.querySelector("dialog[open]")) return true;
  return target instanceof HTMLElement && target.closest("input, textarea, select, [contenteditable]") !== null;
}
