-- Roles R17b (docs/agent/plans/roles-depth-plan.md, 3.6): the templates name
-- their roles, so a new business starts with the ones its kind usually has
-- and nothing for the team to set up (20261209000400_template_roles.sql
-- writes them into a new business). Each template a version up. A business
-- already open never gets them: apply_template sets up only a new one. The
-- demos get them at their next reset, as a new business would.
--
-- The restaurant, the café and bar, and the shop each name one: אחראי/ת
-- משמרת, a worker who also runs and sends the lists and corrects the hours
-- (lists.manage, lists.send, clock.edit). The shop's schedule already has a
-- position by that name; the role is what that person can do.
--
-- Only roles that change what someone can do. A role that only names
-- workers (a cook, a barista) is left out: the schedule's positions and the
-- departments already say who is which. Writing to the whole team is left
-- out too: it needs the chat's moderation.
--
-- The general template names none: it is the one for any kind of business,
-- and its owner names their own (the test business of 300 that measures the
-- app at scale is made from it and names its shift lead itself).
--
-- Each key is one an owner switches per role, of a module the template
-- switches on, and held with what it requires (lists.send with lists.manage,
-- both with the lists' view, which workers hold by default).
-- @domain/templates' templateRoleProblem checks it, and
-- modules/templates.db.test.ts runs it on every template here.

update public.templates t
set version = t.version + 1,
  definition = t.definition || jsonb_build_object('roles', $json$
  [
    {"name": "אחראי/ת משמרת", "nameEn": "Shift lead", "base": "worker",
     "gives": ["lists.manage", "lists.send", "clock.edit"]}
  ]
  $json$::jsonb)
where t.key in ('restaurant', 'cafe-bar', 'retail');
