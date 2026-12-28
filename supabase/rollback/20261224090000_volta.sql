-- Volta da 20261224090000. "Acabou" continua como está. Quem fechou hoje (ou ontem, para o turno da noite)
-- continua fechado. A tabela excecoes_do_dia e a versão de cada "Acabou" ficam guardadas: publicar de novo
-- reaproveita as duas, e um pedido de mudança antigo continua recusado.
-- Horário especial de hoje deixa de valer até publicar de novo: avisar a loja antes.
begin;
update public.lojas l set fechada_hoje_em = f.dia
  from (select loja_id, max(dia) as dia from public.excecoes_do_dia
    where tipo = 'fechado' and dia between (private.agora() at time zone 'America/Sao_Paulo')::date - 1 and (private.agora() at time zone 'America/Sao_Paulo')::date
    group by loja_id) f
  where f.loja_id = l.id;
drop function public.estado_da_loja(text), public.definir_excecao_hoje(uuid, date, text, jsonb, integer), public.marcar_acabou(uuid, boolean, integer);
drop function private.turnos_validos(jsonb), private.vinculo_vale(jsonb);
create or replace function private.loja_aberta(l public.lojas) returns boolean
language plpgsql volatile set search_path = '' as $$
declare
  local_ts timestamp := private.agora() at time zone 'America/Sao_Paulo';
  hoje date := local_ts::date;
  hora time := local_ts::time;
  dias text[] := array['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  t jsonb;
begin
  if l.recesso_ate is not null and l.recesso_ate >= hoje then return false; end if;
  if l.fechada_hoje_em = hoje then return false; end if;
  for t in select * from jsonb_array_elements(coalesce(l.horarios -> dias[extract(dow from hoje)::int + 1], '[]')) loop
    if (t ->> 1)::time > (t ->> 0)::time then
      if hora >= (t ->> 0)::time and hora < (t ->> 1)::time then return true; end if;
    elsif hora >= (t ->> 0)::time then return true;
    end if;
  end loop;
  if l.fechada_hoje_em = hoje - 1 or (l.recesso_ate is not null and l.recesso_ate >= hoje - 1) then return false; end if;
  for t in select * from jsonb_array_elements(coalesce(l.horarios -> dias[extract(dow from hoje - 1)::int + 1], '[]')) loop
    if (t ->> 1)::time <= (t ->> 0)::time and hora < (t ->> 1)::time then return true; end if;
  end loop;
  return false;
end $$;
create function public.marcar_acabou(p_item uuid, p_acabou boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  update public.itens set acabou = p_acabou where id = p_item and loja_id in (select private.minhas_lojas()) and p_acabou is not null;
  if not found then return jsonb_build_object('erro', 'ITEM_NAO_ENCONTRADO'); end if;
  return jsonb_build_object('ok', true, 'acabou', p_acabou);
end $$;
revoke execute on function public.marcar_acabou(uuid, boolean) from public, anon;
grant execute on function public.marcar_acabou(uuid, boolean) to authenticated;
commit;
