import { api } from "./client";
import type { TodayResponse } from "./types";

export const todayApi = {
  get: () => api.get<TodayResponse>("/today"),
  reorder: (taskIds: number[]) => api.patch<TodayResponse>("/today/reorder", { task_ids: taskIds }),
};
