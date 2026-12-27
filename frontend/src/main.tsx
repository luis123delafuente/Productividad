import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RouterProvider } from "react-router-dom";
import { router } from "./router";
import { LoginGate } from "./components/LoginGate";
import "@fontsource-variable/bricolage-grotesque";
import "./styles/global.css";

// La app de Mac se anuncia en el agente de usuario: allí la página llega hasta debajo de la barra de título.
if (navigator.userAgent.includes("ProductividadMac")) document.documentElement.dataset.app = "mac";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 10_000,
      retry: 1,
    },
  },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <LoginGate>
        <RouterProvider router={router} />
      </LoginGate>
    </QueryClientProvider>
  </StrictMode>
);
