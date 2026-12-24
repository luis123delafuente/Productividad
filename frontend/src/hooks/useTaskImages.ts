import { useMutation, useQueryClient } from "@tanstack/react-query";
import { imagesApi } from "../api/images";
import { invalidateTaskViews } from "./useTasks";

export function useUploadTaskImage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ taskId, file }: { taskId: number; file: File }) => imagesApi.upload(taskId, file),
    onSuccess: () => invalidateTaskViews(qc),
  });
}

export function useDeleteTaskImage() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (imageId: number) => imagesApi.remove(imageId),
    onSuccess: () => invalidateTaskViews(qc),
  });
}
