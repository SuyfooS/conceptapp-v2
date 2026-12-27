-- Meta-test: every table in `public` has row-level security switched on.
-- A new table without RLS fails here, and so CI.
begin;
select plan(2);

select is_empty(
  $$
    select c.relname
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public'
      and c.relkind in ('r', 'p')
      and not c.relrowsecurity
  $$,
  'every table in public has row-level security'
);

select set_eq(
  $$
    select c.relname::text
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p')
  $$,
  array[
    'templates', 'businesses', 'profiles', 'memberships',
    'template_wording', 'business_wording',
    'business_modules', 'invites', 'audit_log', 'platform_staff',
    'view_sessions', 'schedule_weeks', 'availability_submissions',
    'availability_ranges', 'schedule_shifts', 'shift_assignments',
    'shift_swaps', 'time_entries', 'punch_codes', 'time_breaks',
    'clock_stations', 'notifications', 'push_subscriptions', 'push_deliveries',
    'departments', 'department_members', 'list_templates',
    'list_template_items', 'list_schedules', 'lists', 'list_people',
    'list_items', 'list_passes', 'list_item_changes', 'list_reopens',
    'permission_keys', 'role_permissions', 'business_roles',
    'minimum_wages', 'member_wages', 'member_payroll_details', 'member_names',
    'employment_periods', 'payroll_months', 'chat_conversations', 'chat_messages',
    'chat_reads', 'chat_acks', 'chat_notices', 'documents', 'document_recipients',
    'document_notices',
    'notification_preferences', 'first_steps_hides',
    'order_places', 'menu_categories', 'menu_items',
    'orders', 'order_rounds', 'order_tickets', 'order_lines',
    'employee_details', 'employee_tax_years', 'member_emergency_contacts',
    'employee_pay_terms', 'employee_tax_forms',
    'absences',
    'assistant_conversations', 'assistant_messages', 'assistant_memories',
    'assistant_actions', 'assistant_usage',
    'register_days', 'register_sales', 'register_lines', 'register_payments'
  ],
  'the tenancy tables exist (update this list with each new table)'
);

select * from finish();
rollback;
