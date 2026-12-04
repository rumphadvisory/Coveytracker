import Image from "next/image";
import Link from "next/link";
import Icon from "@/components/Icon";
import WaitlistForm from "@/components/WaitlistForm";
import { cleanFrom, signupSource, sourceLabel } from "@/lib/signupSource";

export const metadata = {
  title: "Join the CoveyTracker beta",
  description:
    "Free beta for quail plantations, land managers and public-land hunters. Engaged testers keep every feature for good.",
};

const GETS: [string, string, string][] = [
  [
    "forest",
    "Conservation and game management in one place",
    "Coveys, counts, burns, mowing, food plots and harvest budgets on one map, season after season.",
  ],
  [
    "pets",
    "Hunt and sport dog intelligence",
    "GPS-marked finds, dog contacts per hour, Garmin tracks and scenting conditions for every hunt.",
  ],
  [
    "cloud_off",
    "Built for the field",
    "On the phone you already carry. Works with no signal and uploads when you're back in range.",
  ],
];

/**
 * Beta tester signup (share link for posts, bios and QR codes). Same waitlist as the home page, tagged
 * "beta" or "beta:<from>" so the Command center shows which link brought each tester in.
 */
export default function BetaPage({
  searchParams,
}: {
  searchParams: { from?: string | string[] };
}) {
  const from = cleanFrom(searchParams.from);
  const source = signupSource("beta", from);
  const heard = from ? sourceLabel(source).replace(/^\/beta · /, "") : "";

  return (
    <div className="min-h-screen bg-sand">
      <header className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-3">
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
        <nav className="ml-auto">
          <Link
            href="/login"
            className="btn-secondary min-h-0 px-3 py-2 text-sm"
          >
            <Icon name="login" className="text-[18px]" /> Beta sign-in
          </Link>
        </nav>
      </header>

      <main className="mx-auto max-w-3xl space-y-6 px-4 pb-16 pt-4">
        <section className="text-center">
          <span className="inline-block rounded-full bg-forest-light px-3 py-1 text-xs font-semibold uppercase tracking-wide text-forest-dark">
            Free beta · now inviting testers
          </span>
          <h1 className="mx-auto mt-3 max-w-xl font-display text-3xl leading-tight text-ink sm:text-4xl">
            Become a CoveyTracker beta tester
          </h1>
          <p className="mx-auto mt-3 max-w-lg text-bark">
            One app for quail hunting, management and sport. For plantations,
            land managers, and hunters on public land or leases. It&apos;s free,
            and your feedback shapes what we build.
          </p>
        </section>

        <section className="grid gap-3 sm:grid-cols-3">
          {GETS.map(([icon, t, d]) => (
            <div key={t} className="card">
              <Icon name={icon} className="text-3xl text-forest" />
              <h2 className="mt-2 font-display text-base leading-snug">{t}</h2>
              <p className="mt-1 text-sm text-bark">{d}</p>
            </div>
          ))}
        </section>

        <section className="rounded-3xl bg-forest p-5 text-white sm:p-7">
          <div className="flex items-start gap-3">
            <Icon
              name="workspace_premium"
              className="text-4xl text-[#e8d9a8]"
            />
            <div>
              <h2 className="font-display text-xl">
                Engaged testers keep every feature, for good
              </h2>
              <p className="mt-1 text-sm text-white/85">
                Complete setup, then log hunt or conservation activity every
                week or two for 2 months. That&apos;s it: we track it for you in
                the app.
              </p>
              <Link
                href="/help#beta-offer"
                className="mt-2 inline-block text-sm font-semibold text-[#e8d9a8] underline"
              >
                How the beta offer works
              </Link>
            </div>
          </div>
        </section>

        <section id="signup" className="card scroll-mt-6 p-6">
          <h2 className="text-center font-display text-2xl">Sign up to test</h2>
          <p className="mx-auto mb-5 mt-1 max-w-md text-center text-sm text-bark">
            We&apos;re adding testers a few at a time this season. Tell us a
            little about where you hunt and we&apos;ll email your invite.
          </p>
          <WaitlistForm source={source} heardFrom={heard} />
        </section>

        <p className="text-center text-sm text-bark">
          Already have an invite?{" "}
          <Link href="/login" className="font-semibold text-forest underline">
            Sign in with your email
          </Link>{" "}
          ·{" "}
          <Link href="/demo" className="font-semibold text-forest underline">
            See the demo
          </Link>
        </p>
      </main>
    </div>
  );
}
