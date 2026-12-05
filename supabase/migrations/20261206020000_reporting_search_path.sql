-- Pin the reporting helpers' search_path (Supabase security advisor: function_search_path_mutable).
-- They only use built-ins, so an empty search_path is enough.
alter function reporting.num(jsonb) set search_path = '';
alter function reporting.bool(jsonb) set search_path = '';
alter function reporting.text_array(jsonb) set search_path = '';
alter function reporting.ms(bigint) set search_path = '';
alter function reporting.date_or_null(text) set search_path = '';
