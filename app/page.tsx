import Image from "next/image";
import Link from "next/link";
import Icon from "@/components/Icon";
import WaitlistForm from "@/components/WaitlistForm";
import { USE_CASES } from "@/lib/useCases";

export const metadata = {
  title: "CoveyTracker · Wild quail intelligence",
  description:
    "Wild quail intelligence: conservation, management and sporting tools for quail plantations and private lands. Private beta.",
};

const FEATURES: [string, string, string][] = [
  [
    "my_location",
    "Mark coveys in the field",
    "Two big buttons, one hand. Every covey find and dog contact is GPS-stamped as it happens.",
  ],
  [
    "cloud_off",
    "Works with no signal",
    "Everything saves on the phone and uploads when you're back in range. Save the property's maps for offline use.",
  ],
  [
    "pets",
    "Dog performance",
    "Contacts, hours and contacts per hour for every dog, ranked by season.",
  ],
  [
    "polyline",
    "Courses on the map",
    "Outline parcels and courses from Google Earth, onX or Garmin files, or draw them. Acres calculated for you.",
  ],
  [
    "partly_cloudy_day",
    "Weather & scenting",
    "Conditions filled in automatically, a scenting rating, and which courses are producing the most coveys per hour.",
  ],
  [
    "speed",
    "Harvest budgets",
    "Fall covey counts set the population; see each course's harvest against a sustainable budget.",
  ],
  [
    "explore",
    "Scout and plan new ground",
    "No courses or dogs yet? Map coveys and habitat needs as you walk, and get covey hotspots and a development plan.",
  ],
  [
    "summarize",
    "Owner-ready reports",
    "Weekly, monthly and season reports against last year, with an outlook and recommendations. PDF, email or spreadsheet.",
  ],
  [
    "history",
    "Records that stay with the land",
    "Managers and dog men come and go; every hunt, count and plan stays with the property for the next season.",
  ],
];

export default function Home() {
  return (
    <div className="min-h-screen bg-sand">
      <header className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
        <Link href="/" className="flex items-center gap-2">
          <Image
            src="/logo-mark.png"
            alt=""
            width={40}
            height={40}
            className="h-10 w-10"
          />
          <span className="font-display text-lg">CoveyTracker</span>
        </Link>
        <nav className="ml-auto flex items-center gap-1">
          <Link
            href="/demo"
            className="btn-ghost hidden min-h-0 py-2 text-sm sm:inline-flex"
          >
            See the demo
          </Link>
          <Link
            href="/login"
            className="btn-secondary min-h-0 px-3 py-2 text-sm"
          >
            <Icon name="login" className="text-[18px]" /> Beta sign-in
          </Link>
        </nav>
      </header>

      <main>
        {/* Hero */}
        <section className="mx-auto max-w-5xl px-4 pb-12 pt-6 text-center sm:pt-12">
          {/* Full logo for prominence on the home page; the square badge is used in the tab, header and app icon. */}
          <Image
            src="/logo-full.png"
            alt="CoveyTracker: wild quail intelligence for conservation, management and sporting"
            width={1000}
            height={708}
            priority
            className="mx-auto h-auto w-full max-w-sm sm:max-w-md"
          />
          <span className="mt-6 inline-block rounded-full bg-forest-light px-3 py-1 text-xs font-semibold uppercase tracking-wide text-forest-dark">
            Private beta
          </span>
          <p className="mt-4 text-sm font-semibold uppercase tracking-[0.18em] text-forest">
            Wild quail intelligence
          </p>
          <h1 className="mx-auto mt-2 max-w-2xl font-display text-3xl leading-tight text-ink sm:text-5xl">
            Better birds. Better hunts. Every season.
          </h1>
          <p className="mx-auto mt-4 max-w-xl text-base text-bark sm:text-lg">
            GPS covey mapping, dog performance and harvest analytics, built for
            the field and working where the signal doesn&apos;t.
          </p>
          <div className="mx-auto mt-6 flex max-w-sm flex-col gap-2 sm:max-w-none sm:flex-row sm:justify-center">
            <a href="#waitlist" className="btn-primary px-6">
              <Icon name="how_to_reg" /> Join the free beta
            </a>
            <Link href="/demo" className="btn-secondary px-6">
              <Icon name="play_circle" /> See how it works
            </Link>
          </div>
        </section>

        {/* Who it's for */}
        <section className="mx-auto max-w-5xl px-4 pb-12">
          <h2 className="text-center font-display text-2xl">Who it&apos;s for</h2>
          <div className="mt-5 grid gap-3 sm:grid-cols-2">
            {USE_CASES.map((u) => (
              <Link
                key={u.slug}
                href={`/for/${u.slug}`}
                className="card flex items-start gap-3 hover:border-forest"
              >
                <Icon name={u.icon} className="text-3xl text-forest" />
                <span className="min-w-0 flex-1">
                  <span className="font-display text-lg">{u.title}</span>
                  <span className="mt-0.5 block text-sm text-bark">{u.card}</span>
                </span>
                <Icon name="chevron_right" className="self-center text-bark" />
              </Link>
            ))}
          </div>
          <p className="mt-3 text-center text-sm text-bark">
            Waterfowl and deer are next, built with our testers.
          </p>
        </section>

        {/* Features */}
        <section className="border-y border-line bg-white/60">
          <div className="mx-auto grid max-w-5xl gap-4 px-4 py-12 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(([icon, title, text]) => (
              <div key={title} className="card">
                <Icon name={icon} className="text-3xl text-forest" />
                <h2 className="mt-2 font-display text-lg">{title}</h2>
                <p className="mt-1 text-sm text-bark">{text}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Field strip */}
        <section className="mx-auto max-w-5xl px-4 py-12">
          <div className="grid gap-6 rounded-3xl bg-forest p-6 text-white sm:grid-cols-3 sm:p-10">
            {[
              [
                "phone_iphone",
                "On the phone you already carry",
                "Add it to your home screen. No app store, no new gear.",
              ],
              [
                "groups",
                "For the whole crew",
                "Owners, managers and dog men, each with the right access.",
              ],
              [
                "lock",
                "Your data, protected",
                "Only your team and the CoveyTracker staff who run the service can see your records. We never sell your data.",
              ],
            ].map(([icon, t, d]) => (
              <div key={t}>
                <Icon name={icon} className="text-3xl text-[#e8d9a8]" />
                <h3 className="mt-2 font-display text-lg">{t}</h3>
                <p className="mt-1 text-sm text-white/80">{d}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Waitlist */}
        <section
          id="waitlist"
          className="mx-auto max-w-2xl scroll-mt-6 px-4 pb-16"
        >
          <div className="card p-6">
            <h2 className="text-center font-display text-2xl">
              Join the free beta
            </h2>
            <p className="mx-auto mb-5 mt-1 max-w-md text-center text-sm text-bark">
              We&apos;re opening CoveyTracker to testers a few at a time this
              season: plantations, land managers and hunters on public land or
              leases. It&apos;s free, and your feedback shapes what we build.
              Tell us a little about where you hunt and we&apos;ll be in touch.
            </p>
            <WaitlistForm />
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-6 text-xs text-bark">
          <span>© {new Date().getFullYear()} Rumph Advisory</span>
          <Link href="/demo" className="hover:underline">
            Demo
          </Link>
          <Link href="/for/dove-clubs" className="hover:underline">
            Dove clubs
          </Link>
          <Link href="/help" className="hover:underline">
            Help &amp; FAQ
          </Link>
          <Link href="/help#contact" className="hover:underline">
            Contact us
          </Link>
          <Link href="/login" className="hover:underline">
            Beta sign-in
          </Link>
        </div>
      </footer>
    </div>
  );
}
