"use client";

import Link from "next/link";
import { useEffect } from "react";
import Icon from "@/components/Icon";
import { reportEvent } from "@/components/telemetry-client";

/** Friendly screen when a page crashes: reports it, offers a retry and a way to reach us. */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    reportEvent("error", error.message || "Page crashed", { digest: error.digest, boundary: true });
  }, [error]);
  return (
    <div className="mx-auto max-w-md space-y-4 py-10 text-center">
      <Icon name="sentiment_dissatisfied" className="text-5xl text-bark" />
      <h1 className="h-page">Something went wrong</h1>
      <p className="text-sm text-bark">
        We&apos;ve been notified. Anything you marked or logged is still saved on this phone.
      </p>
      <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
        <button className="btn-primary" onClick={reset}>
          <Icon name="refresh" /> Try again
        </button>
        <Link href="/home" className="btn-secondary">
          <Icon name="home" /> Go to Home
        </Link>
      </div>
      <Link href="/help?topic=problem#contact" className="inline-block text-sm font-semibold text-forest underline">
        Tell us what happened
      </Link>
    </div>
  );
}
