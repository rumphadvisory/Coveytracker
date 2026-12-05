"use client";

import Image from "next/image";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import ContactForm, { TOPICS } from "@/components/ContactForm";
import Icon from "@/components/Icon";
import { searchFaq } from "@/lib/faq";
import type { SupportTopic } from "@/types/database";

function Help() {
  const params = useSearchParams();
  const [q, setQ] = useState("");
  // A link to one answer (/help#beta-offer) opens it.
  const [hash, setHash] = useState("");
  useEffect(() => {
    const read = () => setHash(window.location.hash.slice(1));
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  const results = useMemo(() => searchFaq(q), [q]);
  const topicParam = params.get("topic");
  const initialTopic = (TOPICS.some(([t]) => t === topicParam) ? topicParam : "question") as SupportTopic;
  const count = results.reduce((a, s) => a + s.items.length, 0);

  return (
    <div className="min-h-screen bg-sand">
      <header className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
        <Link href="/" className="flex items-center gap-2">
          <Image src="/logo-mark.png" alt="" width={40} height={40} className="h-10 w-10" />
          <span className="font-display text-lg">CoveyTracker</span>
        </Link>
        <nav className="ml-auto flex items-center gap-1">
          <Link href="/home" className="btn-secondary min-h-0 px-3 py-2 text-sm">
            <Icon name="home" className="text-[18px]" /> Open the app
          </Link>
        </nav>
      </header>

      <main className="mx-auto max-w-3xl space-y-6 px-4 pb-16 pt-4">
        <div>
          <h1 className="font-display text-3xl text-ink">Help &amp; FAQ</h1>
          <p className="mt-1 text-bark">Answers to common questions, and a way to reach us.</p>
        </div>

        <label className="relative block">
          <Icon name="search" className="absolute left-3 top-1/2 -translate-y-1/2 text-bark" />
          <input
            className="input pl-10"
            type="search"
            placeholder="Search: offline, Garmin, season dates, invite…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Search help"
          />
        </label>
        {q && (
          <p className="-mt-3 text-sm text-bark">
            {count} answer{count === 1 ? "" : "s"}. Can&apos;t find it?{" "}
            <a href="#contact" className="font-semibold text-forest underline">
              Ask us
            </a>
            .
          </p>
        )}

        {results.map((s) => (
          <section key={s.id} className="space-y-2">
            <h2 className="flex items-center gap-2 font-display text-xl text-ink">
              <Icon name={s.icon} className="text-forest" /> {s.title}
            </h2>
            <div className="card divide-y divide-line p-0">
              {s.items.map((i) => (
                <details key={i.id} id={i.id} className="group scroll-mt-6 px-4 py-3" open={!!q || hash === i.id}>
                  <summary className="flex cursor-pointer list-none items-center gap-2 font-semibold text-ink">
                    <span className="flex-1">{i.q}</span>
                    <Icon name="expand_more" className="text-bark transition group-open:rotate-180" />
                  </summary>
                  <p className="mt-2 text-sm text-bark">{i.a}</p>
                  {i.video && (
                    <video
                      className="mt-3 w-full max-w-sm rounded-2xl border border-line"
                      src={i.video.src}
                      poster={i.video.poster}
                      aria-label={i.video.label}
                      controls
                      muted
                      playsInline
                      loop
                      preload="none"
                    />
                  )}
                  {i.href && (
                    <Link href={i.href} className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-forest">
                      {i.linkText ?? "Open"} <Icon name="arrow_forward" className="text-[16px]" />
                    </Link>
                  )}
                </details>
              ))}
            </div>
          </section>
        ))}

        <section id="contact" className="card scroll-mt-6 space-y-3 p-5">
          <h2 className="flex items-center gap-2 font-display text-2xl text-ink">
            <Icon name="forum" className="text-forest" /> Questions? Connect with us
          </h2>
          <p className="text-sm text-bark">
            A question, a problem, an idea, or a research or conservation partnership: send it here and a real person will
            reply by email.
          </p>
          <ContactForm initialTopic={initialTopic} fromPage={params.get("from")} />
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-3xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-6 text-xs text-bark">
          <span>© {new Date().getFullYear()} Rumph Advisory</span>
          <Link href="/" className="hover:underline">
            Home
          </Link>
          <Link href="/demo" className="hover:underline">
            Demo
          </Link>
          <Link href="/login" className="hover:underline">
            Beta sign-in
          </Link>
        </div>
      </footer>
    </div>
  );
}

export default function HelpPage() {
  return (
    <Suspense>
      <Help />
    </Suspense>
  );
}
