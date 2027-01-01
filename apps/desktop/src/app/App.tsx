import { lazy, Suspense } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { Layout } from "./Layout";
import { queryClient } from "../lib/queryClient";

const DetachedTerminalWindow = lazy(() =>
  import("../features/terminal/DetachedTerminalWindow").then((m) => ({
    default: m.DetachedTerminalWindow,
  })),
);

export function App() {
  if (new URLSearchParams(location.search).has("detached")) {
    return (
      <Suspense fallback={null}>
        <DetachedTerminalWindow />
      </Suspense>
    );
  }
  return (
    <QueryClientProvider client={queryClient}>
      <Layout />
    </QueryClientProvider>
  );
}
