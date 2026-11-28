"use client";

import { useEffect, useState } from "react";
import Icon from "./Icon";
import { DISMISS_KEY, dismissedRecently, platformFor, type InstallPlatform } from "@/lib/install";

type PromptEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

function standalone(): boolean {
  return window.matchMedia?.("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** Shows phones how to put CoveyTracker on the home screen, until it's installed or dismissed. */
export default function InstallBanner() {
  const [platform, setPlatform] = useState<InstallPlatform | null>(null);
  const [prompt, setPrompt] = useState<PromptEvent | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (standalone()) return;
    let dismissed = false;
    try {
      dismissed = dismissedRecently(localStorage.getItem(DISMISS_KEY));
    } catch {}
    if (dismissed) return;
    const p = platformFor(navigator.userAgent, navigator.maxTouchPoints);
    if (p === "desktop") return;
    setPlatform(p);
    const onPrompt = (e: Event) => {
      e.preventDefault(); // keep Chrome's mini-bar away; we offer our own button
      setPrompt(e as PromptEvent);
    };
    const onInstalled = () => setPlatform(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!platform) return null;

  function dismiss() {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {}
    setPlatform(null);
  }

  async function install() {
    if (!prompt) return setOpen(true);
    await prompt.prompt();
    const { outcome } = await prompt.userChoice;
    setPrompt(null);
    if (outcome === "accepted") setPlatform(null);
  }

  return (
    <section className="card space-y-3 border-forest/40 bg-forest-light/40 print:hidden" aria-label="Add CoveyTracker to your home screen">
      <div className="flex items-start gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/icon-192.png" alt="" className="h-12 w-12 shrink-0 rounded-xl shadow" />
        <div className="min-w-0 flex-1">
          <div className="font-semibold">Add CoveyTracker to your home screen</div>
          <p className="text-sm text-bark">
            Opens full-screen like an app, and works in the field with no signal. No App Store needed.
          </p>
        </div>
        <button type="button" className="p-1 text-bark" aria-label="Not now" onClick={dismiss}>
          <Icon name="close" />
        </button>
      </div>

      {platform === "inapp" && (
        <ol className="list-decimal space-y-1 pl-5 text-sm">
          <li>
            You&apos;re in Facebook or Instagram&apos;s browser. Tap <strong>⋯</strong> (top right) and choose{" "}
            <strong>Open in browser</strong> (Safari or Chrome).
          </li>
          <li>Then come back here and follow the steps for your phone.</li>
        </ol>
      )}

      {platform === "ios" && (
        <ol className="space-y-2 text-sm">
          <li className="flex items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-forest text-xs font-bold text-white">1</span>
            <span>
              Tap the <strong>Share</strong> button <Icon name="ios_share" className="align-middle text-[18px] text-contact" /> (bottom of
              Safari on iPhone, top on iPad).
            </span>
          </li>
          <li className="flex items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-forest text-xs font-bold text-white">2</span>
            <span>
              Scroll down and tap <strong>Add to Home Screen</strong> <Icon name="add_box" className="align-middle text-[18px]" />, then{" "}
              <strong>Add</strong>.
            </span>
          </li>
          <li className="flex items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-forest text-xs font-bold text-white">3</span>
            <span>
              Open CoveyTracker from the new icon and sign in with the <strong>6-digit code</strong> from your email (the email
              link opens Safari instead).
            </span>
          </li>
        </ol>
      )}

      {platform === "android" &&
        (prompt ? (
          <button type="button" className="btn-primary w-full" onClick={install}>
            <Icon name="install_mobile" /> Install CoveyTracker
          </button>
        ) : (
          <ol className="space-y-2 text-sm">
            <li className="flex items-center gap-2">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-forest text-xs font-bold text-white">1</span>
              <span>
                Tap the <strong>⋮</strong> menu at the top right of Chrome.
              </span>
            </li>
            <li className="flex items-center gap-2">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-forest text-xs font-bold text-white">2</span>
              <span>
                Tap <strong>Add to Home screen</strong> or <strong>Install app</strong>, then <strong>Install</strong>.
              </span>
            </li>
          </ol>
        ))}
      {open && !prompt && platform === "android" && <p className="text-xs text-bark">Use Chrome&apos;s menu as shown above.</p>}

      <button type="button" className="text-xs text-bark underline" onClick={dismiss}>
        Not now
      </button>
    </section>
  );
}
