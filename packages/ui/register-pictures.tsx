/*
 * The register's drawings of how a sale is made: flat shapes in the
 * business's colour, a lighter one of it and the ink, over an oval shadow.
 * They only decorate; the tile they stand in says the words.
 */

const box = "h-auto w-full";
const ACCENT = "fill-accent";
const SECOND = "fill-(--drawing-2)";
const SOFT = "fill-accent-soft";
const INK = "fill-ink";

/** A table laid for two, with a guest at it. */
export function TablePicture() {
  return (
    <svg
      viewBox="0 0 220 130"
      aria-hidden="true"
      className={`register-drawing ${box}`}
    >
      <ellipse cx="110" cy="119" rx="98" ry="8" className={SOFT} />
      {/* The empty chair. */}
      <path
        d="M22 44q0-5 5-5h5q5 0 5 5l3 33h21q4 0 4 4v4H30q-5 0-5-5z"
        className={ACCENT}
      />
      <path d="M31 85h4l-4 33h-4zM56 85h4l4 33h-4z" className={INK} />
      {/* The guest's chair, and the guest. */}
      <path
        d="M198 44q0-5-5-5h-5q-5 0-5 5l-3 33h-21q-4 0-4 4v4h34q5 0 5-5z"
        className={ACCENT}
      />
      <path d="M189 85h-4l4 33h4zM164 85h-4l-4 33h4z" className={INK} />
      <path d="M166 45q2-9 11-9t10 10l1 31h-26q-1-18 4-32z" className={INK} />
      <path d="M187 74q2 11-8 11h-22v30h-9V80q0-7 8-7z" className={SECOND} />
      <path d="M146 113h12v5h-15q0-4 3-5z" className={INK} />
      <path
        d="M170 48l-13 13-14-3"
        className="fill-none stroke-ink"
        strokeWidth="6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="175" cy="24" r="10" className="fill-(--drawing-skin)" />
      <path
        d="M164 22q-1-12 11-12 12 0 11 14l-5-6q-9 2-17 4z"
        className={INK}
      />
      {/* The table, a plant in a pot and a cup. */}
      <rect x="62" y="62" width="88" height="7" rx="3.5" className={SECOND} />
      <path d="M72 69h4l-6 49h-4zM136 69h4l6 49h-4z" className={INK} />
      <path d="M92 50h16l-2 12H94z" className={ACCENT} />
      <path
        d="M100 50q-1-16-12-18 0 14 12 18zM100 50q1-20 13-22 1 17-13 22z"
        className="fill-success"
      />
      <path d="M124 53h11v6q0 3-3 3h-5q-3 0-3-3z" className={INK} />
    </svg>
  );
}

/** A paper bag, folded at the top, with its label. */
export function BagPicture() {
  return (
    <svg
      viewBox="0 0 220 130"
      aria-hidden="true"
      className={`register-drawing ${box}`}
    >
      <ellipse cx="110" cy="119" rx="60" ry="8" className={SOFT} />
      <path
        d="M93 38V27q0-15 17-15t17 15v11"
        className="fill-none stroke-ink"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path
        d="M78 34h64q4 0 4 4l5 75q0 6-6 6H75q-6 0-6-6l5-75q0-4 4-4z"
        className={SECOND}
      />
      <path d="M133 34h9q4 0 4 4l5 75q0 6-6 6h-9z" className="fill-ink/15" />
      <circle cx="93" cy="44" r="3" className={INK} />
      <circle cx="127" cy="44" r="3" className={INK} />
      <circle cx="108" cy="80" r="17" className="fill-surface" />
      <path
        d="M100 80l6 6 11-12"
        className="fill-none stroke-accent"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** A desk phone, its handset lifted and ringing. */
export function CallPicture() {
  return (
    <svg
      viewBox="0 0 220 130"
      aria-hidden="true"
      className={`register-drawing ${box}`}
    >
      <ellipse cx="110" cy="119" rx="66" ry="8" className={SOFT} />
      <path
        d="M74 66h72q6 0 8 6l10 36q3 10-7 10H63q-10 0-7-10l10-36q2-6 8-6z"
        className={SECOND}
      />
      <circle cx="110" cy="92" r="18" className="fill-surface" />
      <circle cx="110" cy="92" r="6" className={ACCENT} />
      <path d="M95 58h8v10h-8zM117 58h8v10h-8z" className={INK} />
      <g transform="rotate(-9 110 40)">
        <path
          d="M58 46q0-24 52-24t52 24v6q0 6-6 6h-15q-6 0-6-6v-6q-10-4-25-4t-25 4v6q0 6-6 6H64q-6 0-6-6z"
          className={ACCENT}
        />
      </g>
      <path
        d="M176 24q8 8 7 20M187 14q13 13 11 33"
        className="fill-none stroke-(--drawing-2)"
        strokeWidth="4.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
