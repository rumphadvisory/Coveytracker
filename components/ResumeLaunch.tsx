"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef } from "react";
import { useProperty } from "./PropertyProvider";
import { loadSession } from "@/lib/fieldSession";
import { launchTarget, parseLastPage, shouldRemember } from "@/lib/resume";

const LAST = "ct:last-page"; // ct:* is cleared at sign-out
const LAUNCHED = "ct:launched"; // sessionStorage: set once per app launch / tab

/** On a fresh launch, open a running hunt, else the page you were last on, else Home; then remember each page. */
export default function ResumeLaunch() {
  const router = useRouter();
  const path = usePathname();
  const search = useSearchParams().toString();
  const { property } = useProperty();
  const decided = useRef(false);
  const full = search ? `${path}?${search}` : path;

  useEffect(() => {
    if (decided.current) return;
    decided.current = true;
    try {
      if (sessionStorage.getItem(LAUNCHED)) return;
      sessionStorage.setItem(LAUNCHED, "1");
      const target = launchTarget(full, parseLastPage(localStorage.getItem(LAST)), Date.now(), !!loadSession(property.id));
      if (target) router.replace(target);
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    try {
      if (sessionStorage.getItem(LAUNCHED) && shouldRemember(full)) localStorage.setItem(LAST, JSON.stringify({ path: full, at: Date.now() }));
    } catch {}
  }, [full]);

  return null;
}
