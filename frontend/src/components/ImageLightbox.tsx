import { useEffect, useRef } from "react";
import "./ImageLightbox.css";

export interface LightboxImage {
  url: string;
  filename: string;
}

export function ImageLightbox({
  images,
  index,
  onChangeIndex,
  onClose,
}: {
  images: LightboxImage[];
  index: number;
  onChangeIndex: (nextIndex: number) => void;
  onClose: () => void;
}) {
  const current = images[index];
  const hasMultiple = images.length > 1;
  const dialog = useRef<HTMLDialogElement | null>(null);

  // Modal de verdad: se pone por encima de la ventana de la tarea, y Esc cierra solo la imagen.
  useEffect(() => {
    const el = dialog.current;
    el?.showModal();
    return () => el?.close();
  }, []);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (hasMultiple && e.key === "ArrowLeft") {
        onChangeIndex((index - 1 + images.length) % images.length);
      } else if (hasMultiple && e.key === "ArrowRight") {
        onChangeIndex((index + 1) % images.length);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [hasMultiple, images.length, index, onChangeIndex]);

  if (!current) return null;

  return (
    <dialog
      ref={dialog}
      className="image-lightbox"
      aria-label={`Vista previa de ${current.filename}`}
      onClose={(e) => !e.currentTarget.open && onClose()}
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="image-lightbox__stage">
        <button
          type="button"
          className="image-lightbox__close"
          onClick={onClose}
          aria-label="Cerrar imagen"
        >
          ×
        </button>

        {hasMultiple && (
          <button
            type="button"
            className="image-lightbox__nav image-lightbox__nav--prev"
            onClick={() => onChangeIndex((index - 1 + images.length) % images.length)}
            aria-label="Imagen anterior"
          >
            ‹
          </button>
        )}

        <img className="image-lightbox__img" src={current.url} alt={current.filename} />

        {hasMultiple && (
          <button
            type="button"
            className="image-lightbox__nav image-lightbox__nav--next"
            onClick={() => onChangeIndex((index + 1) % images.length)}
            aria-label="Imagen siguiente"
          >
            ›
          </button>
        )}

        <div className="image-lightbox__caption">
          <span className="image-lightbox__filename">{current.filename}</span>
          {hasMultiple && (
            <span className="image-lightbox__counter">
              {index + 1} / {images.length}
            </span>
          )}
        </div>
      </div>
    </dialog>
  );
}
