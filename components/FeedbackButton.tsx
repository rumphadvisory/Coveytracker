"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import ContactForm from "./ContactForm";
import Icon from "./Icon";

/** "Feedback" in the top bar on every app page: opens the Connect-with-us form with the current page attached. */
export default function FeedbackButton() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex shrink-0 items-center gap-1 rounded-lg px-2 py-1.5 text-sm font-semibold text-forest hover:bg-sand"
        aria-label="Send feedback"
      >
        <Icon name="feedback" className="text-[20px]" />
        <span className="hidden sm:inline">Feedback</span>
      </button>
      {open &&
        // Rendered on <body>: the header's backdrop blur would otherwise trap a fixed overlay inside it.
        createPortal(
          <div
            className="fixed inset-0 z-[1100] flex items-end justify-center bg-black/40 sm:items-center print:hidden"
            onClick={() => setOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Send feedback"
              className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-t-2xl bg-white p-4 shadow-xl sm:rounded-2xl"
              style={{
                paddingBottom: "max(1rem, env(safe-area-inset-bottom))",
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-2 flex items-center gap-2">
                <h2 className="h-section flex-1">Send feedback</h2>
                <button
                  type="button"
                  className="p-1 text-bark"
                  aria-label="Close"
                  onClick={() => setOpen(false)}
                >
                  <Icon name="close" />
                </button>
              </div>
              <p className="mb-3 text-sm text-bark">
                Something confusing, broken, or missing? Tell us. We&apos;ll see
                which page you were on, and we read every one.
              </p>
              <ContactForm initialTopic="idea" fromPage={path} />
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
