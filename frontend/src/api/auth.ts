import { api } from "./client";

export type AuthStatus = {
  required: boolean;
  authenticated: boolean;
};

export const authApi = {
  status: () => api.get<AuthStatus>("/auth/status"),
  login: (password: string) => api.post<AuthStatus>("/auth/login", { password }),
  logout: () => api.post<AuthStatus>("/auth/logout"),
};
