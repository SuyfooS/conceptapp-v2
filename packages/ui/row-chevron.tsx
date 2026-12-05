/**
 * The chevron at the end of a row that leads somewhere (ListRow, PersonRow):
 * lucide's `chevron-right` path (lucide-react 1.75.0) in an SVG of our own,
 * whose size, colour, stroke and right-to-left mirror are `.row-chevron` in
 * app/globals.css. lucide writes nine attributes and its classes on every
 * one, and a screen of people draws one per person per device shape. Hidden
 * from screen readers: the row's words say where it leads. Every other
 * chevron in the app is lucide's.
 */
export function RowChevron() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="row-chevron">
      <path d="m9 18 6-6-6-6" />
    </svg>
  );
}
