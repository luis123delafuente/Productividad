import { useState } from "react";
import { imagesApi } from "../api/images";
import type { TaskImage } from "../api/types";
import { useDeleteTaskImage } from "../hooks/useTaskImages";
import { ImageLightbox } from "./ImageLightbox";

export function TaskImages({ images }: { images: TaskImage[] }) {
  const [openIndex, setOpenIndex] = useState<number | null>(null);
  const deleteImage = useDeleteTaskImage();
  if (images.length === 0) return null;

  return (
    <>
      <div className="task-images">
        {images.map((img, index) => (
          <div key={img.id} className="task-images__item">
            <button type="button" className="task-images__open" onClick={() => setOpenIndex(index)} title={`Ver ${img.filename}`}>
              <img src={imagesApi.url(img.id)} alt={img.filename} loading="lazy" />
            </button>
            <button
              type="button"
              className="task-images__remove"
              onClick={() => deleteImage.mutate(img.id)}
              aria-label={`Eliminar imagen ${img.filename}`}
              title="Eliminar imagen"
            >
              ×
            </button>
          </div>
        ))}
      </div>
      {openIndex !== null && (
        <ImageLightbox
          images={images.map((img) => ({ url: imagesApi.url(img.id), filename: img.filename }))}
          index={Math.min(openIndex, images.length - 1)}
          onChangeIndex={setOpenIndex}
          onClose={() => setOpenIndex(null)}
        />
      )}
    </>
  );
}
