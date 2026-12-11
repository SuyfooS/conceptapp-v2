-- Analytics ("נתונים"), on (A1c of docs/agent/plans/analytics-plan.md; Orel,
-- 8 December 2026: owners and managers by default). The screen is here
-- (A1b), so the module is on.
--
--   templates   each template switches analytics on, a version up each, so a
--               business opened from one starts with it. The parent key is
--               missing from every template, so the whole object is set at
--               {modules,insights} (setting {modules,insights,enabled} alone
--               would change nothing). No tab (nav: null), so the tab bar's
--               count is unchanged.
--   businesses  on in every business, the demos included: the screen only
--               reads, and opens only for insights.view (owners always,
--               managers by default) with a card behind it only for the
--               lists' or the clock's key too (private.insights_window), so
--               nobody else sees anything new. A business that has switched
--               it off since 20261208000200_insights.sql has had no way to,
--               as no screen showed it, so every row comes on.
--
-- Nothing else changes: no table, no function, no key.

------------------------------------------------------------------------------
-- Templates

update public.templates t
set version = t.version + 1,
  definition = jsonb_set(
    t.definition, '{modules,insights}',
    jsonb_build_object(
      'enabled', true,
      'settings', coalesce(t.definition #> '{modules,insights,settings}', '{}'::jsonb)
    )
  )
where (t.definition #>> '{modules,insights,enabled}')::boolean is distinct from true;

------------------------------------------------------------------------------
-- Businesses

-- Every business has its row since 20261208000200_insights.sql, or from
-- apply_template since; one made some other way gets it here.
insert into public.business_modules (business_id, module_key, enabled)
select b.id, 'insights'::public.module_key, true from public.businesses b
on conflict (business_id, module_key) do nothing;

update public.business_modules bm
set enabled = true
where bm.module_key = 'insights'::public.module_key
  and not bm.enabled;
