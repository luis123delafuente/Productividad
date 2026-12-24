import { API_BASE_URL, api } from "./client";
import type { TaskImage } from "./types";

export const ACCEPTED_IMAGE_TYPES = "image/png,image/jpeg,image/webp,image/gif";

export const imagesApi = {
  url: (imageId: number) => `${API_BASE_URL}/images/${imageId}`,
  upload: (taskId: number, file: File) => {
    const formData = new FormData();
    formData.append("file", file);
    return api.upload<TaskImage>(`/tasks/${taskId}/images`, formData);
  },
  remove: (imageId: number) => api.delete<void>(`/images/${imageId}`),
};

/** Extrae ficheros de imagen de un evento de pegado (capturas del portapapeles
 * o ficheros copiados desde Finder). */
export function extractClipboardImages(clipboard: DataTransfer | null): File[] {
  if (!clipboard) return [];
  const files: File[] = [];
  for (const item of Array.from(clipboard.items)) {
    if (item.kind === "file" && item.type.startsWith("image/")) {
      const file = item.getAsFile();
      if (file) files.push(file);
    }
  }
  return files;
}
