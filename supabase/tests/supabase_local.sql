-- Imita o mínimo do Supabase num Postgres comum, inclusive o "libera tudo por padrão" nas tabelas novas.
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users (id uuid primary key, is_anonymous boolean default false, email_confirmed_at timestamptz default now());
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb $$;
create function auth.uid() returns uuid language sql stable as $$ select (auth.jwt() ->> 'sub')::uuid $$;
grant usage on schema auth to anon, authenticated;
grant usage on schema public to anon, authenticated;
alter default privileges in schema public grant all on tables to anon, authenticated;
alter default privileges in schema public grant execute on functions to anon, authenticated;
-- O projeto hospedado, com "RLS automática" ligada, traz esta função aberta a todos (aqui só o nome e a assinatura).
create function public.rls_auto_enable() returns event_trigger language plpgsql security definer as $$ begin end $$;
