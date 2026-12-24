/** El foco está en un campo de texto: los atajos de una tecla no deben actuar. */
export function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.closest("input, textarea, select, [contenteditable]") !== null;
}
