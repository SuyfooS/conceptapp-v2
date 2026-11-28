"use client";

import { useTranslations } from "next-intl";
import { useEffect } from "react";
import { reportBrowserError } from "./error-report";
import { ErrorScreen } from "./error-screen";

// Anything that fails under the root layout. `retry` fetches the screen again
// from the server; the details stay out of what people see: in the browser's
// console, and in the error log, once, as the page's path's pattern, the
// message scrubbed and the digest (closing the pilot, PR 13).
export default function RootError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const t = useTranslations("errors");

  useEffect(() => {
    console.error(error);
    reportBrowserError("screen", error);
  }, [error]);

  return (
    <ErrorScreen
      title={t("title")}
      body={t("body")}
      retry={t("retry")}
      home={t("home")}
      onRetry={retry}
    />
  );
}
