"use client";

import { useMemo, useRef, useState } from "react";
import Icon from "./Icon";
import {
  mapPins,
  mapStats,
  type MapPlace,
  type Pin,
  type PinKind,
} from "@/lib/usMap";
import { US_STATE_PATHS } from "@/lib/usMapShapes";

const KIND: Record<PinKind, { color: string; label: string }> = {
  property: { color: "#3d6e38", label: "Land they manage" },
  public_land: { color: "#e76624", label: "Public land" },
  lease: { color: "#c98a2b", label: "Lease or guest" },
  preserve: { color: "#257de0", label: "Preserve" },
};
// Alaska and Hawaii insets add nothing to a quail map; places there are counted, not drawn.
const LOWER48 = Object.entries(US_STATE_PATHS).filter(
  ([c]) => c !== "AK" && c !== "HI",
);
const VIEW: [number, number, number, number] = [15, 0, 950, 600];

/** Zoom to where the pins are (the post image), keeping the map's shape; never tighter than ~55% of the US. */
export function fitView(pins: Pin[]): [number, number, number, number] {
  if (!pins.length) return VIEW;
  const xs = pins.map((p) => p.x);
  const ys = pins.map((p) => p.y);
  const pad = 70;
  let x0 = Math.min(...xs) - pad;
  const x1 = Math.max(...xs) + pad;
  let y0 = Math.min(...ys) - pad;
  const y1 = Math.max(...ys) + pad;
  const aspect = VIEW[2] / VIEW[3];
  let w = Math.max(x1 - x0, VIEW[2] * 0.55, (y1 - y0) * aspect);
  w = Math.min(w, VIEW[2]);
  const h = w / aspect;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  x0 = Math.min(Math.max(cx - w / 2, VIEW[0]), VIEW[0] + VIEW[2] - w);
  y0 = Math.min(Math.max(cy - h / 2, VIEW[1]), VIEW[1] + VIEW[3] - h);
  return [x0, y0, w, h];
}

type Theme = "light" | "dark";

/** The map itself, as an SVG. `share` blurs places and drops names; `theme` dark = the post image. */
function MapSvg({
  pins,
  active,
  theme,
  onOpen,
  svgRef,
}: {
  pins: Pin[];
  active: Set<string>;
  theme: Theme;
  onOpen?: (id: string) => void;
  svgRef?: React.Ref<SVGSVGElement>;
}) {
  const dark = theme === "dark";
  const max = Math.max(1, ...pins.map((p) => p.count));
  const view = dark ? fitView(pins) : VIEW;
  // Pins keep their size whatever the zoom; the post image gets bigger ones.
  const zoom = view[2] / VIEW[2];
  const z = zoom * (dark ? 1.5 : 1);
  return (
    <svg
      ref={svgRef}
      viewBox={view.join(" ")}
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label="Map of testers' places"
      className="h-auto w-full"
    >
      <defs>
        <radialGradient id="tm-glow">
          <stop
            offset="0%"
            stopColor={dark ? "#ffd27a" : "#e76624"}
            stopOpacity="0.55"
          />
          <stop
            offset="100%"
            stopColor={dark ? "#ffd27a" : "#e76624"}
            stopOpacity="0"
          />
        </radialGradient>
      </defs>
      <g>
        {LOWER48.map(([code, d]) => (
          <path
            key={code}
            d={d}
            fill={
              active.has(code)
                ? dark
                  ? "rgba(232,217,168,0.30)"
                  : "#dcebd6"
                : dark
                  ? "rgba(255,255,255,0.08)"
                  : "#efe9dc"
            }
            stroke={dark ? "rgba(255,255,255,0.35)" : "#ffffff"}
            strokeWidth={(dark ? 0.8 : 1) * zoom}
          >
            <title>{code}</title>
          </path>
        ))}
      </g>
      <g>
        {pins.map((p) => {
          const r = (p.count > 1 ? 5 + 7 * Math.sqrt(p.count / max) : 5.5) * z;
          const color =
            dark && p.kind === "property" ? "#7cc46f" : KIND[p.kind].color;
          return (
            <g
              key={p.key}
              className={onOpen && p.label ? "cursor-pointer" : undefined}
              onClick={() => onOpen?.(p.key)}
            >
              <circle cx={p.x} cy={p.y} r={r * 2.6} fill="url(#tm-glow)" />
              <circle
                cx={p.x}
                cy={p.y}
                r={r}
                fill={color}
                stroke="#ffffff"
                strokeWidth={1.6 * z}
              />
              {p.count > 1 && (
                <text
                  x={p.x}
                  y={p.y + 3.5 * z}
                  textAnchor="middle"
                  fontSize={10 * z}
                  fontWeight={700}
                  fill="#ffffff"
                  fontFamily="sans-serif"
                >
                  {p.count}
                </text>
              )}
              {p.label && <title>{p.label}</title>}
            </g>
          );
        })}
      </g>
    </svg>
  );
}

/** Command center → Map: every tester's place on a US map, plus a privacy-safe image to post. */
export default function TesterMap({
  places,
  people,
  onOpen,
}: {
  places: MapPlace[];
  people: number;
  onOpen: (id: string) => void;
}) {
  const [share, setShare] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const exportRef = useRef<SVGSVGElement>(null);
  const stats = useMemo(() => mapStats(places, people), [places, people]);
  const admin = useMemo(() => mapPins(places), [places]);
  const blurred = useMemo(() => mapPins(places, true), [places]);
  const active = useMemo(() => new Set(stats.stateList), [stats.stateList]);
  const shown = share ? blurred : admin;
  const kinds = [...new Set(shown.pins.map((p) => p.kind))] as PinKind[];

  async function download(w: number, h: number, name: string) {
    setErr(null);
    setBusy(name);
    try {
      const png = await renderPost(exportRef.current, w, h, stats, [
        ...new Set(blurred.pins.map((p) => p.kind)),
      ]);
      const a = document.createElement("a");
      a.href = png;
      a.download = `coveytracker-testers-${name}.png`;
      a.click();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't make the image.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        {[
          [stats.places, stats.places === 1 ? "place" : "places"],
          [stats.people, stats.people === 1 ? "tester" : "testers"],
          [stats.states, stats.states === 1 ? "state" : "states"],
        ].map(([n, l]) => (
          <div key={String(l)} className="card p-3 text-center">
            <div className="font-display text-2xl">{n}</div>
            <div className="text-xs text-bark">{l}</div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <div
          className="flex overflow-hidden rounded-xl border border-line text-sm"
          role="radiogroup"
          aria-label="Map view"
        >
          {[
            [false, "Admin view"],
            [true, "Share view"],
          ].map(([v, l]) => (
            <button
              key={String(l)}
              type="button"
              role="radio"
              aria-checked={share === v}
              onClick={() => setShare(v as boolean)}
              className={`px-3 py-1.5 ${share === v ? "bg-forest text-white" : "bg-white text-ink"}`}
            >
              {l as string}
            </button>
          ))}
        </div>
        <span className="text-xs text-bark">
          {share
            ? "Names hidden, spots blurred to about 50 km: safe to post."
            : "Exact spots with names: admins only. Tap a pin to open the account."}
        </span>
      </div>

      <section className="card p-2">
        <MapSvg
          pins={shown.pins}
          active={active}
          theme="light"
          onOpen={share ? undefined : onOpen}
        />
        <div className="flex flex-wrap gap-x-4 gap-y-1 px-2 pb-1 text-xs text-bark">
          {kinds.map((k) => (
            <span key={k} className="flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ background: KIND[k].color }}
              />{" "}
              {KIND[k].label}
            </span>
          ))}
          {shown.unmapped > 0 && (
            <span>{shown.unmapped} without a location yet (not shown)</span>
          )}
        </div>
      </section>

      {share && (
        <section className="card space-y-2">
          <h3 className="h-section flex items-center gap-2">
            <Icon name="photo_camera" className="text-forest" /> Post it
          </h3>
          <p className="text-sm text-bark">
            Download a branded image of this share view: {stats.places} places
            across {stats.states} states, no names or exact spots.
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="btn-primary min-h-0 py-2 text-sm"
              disabled={!!busy}
              onClick={() => download(1080, 1350, "post")}
            >
              <Icon name="download" />{" "}
              {busy === "post" ? "Making it…" : "Post image (4:5)"}
            </button>
            <button
              type="button"
              className="btn-secondary min-h-0 py-2 text-sm"
              disabled={!!busy}
              onClick={() => download(1080, 1920, "story")}
            >
              <Icon name="download" />{" "}
              {busy === "story" ? "Making it…" : "Story or reel (9:16)"}
            </button>
          </div>
          {err && <p className="text-xs text-red-700">{err}</p>}
          {/* The dark version drawn into the image (kept off screen). */}
          <div
            className="pointer-events-none fixed -left-[4000px] top-0 w-[950px]"
            aria-hidden
          >
            <MapSvg
              pins={blurred.pins}
              active={active}
              theme="dark"
              svgRef={exportRef}
            />
          </div>
        </section>
      )}
    </div>
  );
}

const fontOf = (cls: string) => {
  const el = document.createElement("span");
  el.className = cls;
  document.body.appendChild(el);
  const f = getComputedStyle(el).fontFamily;
  el.remove();
  return f;
};

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((ok, bad) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => bad(new Error("Couldn't load an image for the post."));
    img.src = src;
  });
}

/** Draw the post: brand green, logo, headline, the blurred map and the call to action. */
async function renderPost(
  svg: SVGSVGElement | null,
  w: number,
  h: number,
  s: ReturnType<typeof mapStats>,
  kinds: PinKind[],
): Promise<string> {
  if (!svg) throw new Error("The map isn't ready yet.");
  await document.fonts?.ready;
  const display = fontOf("font-display");
  const body = fontOf("font-sans");
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  const bg = g.createRadialGradient(
    w * 0.85,
    h * 0.1,
    0,
    w * 0.85,
    h * 0.1,
    h * 1.1,
  );
  bg.addColorStop(0, "#4f8a48");
  bg.addColorStop(0.38, "#3d6e38");
  bg.addColorStop(1, "#1f3b1c");
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);

  const pad = 90;
  // A story or reel: keep clear of Instagram's top and bottom bars.
  const story = h > w * 1.5;
  const oy = story ? 190 : 0;
  const logo = await loadImage("/icon-192.png");
  g.save();
  g.beginPath();
  g.roundRect(pad, 84 + oy, 64, 64, 14);
  g.clip();
  g.drawImage(logo, pad, 84 + oy, 64, 64);
  g.restore();
  g.fillStyle = "#ffffff";
  g.font = `30px ${display}`;
  g.textBaseline = "middle";
  g.fillText("CoveyTracker", pad + 82, 117 + oy);

  g.textBaseline = "alphabetic";
  g.fillStyle = "#e8d9a8";
  g.font = `700 20px ${body}`;
  const eyebrow = "WILD QUAIL CONSERVATION · FREE BETA";
  let x = pad;
  for (const ch of eyebrow) {
    g.fillText(ch, x, 230 + oy);
    x += g.measureText(ch).width + 3.6;
  }
  g.fillStyle = "#ffffff";
  g.font = `700 64px ${display}`;
  const headline =
    s.states > 1
      ? `Testers in ${s.states} states`
      : s.states === 1
        ? "Testers on the ground"
        : "Our beta testers";
  g.fillText(headline, pad, 310 + oy);
  g.fillStyle = "rgba(255,255,255,0.88)";
  g.font = `30px ${body}`;
  const parts = [`${s.places} ${s.places === 1 ? "place" : "places"}`];
  if (s.land) parts.push(`${s.land} managed for quail`);
  if (s.hunter) parts.push(`${s.hunter} public or leased`);
  g.fillText(parts.join(" · "), pad, 362 + oy);

  // The map, drawn from the off-screen dark SVG.
  const xml = new XMLSerializer().serializeToString(svg);
  const map = await loadImage(
    `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`,
  );
  const mw = story ? w - 40 : w - pad * 2 + 60;
  const mh = (mw * 600) / 950;
  const ctaTop = story ? h - 300 - 96 : h - 84 - 96;
  const room = ctaTop - 400 - oy - 60;
  const my = 400 + oy + Math.max(0, (room - mh) / 2);
  // Soft edges: the map fades into the background instead of ending in a hard box.
  const layer = document.createElement("canvas");
  layer.width = Math.round(mw);
  layer.height = Math.round(mh);
  const lg = layer.getContext("2d")!;
  lg.drawImage(map, 0, 0, mw, mh);
  lg.globalCompositeOperation = "destination-in";
  // An oval fade that reaches zero at the edges (scaled circle).
  lg.translate(mw / 2, mh / 2);
  lg.scale(mw / mh, 1);
  const fade = lg.createRadialGradient(0, 0, mh * 0.28, 0, 0, mh * 0.5);
  fade.addColorStop(0, "rgba(0,0,0,1)");
  fade.addColorStop(1, "rgba(0,0,0,0)");
  lg.fillStyle = fade;
  lg.fillRect(-mh, -mh, mh * 2, mh * 2);
  g.drawImage(layer, (w - mw) / 2, my);

  // Legend under the map: only the kinds of place on it.
  g.font = `22px ${body}`;
  g.textBaseline = "middle";
  const items = kinds.map((k) => ({
    k,
    label: KIND[k].label,
    color: k === "property" ? "#7cc46f" : KIND[k].color,
  }));
  const widths = items.map((i) => 26 + g.measureText(i.label).width);
  const total =
    widths.reduce((a, b) => a + b, 0) + 36 * Math.max(0, items.length - 1);
  let lx = (w - total) / 2;
  const ly = Math.min(my + mh + 26, ctaTop - 30);
  items.forEach((i, n) => {
    g.fillStyle = i.color;
    g.beginPath();
    g.arc(lx + 8, ly, 8, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "rgba(255,255,255,0.85)";
    g.fillText(i.label, lx + 26, ly);
    lx += widths[n] + 36;
  });
  g.textBaseline = "alphabetic";

  // Call to action.
  g.fillStyle = "#f6f1e7";
  g.beginPath();
  g.roundRect(pad, ctaTop, w - pad * 2, 96, 28);
  g.fill();
  g.fillStyle = "#22401f";
  g.font = `700 30px ${body}`;
  g.textBaseline = "middle";
  g.fillText("coveytracker.com", pad + 34, ctaTop + 48);
  const btn = "Join the free beta";
  g.font = `700 27px ${body}`;
  const bw = g.measureText(btn).width + 60;
  g.fillStyle = "#e76624";
  g.beginPath();
  g.roundRect(w - pad - 24 - bw, ctaTop + 18, bw, 60, 30);
  g.fill();
  g.fillStyle = "#ffffff";
  g.fillText(btn, w - pad - 24 - bw + 30, ctaTop + 49);
  return c.toDataURL("image/png");
}
