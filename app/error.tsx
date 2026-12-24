"use client";

import { ErrorScreen } from "@/components/ErrorScreen";

export default function ErrorPage() {
  // The page failed on the server: load it again. A full load always ends, either way.
  return <ErrorScreen onRetry={() => window.location.reload()} />;
}
