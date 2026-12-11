-- 55-lists: the business's own lists and those sent on past days, as
-- shape.ts plans them (listsOf): each department's opening checklist and its
-- order to the first department, from three months back to yesterday, all
-- closed (finished on time, late, or missed). Written directly, as the
-- app's send and finish leave them, without their log rows: no trigger on
-- these tables writes the log or the bell, so none of it tells anyone, and
-- with none open the tick has nothing to do with them. No list_schedules: a
-- schedule would open today's lists during a run. The general template's
-- own two lists (with a key) stay as apply_template copied them.

-- step: templates
insert into public.list_templates (
  id, business_id, name, recipient_kind, recipient_department, from_department,
  asks_quantities, position, created_by, created_at, updated_by, updated_at
)
select r.id, r.business, r.name, 'department', r.department, r.from_department,
  r.asks, r.position, r.author, r.created_at, r.author, r.created_at
from jsonb_to_recordset($1::jsonb)
  as r (id uuid, business uuid, name text, department uuid, from_department uuid,
    asks boolean, position smallint, author uuid, created_at timestamptz);

-- step: template_items
insert into public.list_template_items (
  id, template_id, business_id, position, kind, label, required, unit,
  min_value, max_value, default_quantity
)
select r.id, r.template, r.business, r.position, r.kind, r.label, r.kind <> 'note',
  r.unit, r.min_value, r.max_value, r.quantity
from jsonb_to_recordset($1::jsonb)
  as r (id uuid, template uuid, business uuid, position smallint, kind text,
    label text, unit text, min_value numeric, max_value numeric, quantity integer);

-- step: lists
insert into public.lists (
  id, business_id, template_id, name, origin, status, recipient_kind,
  recipient_department, from_department, asks_quantities, sent_by, opens_at,
  due_at, late_at, finished_at, finished_by, closed_at, created_at, updated_at
)
select r.id, r.business, t.id, t.name, 'sent',
  case when r.finished_at is not null then 'finished' else 'missed' end,
  'department', t.recipient_department, t.from_department, t.asks_quantities,
  r.sent_by, r.opens_at, r.due_at, r.late_at, r.finished_at, r.finished_by,
  r.closed_at, r.opens_at, coalesce(r.finished_at, r.closed_at)
from jsonb_to_recordset($1::jsonb)
  as r (id uuid, business uuid, template uuid, sent_by uuid, opens_at timestamptz,
    due_at timestamptz, late_at timestamptz, finished_at timestamptz,
    finished_by uuid, closed_at timestamptz)
join public.list_templates t on t.id = r.template and t.business_id = r.business;

-- step: items
insert into public.list_items (
  id, list_id, business_id, template_item_id, position, kind, label, required,
  unit, min_value, max_value, requested, checked, reading, answer, given, done,
  done_by, done_at
)
select r.id, r.list, r.business, ti.id, ti.position, ti.kind, ti.label,
  ti.required, ti.unit, ti.min_value, ti.max_value, r.requested, r.checked,
  r.reading, r.answer, r.given, r.done_at is not null, r.done_by, r.done_at
from jsonb_to_recordset($1::jsonb)
  as r (id uuid, list uuid, business uuid, item uuid, requested integer,
    checked boolean, reading numeric, answer text, given integer, done_by uuid,
    done_at timestamptz)
join public.list_template_items ti on ti.id = r.item and ti.business_id = r.business;
