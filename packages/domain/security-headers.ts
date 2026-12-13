import { TURNSTILE_ORIGIN } from "./turnstile";

/**
 * What every response says to the browser about itself (the security check
 * of 8 November 2026, #80), read by next.config.ts on every host the app
 * answers on, conceptapp.co.il and conceptapp-v2.vercel.app alike.
 *
 * The content policy says who frames whom (`PAGE_CONTENT_POLICY`): no other
 * site may show the app in a frame, so nobody can lay a page over its
 * buttons, and the app shows in a frame only its own pages and Cloudflare's
 * "אני לא רובוט" check (P9b). A full policy (scripts, styles, images) would
 * need a nonce on every Next.js inline script and so every page rendered
 * per request; until that is worth it, the rest stays the browser's
 * default, which loads Cloudflare's script as it is.
 */

/**
 * The content policy of every page: framed by nobody, framing only the site
 * and Cloudflare's check. A `script-src` or `default-src` added one day
 * must let Cloudflare's script in too (tooling/security-headers.test.ts).
 */
export const PAGE_CONTENT_POLICY = [
  "frame-ancestors 'none'",
  `frame-src 'self' ${TURNSTILE_ORIGIN}`,
  // Three that need no nonce (the security check of 11 December 2026): no
  // base element at all (the app draws none, so an injected one can't send its
  // relative links and scripts elsewhere), no plugin content, and a form (or a server action's post) goes only to the
  // app itself, so markup slipped into a page can't post a typed code away.
  "base-uri 'none'",
  "object-src 'none'",
  "form-action 'self'",
].join("; ");

/**
 * What the app may ask the device for, and only on its own pages, never in
 * a frame: the camera for the clock's QR scanner (`@ui/use-qr-camera`), the
 * screen kept on while the clock's code is shown (`@ui/use-wake-lock`), and
 * full screen for the code (`/clock/code`, and a clock station's `/station`),
 * and the device's share sheet for the schedule and the availability
 * reminder (`@ui/share-sheet`). The rest is off for everyone.
 * Notifications on the phone (Web Push) are not a feature of this header:
 * the person allows them in the browser.
 */
export const PERMISSIONS_POLICY = [
  "camera=(self)",
  "screen-wake-lock=(self)",
  "fullscreen=(self)",
  "web-share=(self)",
  "microphone=()",
  "geolocation=()",
  "payment=()",
  "usb=()",
].join(", ");

export type Header = { key: string; value: string };

/** On every response. */
export const SECURITY_HEADERS: readonly Header[] = [
  { key: "Content-Security-Policy", value: PAGE_CONTENT_POLICY },
  // The same for browsers that predate frame-ancestors.
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Another site sees where a visitor came from, never the path: an invite
  // link's token stays out of anyone else's logs.
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: PERMISSIONS_POLICY },
  // HTTPS only, for two years, on the host that answered. No
  // includeSubDomains and no preload: other names under the same domain
  // (v1's among them) are not this app's to decide.
  { key: "Strict-Transport-Security", value: "max-age=63072000" },
  // A page another site opened, or one that opened another site (WhatsApp's
  // share, a document), keeps no handle on the other's window.
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
];

/**
 * Paths kept out of search: the design gallery with its mock screens, and
 * invite links, each a token for one person. Each response under them says
 * `noindex` (below), as their page metadata does. `app/robots.ts` leaves
 * them crawlable on purpose: a crawler has to fetch a page to see its
 * noindex, and one told not to fetch it may still list the bare address.
 */
export const OUT_OF_SEARCH = ["/design", "/join"] as const;

export const NOINDEX: Header = {
  key: "X-Robots-Tag",
  value: "noindex, nofollow",
};

/**
 * The service worker (public/sw.js), as the PWA guide serves it: always
 * fetched fresh, so a change reaches phones on their next visit, and able to
 * load nothing but itself.
 */
const SERVICE_WORKER: Header[] = [
  { key: "Content-Type", value: "application/javascript; charset=utf-8" },
  { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
  {
    key: "Content-Security-Policy",
    value: "default-src 'self'; script-src 'self'",
  },
];

/**
 * The routes that serve files people sent (chat's pictures from C4, its PDFs
 * from C5, official documents and the office's download of them from C7).
 * Nothing scans them for viruses on the free plan, so none is ever a page of
 * the app's origin: even a file a browser chose to render runs no script,
 * loads nothing, sits in no frame, and no other site may embed it. Each route
 * also sets these itself, so whichever of the two a response keeps says the
 * same.
 */
export const FILE_ROUTES = ["/chat-files", "/document-files"] as const;

/** The content policy of a served file: nothing at all, in a sandbox. */
export const FILE_CONTENT_POLICY =
  "default-src 'none'; sandbox; frame-ancestors 'none'";

export const FILE_HEADERS: readonly Header[] = [
  { key: "Content-Security-Policy", value: FILE_CONTENT_POLICY },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
];

export type HeaderRule = { source: string; headers: Header[] };

/**
 * next.config.ts's `headers()`. When two rules set the same header on a
 * path, the later one wins, so the service worker's own content policy and
 * the file routes' come after the one for every page.
 */
export function headerRules(): HeaderRule[] {
  return [
    { source: "/:path*", headers: [...SECURITY_HEADERS] },
    ...OUT_OF_SEARCH.map((path) => ({
      source: `${path}/:path*`,
      headers: [NOINDEX],
    })),
    ...FILE_ROUTES.map((path) => ({
      source: `${path}/:path*`,
      headers: [...FILE_HEADERS],
    })),
    { source: "/sw.js", headers: SERVICE_WORKER },
  ];
}
