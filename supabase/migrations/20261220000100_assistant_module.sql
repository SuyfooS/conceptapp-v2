-- The AI assistant ("העוזר"), part 1 of 2 (AI1a of
-- docs/agent/plans/assistant-plan.md): the module's key. A value added to an
-- enum can't be used in the transaction that adds it (55P04), and each
-- migration file runs as one, so everything that uses it is in the next file
-- (20261220000200_assistant.sql). Appended, so the enum reads as MODULE_KEYS
-- in @domain/modules does (modules/registry.test.ts compares them).
alter type public.module_key add value if not exists 'assistant';
