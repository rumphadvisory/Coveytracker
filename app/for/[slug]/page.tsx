import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import Icon from "@/components/Icon";
import { USE_CASES, findUseCase, type UseCase } from "@/lib/useCases";

export const dynamicParams = false;
export function generateStaticParams() {
  return USE_CASES.map((u) => ({ slug: u.slug }));
}

export function generateMetadata({ params }: { params: { slug: string } }) {
  const u = findUseCase(params.slug);
  return u ? { title: `CoveyTracker for ${u.title.toLowerCase()}`, description: u.intro } : {};
}

/** Public "Who it's for" page: what a place like yours does in the app, how to start, and a little field craft. */
export default function UseCasePage({ params }: { params: { slug: string } }) {
  const u = findUseCase(params.slug);
  if (!u) notFound();
  const others = USE_CASES.filter((x) => x.slug !== u.slug);
  return (
    <div className="min-h-screen bg-sand">
      <header className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3">
        <Link href="/" className="flex items-center gap-2">
          <Image src="/logo-mark.png" alt="" width={40} height={40} className="h-10 w-10" />
          <span className="font-display text-lg">CoveyTracker</span>
        </Link>
        <nav className="ml-auto flex items-center gap-1">
          <Link href="/demo" className="btn-ghost hidden min-h-0 py-2 text-sm sm:inline-flex">
            See the demo
          </Link>
          <Link href="/login" className="btn-secondary min-h-0 px-3 py-2 text-sm">
            <Icon name="login" className="text-[18px]" /> Beta sign-in
          </Link>
        </nav>
      </header>

      <main>
        <section className="mx-auto max-w-3xl px-4 pb-10 pt-6 sm:pt-10">
          <p className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.14em] text-forest">
            <Icon name={u.icon} /> For {u.title.toLowerCase()}
          </p>
          <h1 className="mt-2 font-display text-3xl leading-tight text-ink sm:text-4xl">{u.headline}</h1>
          <p className="mt-4 text-base text-bark sm:text-lg">{u.intro}</p>
          <div className="mt-6 flex flex-col gap-2 sm:flex-row">
            <Link href={`/beta?from=${u.from}`} className="btn-primary px-6">
              <Icon name="how_to_reg" /> Join the free beta
            </Link>
            <Link href="/demo" className="btn-secondary px-6">
              <Icon name="play_circle" /> See how it works
            </Link>
          </div>
        </section>

        {u.slug === "dove-clubs" && <DoveBoardSample />}

        <section className="border-y border-line bg-white/60">
          <div className="mx-auto max-w-5xl px-4 py-10">
            <h2 className="font-display text-2xl">How it works</h2>
            <ol className="mt-5 grid gap-4 sm:grid-cols-2">
              {u.steps.map((s, i) => (
                <li key={s.title} className="card flex gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-forest-light text-forest">
                    <Icon name={s.icon} />
                  </span>
                  <span>
                    <span className="font-semibold">
                      {i + 1}. {s.title}
                    </span>
                    <span className="mt-0.5 block text-sm text-bark">{s.text}</span>
                  </span>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <Tips u={u} />

        {u.coming && (
          <section className="mx-auto max-w-3xl px-4 pb-10">
            <div className="rounded-2xl border border-dashed border-line p-5">
              <h2 className="font-display text-xl">Building next, with our testers</h2>
              <ul className="mt-2 space-y-1 text-sm text-bark">
                {u.coming.map((c) => (
                  <li key={c} className="flex items-start gap-2">
                    <Icon name="schedule" className="mt-0.5 text-[18px] text-forest" /> {c}
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-sm">Beta testers tell us what matters most, and that goes first.</p>
            </div>
          </section>
        )}

        <section className="mx-auto max-w-5xl px-4 pb-12">
          <div className="rounded-3xl bg-forest p-6 text-white sm:p-10">
            <h2 className="font-display text-2xl">Try it free this season</h2>
            <p className="mt-2 max-w-xl text-sm text-white/80">
              On the phone you already carry, working with no signal. We&apos;re opening the beta a few places at a time, and engaged testers
              keep every feature for good.
            </p>
            <Link href={`/beta?from=${u.from}`} className="btn-secondary mt-4 px-6">
              Join the free beta <Icon name="arrow_forward" />
            </Link>
          </div>
          <h2 className="mt-10 font-display text-xl">Also for</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            {others.map((o) => (
              <Link key={o.slug} href={`/for/${o.slug}`} className="card flex items-start gap-3 hover:border-forest">
                <Icon name={o.icon} className="text-2xl text-forest" />
                <span>
                  <span className="font-semibold">{o.title}</span>
                  <span className="mt-0.5 block text-sm text-bark">{o.card}</span>
                </span>
              </Link>
            ))}
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-6 text-xs text-bark">
          <span>© {new Date().getFullYear()} Rumph Advisory</span>
          <Link href="/" className="hover:underline">
            Home
          </Link>
          <Link href="/demo" className="hover:underline">
            Demo
          </Link>
          <Link href="/help" className="hover:underline">
            Help &amp; FAQ
          </Link>
          <Link href="/login" className="hover:underline">
            Beta sign-in
          </Link>
        </div>
      </footer>
    </div>
  );
}

function Tips({ u }: { u: UseCase }) {
  return (
    <section className="mx-auto max-w-3xl px-4 py-10">
      <h2 className="flex items-center gap-2 font-display text-2xl">
        <Icon name="lightbulb" className="text-forest" /> From the field
      </h2>
      <div className="mt-4 space-y-3">
        {u.tips.map((t) => (
          <div key={t.title} className="card">
            <h3 className="font-semibold">{t.title}</h3>
            <p className="mt-1 text-sm text-bark">{t.text}</p>
          </div>
        ))}
      </div>
      <p className="mt-3 text-xs text-bark">General guidance; seasons, limits and baiting rules vary by state. Check your state wildlife agency.</p>
    </section>
  );
}

/** What the dove board looks like, on made-up fields (never a real club's). */
function DoveBoardSample() {
  const fields = [
    { name: "Upper field", ac: 4, crop: "Millet", ready: "Ready now", stands: 5, prep: "Mow strips · Aug 28", scout: "62 doves · feeding", trend: "up 30%" },
    { name: "Creek field", ac: 1.5, crop: "Sunflower", ready: "Ready in 6 days", stands: 3, prep: "Burn strips · Aug 30", scout: "18 doves · loafing", trend: "steady" },
    { name: "Pine edge", ac: 3.5, crop: "Millet + wheat", ready: "Ready now", stands: 4, prep: "All prep done", scout: "35 doves · flying over", trend: "down 20%" },
  ];
  return (
    <section className="mx-auto max-w-3xl px-4 pb-10" aria-label="Sample dove field board">
      <div className="rounded-3xl border border-line bg-white p-4 shadow-sm">
        <div className="flex items-center justify-between">
          <span className="font-display text-lg">Dove fields</span>
          <span className="text-xs text-bark">Sample · 3 fields · 9 ac · 12 stands</span>
        </div>
        <ul className="mt-3 space-y-2">
          {fields.map((f) => (
            <li key={f.name} className="rounded-xl border border-line p-3 text-sm">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold">
                  {f.name} · {f.ac} ac
                </span>
                <span className="rounded-full bg-[#fdf3d0] px-2 py-0.5 text-xs font-semibold text-[#8a6d1f]">{f.crop}</span>
              </div>
              <p className="mt-1 text-xs text-bark">
                {f.ready} · {f.stands} stands · Next: {f.prep}
              </p>
              <p className="text-xs text-bark">
                Last scout: {f.scout} · {f.trend}
              </p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
