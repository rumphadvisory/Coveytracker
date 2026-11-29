"use client";

import { useEffect, useState } from "react";
import Icon from "./Icon";
import { device } from "./telemetry-client";
import { createClient } from "@/lib/supabase/client";
import type { SupportTopic } from "@/types/database";

export const TOPICS: [SupportTopic, string][] = [
  ["question", "A question"],
  ["problem", "Something's not working"],
  ["idea", "An idea or request"],
  ["account", "My account or access"],
  ["research", "Research or conservation partnership"],
  ["other", "Something else"],
];

/** "Questions? Connect with us": saves a support ticket with the page, device and property attached. */
export default function ContactForm({ initialTopic = "question", fromPage }: { initialTopic?: SupportTopic; fromPage?: string | null }) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [topic, setTopic] = useState<SupportTopic>(initialTopic);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => setTopic(initialTopic), [initialTopic]);
  useEffect(() => {
    // Signed in? Fill in the email so they don't have to.
    createClient()
      .auth.getSession()
      .then(({ data }) => {
        const e = data.session?.user.email;
        if (e) setEmail((cur) => cur || e);
      })
      .catch(() => {});
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setError("Please enter a valid email so we can reply.");
    if (!message.trim()) return setError("Please tell us a little about it.");
    setBusy(true);
    setError(null);
    let propertyId: string | null = null;
    try {
      propertyId = sessionStorage.getItem("ct:session-property") ?? localStorage.getItem("ct:propertyId");
    } catch {}
    const { error } = await createClient()
      .from("support_tickets")
      .insert({
        name: name.trim() || null,
        email: email.trim().toLowerCase(),
        topic,
        message: message.trim().slice(0, 5000),
        page: (fromPage || null)?.slice(0, 500) ?? null,
        device: device().slice(0, 500),
        property_id: propertyId,
      });
    setBusy(false);
    if (error) {
      if (!navigator.onLine || /fetch|network/i.test(error.message)) return setError("No signal right now. Please try again when you're back in range.");
      return setError("Sorry, that didn't send. Please try again, or email hello@coveytracker.com.");
    }
    setSent(true);
  }

  if (sent)
    return (
      <div className="rounded-xl bg-forest-light p-4 text-sm text-forest-dark" role="status">
        <div className="flex items-center gap-2 font-semibold">
          <Icon name="check_circle" /> Thanks, we got it.
        </div>
        <p className="mt-1">We&apos;ll reply to {email.trim()}.</p>
        <button type="button" className="mt-2 text-xs font-semibold underline" onClick={() => (setSent(false), setMessage(""))}>
          Send another
        </button>
      </div>
    );

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="label">Your name</span>
          <input className="input" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={200} />
        </label>
        <label className="block">
          <span className="label">Email</span>
          <input className="input" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" maxLength={320} />
        </label>
      </div>
      <label className="block">
        <span className="label">What&apos;s it about?</span>
        <select className="input" value={topic} onChange={(e) => setTopic(e.target.value as SupportTopic)}>
          {TOPICS.map(([v, label]) => (
            <option key={v} value={v}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="label">Message</span>
        <textarea
          className="input"
          rows={5}
          required
          maxLength={5000}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder={
            topic === "problem"
              ? "What were you doing, and what happened? (We'll see which page and phone type you're on.)"
              : topic === "research"
                ? "Tell us about your organization and what you'd like to study."
                : "How can we help?"
          }
        />
      </label>
      {error && <p className="text-sm text-red-700">{error}</p>}
      <button className="btn-primary w-full sm:w-auto" disabled={busy}>
        <Icon name="send" /> {busy ? "Sending…" : "Send"}
      </button>
    </form>
  );
}
