-- ============================================================================
-- Bpori.com (বই পড়ি) — Private Schema Grants (0012)
-- Ensures authenticated role can invoke RLS/RPC helpers in schema private.
-- ============================================================================

grant usage on schema private to authenticated;
grant execute on all functions in schema private to authenticated;
