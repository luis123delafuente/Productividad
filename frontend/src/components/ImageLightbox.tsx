import { useEffect } from "react";
import { createPortal } from "react-dom";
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

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      } else if (hasMultiple && e.key === "ArrowLeft") {
        onChangeIndex((index - 1 + images.length) % images.length);
      } else if (hasMultiple && e.key === "ArrowRight") {
        onChangeIndex((index + 1) % images.length);
      }
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [hasMultiple, images.length, index, onChangeIndex, onClose]);

  if (!current) return null;

  return createPortal(
    <div
      className="image-lightbox"
      role="dialog"
      aria-modal="true"
      aria-label={`Vista previa de ${current.filename}`}
      onClick={onClose}
    >
      <div className="image-lightbox__stage" onClick={(e) => e.stopPropagation()}>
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
    </div>,
    document.body
  );
}
