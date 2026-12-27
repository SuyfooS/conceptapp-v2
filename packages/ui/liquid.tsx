"use client";

import {
  type ComponentProps,
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
} from "react";
import { cn } from "./cn";

/** How far in from its edge the glass bends what is behind it, in pixels. */
const RIM = 22;
/** How far it moves it there. */
const BEND = 46;
/** A new size waits for the screen to come in before it is worked out. */
const AFTER_ENTRY = 220;

/**
 * What the lens does to each point of a rounded box: red moves it sideways,
 * green up and down, and grey leaves it. Only the rim bends, toward the middle.
 */
function lensMap(width: number, height: number, radius: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const image = context.createImageData(width, height);
  const r = Math.min(radius, width / 2, height / 2);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = x + 0.5 - width / 2;
      const dy = y + 0.5 - height / 2;
      const cx = Math.abs(dx) - (width / 2 - r);
      const cy = Math.abs(dy) - (height / 2 - r);
      const corner = Math.hypot(Math.max(cx, 0), Math.max(cy, 0));
      const inside = r - corner - Math.min(Math.max(cx, cy), 0);
      const force = Math.max(0, 1 - Math.max(inside, 0) / RIM) ** 2;
      // Straight in from the nearest edge, and around the corners.
      const nx = corner > 0 ? Math.max(cx, 0) / corner : cx > cy ? 1 : 0;
      const ny = corner > 0 ? Math.max(cy, 0) / corner : cx > cy ? 0 : 1;
      const at = (y * width + x) * 4;
      image.data[at] = 128 - Math.sign(dx) * nx * force * 127;
      image.data[at + 1] = 128 - Math.sign(dy) * ny * force * 127;
      image.data[at + 2] = 128;
      image.data[at + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  return canvas.toDataURL();
}

/** Each size is drawn once: a screen seen before opens with its glass ready. */
const drawn = new Map<string, string>();

type Lens = { map: string; width: number; height: number };

/**
 * Glass that bends what is behind its edge, as Apple's Liquid Glass does, for
 * the few things that float over the register's backdrop. The bend is drawn
 * where the browser can (Chrome and Edge, on Android and Windows); elsewhere,
 * and before it is measured, it is the `liquid` utility alone: the same blur,
 * light and rim. A device that asks for less transparency or more contrast
 * gets a plain surface.
 */
export function LiquidGlass({
  className,
  children,
  ...props
}: ComponentProps<"div"> & { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const id = useId().replace(/[^a-zA-Z0-9]/g, "");
  const [lens, setLens] = useState<Lens | null>(null);
  useEffect(() => {
    const node = box.current;
    if (
      !node ||
      // Only Chromium takes a filter of the page's own behind an element.
      !("userAgentData" in navigator) ||
      window.matchMedia(
        "(prefers-reduced-transparency: reduce), (prefers-contrast: more)",
      ).matches
    ) {
      return;
    }
    let idle: ReturnType<typeof setTimeout> | undefined;
    const measure = new ResizeObserver(() => {
      clearTimeout(idle);
      const width = node.offsetWidth;
      const height = node.offsetHeight;
      if (width === 0 || height === 0) return;
      const radius = Number.parseFloat(getComputedStyle(node).borderRadius);
      const size = `${width} ${height} ${radius}`;
      const ready = drawn.get(size);
      if (ready) {
        setLens({ map: ready, width, height });
        return;
      }
      // Never in the way of the press that opened the screen.
      idle = setTimeout(() => {
        const map = lensMap(width, height, radius || 0);
        if (!map) return;
        drawn.set(size, map);
        setLens({ map, width, height });
      }, AFTER_ENTRY);
    });
    measure.observe(node);
    return () => {
      clearTimeout(idle);
      measure.disconnect();
    };
  }, []);
  return (
    <div
      ref={box}
      className={cn("liquid", className)}
      style={
        lens
          ? { backdropFilter: `blur(3px) url(#${id}) saturate(170%)` }
          : undefined
      }
      {...props}
    >
      {lens ? (
        <svg aria-hidden="true" className="pointer-events-none absolute size-0">
          <filter
            id={id}
            x="0"
            y="0"
            width={lens.width}
            height={lens.height}
            filterUnits="userSpaceOnUse"
            colorInterpolationFilters="sRGB"
          >
            <feImage
              href={lens.map}
              x="0"
              y="0"
              width={lens.width}
              height={lens.height}
              result="map"
            />
            <feDisplacementMap
              in="SourceGraphic"
              in2="map"
              scale={BEND}
              xChannelSelector="R"
              yChannelSelector="G"
            />
          </filter>
        </svg>
      ) : null}
      {children}
    </div>
  );
}

/**
 * What the glass floats over: wide soft folds in the business's own hue, light
 * by day and deep by night. Quiet and blurred behind a screen of work, where
 * the content leads. Decoration only, fixed behind the page, inside an `isolate` wrapper.
 */
export function LiquidBackdrop({ quiet = false }: { quiet?: boolean }) {
  const id = useId();
  const shade =
    "absolute inset-0 size-full transition-opacity duration-200 will-change-[opacity]";
  const fold = (name: string, from: string, to: string) => (
    <linearGradient id={`${id}${name}`} x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" style={{ stopColor: `var(${from})` }} />
      <stop offset="1" style={{ stopColor: `var(${to})` }} />
    </linearGradient>
  );
  const folds = (
    <>
      <path
        d="M0 0H1440V250C1180 90 960 130 720 260S240 470 0 330Z"
        fill={`url(#${id}b)`}
      />
      <path
        d="M1440 150C1190 60 1010 190 830 350S400 640 0 470V690C380 820 700 700 900 520S1240 300 1440 420Z"
        fill={`url(#${id}a)`}
      />
      <path
        d="M1440 470C1230 380 1080 480 920 630S460 900 120 900H1440Z"
        fill={`url(#${id}c)`}
      />
    </>
  );
  return (
    <div
      aria-hidden="true"
      className="liquid-backdrop pointer-events-none fixed inset-0 -z-10 overflow-hidden bg-bg"
    >
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
        className={cn(shade, quiet && "opacity-0")}
      >
        <defs>
          {fold("a", "--fold-1", "--fold-3")}
          {fold("b", "--fold-2", "--fold-4")}
          {fold("c", "--fold-3", "--fold-1")}
        </defs>
        {folds}
      </svg>
      {/* The quiet one is a picture of its own, blurred once as it is drawn
          and only faded after, so nothing is blurred again on a press. */}
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
        className={cn(shade, quiet ? "opacity-70" : "opacity-0")}
      >
        <filter id={`${id}soft`} x="-10%" y="-10%" width="120%" height="120%">
          <feGaussianBlur stdDeviation="40" />
        </filter>
        <g
          filter={`url(#${id}soft)`}
          // Past every edge, so the blur has something to take there.
          transform="translate(-144 -90) scale(1.2)"
        >
          {folds}
        </g>
      </svg>
    </div>
  );
}

/** One stretch of the flowing folds, in pixels, whatever the screen's size. */
const STRETCH = { width: 1200, height: 900 };
/** As wide as a desktop gets, in stretches. */
const ACROSS = 3;

/**
 * An edge of a fold: it falls one stretch's height across one stretch's
 * width, and leaves each stretch at the angle it enters the next, so it goes
 * on with no seam.
 */
function edge(top: number, bend: number, back: boolean) {
  const { width, height } = STRETCH;
  const parts = Array.from({ length: ACROSS }, (_, i) => {
    const x = i * width;
    const y = top - i * height;
    const near = `${x + 440} ${y - bend}`;
    const far = `${x + width - 440} ${y - height + bend}`;
    return back
      ? `C${far} ${near} ${x} ${y}`
      : `C${near} ${far} ${x + width} ${y - height}`;
  });
  return back ? parts.reverse().join("") : parts.join("");
}

function foldPath(top: number, thick: number) {
  const right = ACROSS * STRETCH.width;
  const end = top + thick - ACROSS * STRETCH.height;
  return `M0 ${top}${edge(top, 60, false)}L${right} ${end}${edge(top + thick, 150, true)}Z`;
}

/**
 * The folds for a page that scrolls: a part of the page and not fixed behind
 * it, so they move with what lies on them, and drawn on for as long as the
 * page is. Their size never follows the window's: a phone's browser changes
 * its height as its address bar hides, and folds stretched to it jump. The
 * quiet ones are soft clouds of the same hue, plain gradients that repeat.
 * Decoration only, inside a `relative isolate` wrapper as tall as the page.
 */
export function LiquidFlow({ quiet = false }: { quiet?: boolean }) {
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const [stretches, setStretches] = useState(4);
  useEffect(() => {
    const node = box.current;
    if (!node) return;
    const measure = new ResizeObserver(() => {
      const needed = Math.ceil(node.offsetHeight / STRETCH.height) + 1;
      setStretches((drawn) => Math.max(drawn, needed));
    });
    measure.observe(node);
    return () => measure.disconnect();
  }, []);
  return (
    <div
      ref={box}
      aria-hidden="true"
      className={cn(
        "liquid-backdrop pointer-events-none absolute inset-0 -z-10 animate-[page-in_180ms_var(--ease-calm)] overflow-hidden bg-bg",
        quiet && "liquid-clouds",
      )}
    >
      {quiet ? null : (
        <svg aria-hidden="true" className="absolute inset-0 size-full">
          <defs>
            {(
              [
                ["a", "--fold-1", "--fold-3"],
                ["b", "--fold-2", "--fold-4"],
              ] as const
            ).map(([name, from, to]) => (
              <linearGradient
                key={name}
                id={`${id}${name}`}
                gradientUnits="userSpaceOnUse"
                x1="0"
                y1="0"
                x2={STRETCH.width / 2}
                y2="0"
                spreadMethod="reflect"
              >
                <stop offset="0" style={{ stopColor: `var(${from})` }} />
                <stop offset="1" style={{ stopColor: `var(${to})` }} />
              </linearGradient>
            ))}
          </defs>
          {Array.from({ length: stretches + ACROSS }, (_, i) => {
            const top = i * STRETCH.height;
            return (
              // Each is the same fold, one stretch further down.
              // biome-ignore lint/suspicious/noArrayIndexKey: see above
              <g key={i}>
                <path d={foldPath(top + 40, 330)} fill={`url(#${id}b)`} />
                <path d={foldPath(top + 480, 300)} fill={`url(#${id}a)`} />
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}
