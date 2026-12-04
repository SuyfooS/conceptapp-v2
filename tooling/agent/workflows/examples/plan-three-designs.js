export const meta = {
  name: 'plan-f3-pay-payload',
  description: 'Plan fix F3 (the /clock/pay payload at 300): measure where the 7.2 MB comes from, three approaches, judges, one plan',
  phases: [
    { title: 'Where', detail: 'what the 7.2 MB is made of' },
    { title: 'Approaches', detail: 'three independent designs' },
    { title: 'Judge', detail: 'score and write one plan' },
  ],
}

const REPO = (typeof args === 'object' && args && args.repo) || '.' // the main checkout's path
const FACTS = `ConceptApp v2 at ${REPO} (main 9f7343fd; Next.js 16.4.6 with cacheComponents, React 19; read CLAUDE.md, AGENTS.md and node_modules/next/dist/docs before relying on Next behaviour). The 300-person measuring (measure/, docs/measure.md; latest run 46422159653) shows /clock/pay (hours for pay) at 300 people: "the page and its data, opened, on every device: 7.2MB (fine up to 1.0MB)", ready after 11.8 s on the slowed phone; last month (closed) 7.3MB; as the owner 7.2MB. The measuring plan's one line: "F3. /clock/pay sends only totals to the client and loads one person's days when their sheet opens (app/(app)/clock/pay/pay-table.tsx:81-88, pay-view.tsx:436)". F4 (#313) already fixed the server-side reads (pay-hours.ts reads the window once). The screen: app/(app)/clock/pay/page.tsx, pay.ts, pay-view.tsx (phone, tablet and desktop shapes, switched with md:hidden / hidden md:block xl:hidden / hidden xl:block as CLAUDE.md asks), pay-table.tsx (the desktop table with a person's month in a sheet), pay-parts.tsx, person-pay-view.tsx and the [person] route (a person's own page), close-month.tsx, export. Read-only: never edit files, never run builds, Docker, a dev server or the database.`

const WHERE = {
  type: 'object',
  properties: {
    breakdown: { type: 'array', items: { type: 'string' }, description: 'what makes up the 7.2 MB: HTML vs RSC payload, per shape, per prop, with estimated bytes at 300 people and how the measuring counts it (file:line)' },
    duplication: { type: 'string', description: 'is the same data serialized more than once (per shape, per client component, in HTML and RSC)?' },
    days: { type: 'string', description: 'how big each person-month of days is and what fields it carries' },
    otherScreens: { type: 'string', description: 'whether availability, team, clock team and the console (4-5 MB) share the same cause, briefly' },
  },
  required: ['breakdown', 'duplication', 'days', 'otherScreens'],
}

phase('Where')
const where = await agent(`${FACTS}

Find exactly what the 7.2 MB is. Read how the measuring counts "the page and its data, opened" (measure/: the collector and the size metric) so you know whether it is HTML, the RSC flight payload, JS, or all of them, compressed or decoded. Then read the pay screen's server and client components and work out, for 300 people over a month (the test business's shape: measure/scale/shape.ts), how many bytes each prop carries into the client: the people, each person's days, rates, notes, totals, and whether the three device shapes each serialize the same data again (for example the same array passed to three client components, or a client component rendered three times). Give numbers and file:line.`, { label: 'where', phase: 'Where', schema: WHERE })

const APPROACHES = [
  { key: 'lazy-sheet', brief: 'Totals only in the page; one person\'s days fetched when their sheet opens (a route handler or server action under the viewer\'s session, with the same access checks; a loading state inside the sheet; prefetch on pointer-down or focus so it feels instant).' },
  { key: 'route-sheet', brief: 'The person\'s month becomes server-rendered on demand: reuse the existing [person] route, for example the desktop sheet as an intercepting/parallel route or the row linking to the person\'s page, so the list page carries totals only and a person\'s days are rendered on the server only when opened.' },
  { key: 'dedupe-compact', brief: 'Keep everything client-side but stop sending it more than once and send it compactly: one client island holding the data for all three shapes, days encoded as compact arrays or derived on the client from fewer fields, no duplicated props, and measure whether that alone gets under 1 MB at 300.' },
]
const APPROACH = {
  type: 'object',
  properties: {
    design: { type: 'string', description: 'the approach in detail: files, components, data flow, what the person sees when opening a sheet (and on phone, tablet, desktop)' },
    bytesAt300: { type: 'string', description: 'estimated payload at 300 after the change, with the arithmetic' },
    ux: { type: 'string', description: 'what changes for the manager or accountant: a wait when opening a person, offline/slow network behaviour, back button, print/export unaffected' },
    risks: { type: 'array', items: { type: 'string' } },
    tests: { type: 'string' },
    size: { type: 'string', description: 'how big the PR is' },
  },
  required: ['design', 'bytesAt300', 'ux', 'risks', 'tests', 'size'],
}

phase('Approaches')
const designs = await parallel(APPROACHES.map((a) => () =>
  agent(`${FACTS}

What the 7.2 MB is made of (from a reader of the code; check what you rely on):
${JSON.stringify(where, null, 2)}

Design fix F3 with this approach: ${a.brief}
Hold to CLAUDE.md: one design system (packages/ui), Hebrew copy in messages, each screen's own shape per device with data and wording identical across shapes, Sheet for what opens over the content, motion only on state changes, touch targets 44px, the least technical person completes the task without help, every kind of business. What the screen shows must not change apart from what the approach needs (say exactly what). Payroll is sensitive: the same access rules (pay-access.ts) for any new read. Be concrete and honest about bytes.`,
    { label: 'approach:' + a.key, phase: 'Approaches', schema: APPROACH }).then((d) => d && { key: a.key, ...d })))

phase('Judge')
const usable = designs.filter(Boolean)
const plan = await agent(`You are the lead engineer and the design owner for ConceptApp v2. ${FACTS}

What the payload is made of:
${JSON.stringify(where, null, 2)}

Three designs for fix F3 came back:
${JSON.stringify(usable, null, 2)}

Read the code yourself where they disagree. Score each on: bytes at 300 (must get /clock/pay under 1 MB opened, or say how close), what the manager and accountant feel (no new waits where avoidable; a sheet that opens instantly at 20-40 people too), risk and size of the PR, fit with CLAUDE.md's design rules and the approved design target, and payroll access safety. Pick one (or a combination) and write the plan for ONE PR as a markdown document for a build agent: the cause with numbers, the design (files, components, data flow, per device), the new read and its access checks if any, what changes on screen if anything (in Hebrew copy keys if new), tests (unit, component, e2e at 390/820/1440 if the flow changes), the measuring (what the labelled run should show before and after; if the measuring needs a new metric, the place in measure/), the commits in order (a measure-only first commit if the cause needs confirming), risks, and what not to touch. Also say in one paragraph whether the heavy pages (availability, team, clock team, console at 4-5 MB) share the cause and should be a follow-up PR with the same pattern.`, { label: 'judge', phase: 'Judge' })
return { where, designs: usable, plan }