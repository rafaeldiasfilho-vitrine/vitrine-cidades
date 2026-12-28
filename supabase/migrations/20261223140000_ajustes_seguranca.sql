-- Avisos do verificador de segurança do Supabase depois da primeira aplicação.
alter function private.inteiro(jsonb) set search_path = '';
alter function private.texto(jsonb, integer) set search_path = '';

-- Vem com a opção "RLS automática" do projeto; só o gatilho interno precisa dela.
do $$ begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;
