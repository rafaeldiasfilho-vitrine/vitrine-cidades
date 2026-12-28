-- Operação do dia no servidor: "Acabou", "Fechado hoje" e horário de hoje (contrato operacional v2).
-- Depende de 20261223160000 (private.agora volatile, enviar_pedido com trava na loja). Não muda enviar_pedido.
-- "Hoje" é sempre o dia de Ibirá, lido depois de esperar as travas.
-- Pode rodar de novo depois da volta: a coluna da versão, a tabela e o que estava marcado continuam.
begin; -- tudo ou nada

alter table public.itens add column if not exists acabou_versao integer not null default 0;

-- Qualquer mudança de "Acabou" (painel ou SQL à mão) sobe a versão e invalida pedidos antigos de mudança.
create or replace function private.versao_do_acabou() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.acabou is distinct from old.acabou then new.acabou_versao := old.acabou_versao + 1;
  else new.acabou_versao := old.acabou_versao; end if;
  return new;
end $$;
create or replace trigger itens_versao_do_acabou before update on public.itens for each row execute function private.versao_do_acabou();

-- Uma linha por loja e dia. "normal" é a lápide: volta ao horário habitual sem perder a versão.
create table if not exists public.excecoes_do_dia (
  loja_id uuid not null references public.lojas on delete cascade,
  dia date not null,
  tipo text not null check (tipo in ('fechado', 'horario', 'normal')),
  turnos jsonb,
  versao integer not null,
  por uuid,
  em timestamptz not null,
  primary key (loja_id, dia),
  check ((tipo = 'horario') = (turnos is not null))
);
-- Ninguém lê nem grava direto: a leitura pública passa por estado_da_loja, que não devolve "por".
alter table public.excecoes_do_dia enable row level security;
revoke all on public.excecoes_do_dia from public, anon, authenticated;

-- Traz para a tabela o que está na coluna antiga "fechada_hoje_em" (marcada à mão ou copiada pela volta), que o
-- painel novo não sabe desfazer. Só age quando a camada ainda não está publicada (estado_da_loja ausente).
do $$
declare v_hoje date := (private.agora() at time zone 'America/Sao_Paulo')::date;
begin
  if to_regprocedure('public.estado_da_loja(text)') is not null then return; end if;
  -- A volta copia o fechamento de hoje para a coluna. Se a coluna não diz mais isso, a loja foi reaberta à mão.
  update public.excecoes_do_dia e set tipo = 'normal', turnos = null, versao = e.versao + 1, por = null, em = private.agora()
    from public.lojas l where l.id = e.loja_id and e.dia = v_hoje and e.tipo = 'fechado' and l.fechada_hoje_em is distinct from v_hoje;
  insert into public.excecoes_do_dia as e (loja_id, dia, tipo, turnos, versao, por, em)
    select id, fechada_hoje_em, 'fechado', null, 1, null, private.agora() from public.lojas where fechada_hoje_em between v_hoje - 1 and v_hoje
    on conflict (loja_id, dia) do update set tipo = 'fechado', turnos = null, versao = e.versao + 1, por = null, em = excluded.em
      where e.tipo <> 'fechado';
  update public.lojas set fechada_hoje_em = null where fechada_hoje_em between v_hoje - 1 and v_hoje;
end $$;

create or replace function private.loja_aberta(l public.lojas) returns boolean
language plpgsql volatile set search_path = '' as $$
declare
  local_ts timestamp := private.agora() at time zone 'America/Sao_Paulo';
  hoje date := local_ts::date;
  hora time := local_ts::time;
  dias text[] := array['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  de_hoje public.excecoes_do_dia;
  de_ontem public.excecoes_do_dia;
  tem_excecao_hoje boolean;
  turnos jsonb;
  t jsonb;
begin
  if l.recesso_ate is not null and l.recesso_ate >= hoje then return false; end if;
  if l.fechada_hoje_em = hoje then return false; end if;
  select * into de_hoje from public.excecoes_do_dia where loja_id = l.id and dia = hoje and tipo <> 'normal';
  tem_excecao_hoje := found;
  if de_hoje.tipo = 'fechado' then return false; end if;
  turnos := case when de_hoje.tipo = 'horario' then de_hoje.turnos
    else l.horarios -> dias[extract(dow from hoje)::int + 1] end;
  for t in select * from jsonb_array_elements(coalesce(turnos, '[]')) loop
    if (t ->> 1)::time > (t ->> 0)::time then
      if hora >= (t ->> 0)::time and hora < (t ->> 1)::time then return true; end if;
    elsif hora >= (t ->> 0)::time then return true;
    end if;
  end loop;
  -- Regra do #75: qualquer exceção de hoje encerra a sobra do turno de ontem.
  if tem_excecao_hoje then return false; end if;
  if l.fechada_hoje_em = hoje - 1 or (l.recesso_ate is not null and l.recesso_ate >= hoje - 1) then return false; end if;
  select * into de_ontem from public.excecoes_do_dia where loja_id = l.id and dia = hoje - 1 and tipo <> 'normal';
  if de_ontem.tipo = 'fechado' then return false; end if;
  turnos := case when de_ontem.tipo = 'horario' then de_ontem.turnos
    else l.horarios -> dias[extract(dow from hoje - 1)::int + 1] end;
  for t in select * from jsonb_array_elements(coalesce(turnos, '[]')) loop
    if (t ->> 1)::time <= (t ->> 0)::time and hora < (t ->> 1)::time then return true; end if;
  end loop;
  return false;
end $$;

-- O vínculo pode ser revogado por UPDATE (colunas que a migração do cadastro cria depois desta). A linha é relida
-- depois da espera pela trava, mas private.minhas_lojas() não: por isso a conferência é feita na própria linha.
-- Lê pelo nome para valer com ou sem essas colunas, e assim publicar esta migração de novo não a perde.
create or replace function private.vinculo_vale(v jsonb) returns boolean language sql immutable set search_path = '' as $$
  select v ->> 'revogado_em' is null and not (v ? 'confirmado_em' and v ->> 'confirmado_em' is null)
$$;

-- A assinatura sem versão sai: um envio atrasado não pode desfazer uma marca mais nova.
drop function if exists public.marcar_acabou(uuid, boolean);
create or replace function public.marcar_acabou(p_item uuid, p_acabou boolean, p_versao integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_loja uuid;
  it public.itens;
begin
  if auth.uid() is null then return jsonb_build_object('erro', 'SEM_SESSAO'); end if;
  if p_acabou is null or p_versao is null then return jsonb_build_object('erro', 'PEDIDO_INVALIDO'); end if;
  select i.loja_id into v_loja from public.itens i join public.lojas l on l.id = i.loja_id
    where i.id = p_item and i.ativo and l.ativa;
  -- A linha do vínculo fica segura: revogar espera esta gravação; depois de revogado, nada grava.
  perform 1 from public.membros m
    where m.loja_id = v_loja and m.user_id = auth.uid() and m.loja_id in (select private.minhas_lojas())
    and private.vinculo_vale(to_jsonb(m)) for share of m;
  if not found then return jsonb_build_object('erro', 'ITEM_NAO_ENCONTRADO'); end if;
  select * into it from public.itens where id = p_item for no key update;
  if it.acabou_versao <> p_versao then
    return jsonb_build_object('erro', 'CONFLITO', 'acabou', it.acabou, 'versao', it.acabou_versao);
  end if;
  if it.acabou = p_acabou then
    return jsonb_build_object('ok', true, 'mudou', false, 'acabou', it.acabou, 'versao', it.acabou_versao);
  end if;
  update public.itens set acabou = p_acabou where id = p_item returning * into it;
  return jsonb_build_object('ok', true, 'mudou', true, 'acabou', it.acabou, 'versao', it.acabou_versao);
end $$;

create or replace function private.turnos_validos(v jsonb) returns boolean language plpgsql immutable set search_path = '' as $$
declare t jsonb;
begin
  if v is null or jsonb_typeof(v) <> 'array' then return false; end if;
  if jsonb_array_length(v) not between 1 and 3 then return false; end if;
  for t in select * from jsonb_array_elements(v) loop
    if jsonb_typeof(t) <> 'array' then return false; end if;
    if jsonb_array_length(t) <> 2 or jsonb_typeof(t -> 0) <> 'string' or jsonb_typeof(t -> 1) <> 'string' then return false; end if;
    if (t ->> 0) !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or (t ->> 1) !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' or (t ->> 0) = (t ->> 1) then return false; end if;
  end loop;
  return true;
end $$;

create or replace function public.definir_excecao_hoje(p_loja uuid, p_dia date, p_tipo text, p_turnos jsonb, p_versao integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_hoje date;
  e public.excecoes_do_dia;
  v_versao integer;
  v_turnos jsonb := case when p_turnos is null or jsonb_typeof(p_turnos) = 'null' then null else p_turnos end;
begin
  if auth.uid() is null then return jsonb_build_object('erro', 'SEM_SESSAO'); end if;
  perform 1 from public.membros m
    where m.loja_id = p_loja and m.user_id = auth.uid() and m.loja_id in (select private.minhas_lojas())
    and private.vinculo_vale(to_jsonb(m)) for share of m;
  if not found then return jsonb_build_object('erro', 'LOJA_NAO_ENCONTRADA'); end if;
  -- Espera os pedidos em gravação desta loja (enviar_pedido segura a linha com for share).
  perform 1 from public.lojas where id = p_loja and ativa for no key update;
  if not found then return jsonb_build_object('erro', 'LOJA_NAO_ENCONTRADA'); end if;
  v_hoje := (private.agora() at time zone 'America/Sao_Paulo')::date;
  if p_dia is distinct from v_hoje then return jsonb_build_object('erro', 'DIA_MUDOU', 'hoje', v_hoje); end if;
  if p_tipo is null or p_tipo not in ('fechado', 'horario', 'normal') or p_versao is null then
    return jsonb_build_object('erro', 'PEDIDO_INVALIDO');
  end if;
  if (p_tipo = 'horario' and not private.turnos_validos(v_turnos)) or (p_tipo <> 'horario' and v_turnos is not null) then
    return jsonb_build_object('erro', 'HORARIO_INVALIDO');
  end if;
  select * into e from public.excecoes_do_dia where loja_id = p_loja and dia = v_hoje;
  v_versao := coalesce(e.versao, 0);
  if p_versao <> v_versao then
    return jsonb_build_object('erro', 'CONFLITO', 'dia', v_hoje, 'tipo', coalesce(e.tipo, 'normal'), 'turnos', e.turnos, 'versao', v_versao);
  end if;
  if coalesce(e.tipo, 'normal') = p_tipo and e.turnos is not distinct from v_turnos then
    return jsonb_build_object('ok', true, 'mudou', false, 'dia', v_hoje, 'tipo', p_tipo, 'turnos', v_turnos, 'versao', v_versao);
  end if;
  insert into public.excecoes_do_dia (loja_id, dia, tipo, turnos, versao, por, em)
    values (p_loja, v_hoje, p_tipo, v_turnos, v_versao + 1, auth.uid(), private.agora())
    on conflict (loja_id, dia) do update set tipo = excluded.tipo, turnos = excluded.turnos, versao = excluded.versao, por = excluded.por, em = excluded.em;
  return jsonb_build_object('ok', true, 'mudou', true, 'dia', v_hoje, 'tipo', p_tipo, 'turnos', v_turnos, 'versao', v_versao + 1);
end $$;

-- Leitura pública e do painel: só loja ativa que não é farmácia, só ontem e hoje, sem dados internos.
create or replace function public.estado_da_loja(p_slug text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  l public.lojas;
  v_agora timestamp;
  v_hoje date;
  v_muda time;
  v_dias text[] := array['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
begin
  select * into l from public.lojas where slug = p_slug and ativa and not farmacia;
  if not found then return jsonb_build_object('erro', 'LOJA_NAO_ENCONTRADA'); end if;
  v_agora := private.agora() at time zone 'America/Sao_Paulo';
  v_hoje := v_agora::date;
  -- "segundos_ate_virar": por quanto tempo, pelo relógio do servidor, esta resposta não muda sozinha: até o
  -- próximo horário de abrir ou fechar (de hoje, ou o turno da noite de ontem) ou até o dia virar. Olha o horário
  -- da semana e as exceções juntos; um horário a mais só faz o app conferir de novo mais cedo.
  select min(h) into v_muda from (
    select (t ->> n)::time as h from generate_series(0, 1) n, (
      select jsonb_array_elements(coalesce(l.horarios -> v_dias[extract(dow from v_hoje - d)::int + 1], '[]')) as t from generate_series(0, 1) d
      union all
      select jsonb_array_elements(x.turnos) from public.excecoes_do_dia x where x.loja_id = l.id and x.dia between v_hoje - 1 and v_hoje and x.tipo = 'horario'
    ) turnos
  ) horas where h > v_agora::time;
  return jsonb_build_object(
    'loja', l.slug, 'hoje', v_hoje, 'aberta', private.loja_aberta(l),
    'segundos_ate_virar', floor(extract(epoch from coalesce(v_hoje + v_muda, (v_hoje + 1)::timestamp) - v_agora))::integer,
    'recesso_ate', l.recesso_ate, 'fechada_hoje_em', l.fechada_hoje_em,
    'excecoes', coalesce((select jsonb_agg(jsonb_build_object('dia', x.dia, 'tipo', x.tipo, 'turnos', x.turnos, 'versao', x.versao) order by x.dia)
      from public.excecoes_do_dia x where x.loja_id = l.id and x.dia between v_hoje - 1 and v_hoje), '[]'),
    'itens', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'item', i.slug, 'acabou', i.acabou, 'versao', i.acabou_versao) order by i.slug)
      from public.itens i where i.loja_id = l.id and i.ativo), '[]'));
end $$;

revoke execute on function private.versao_do_acabou(), private.turnos_validos(jsonb), private.vinculo_vale(jsonb) from public, anon, authenticated;
revoke execute on function public.marcar_acabou(uuid, boolean, integer), public.definir_excecao_hoje(uuid, date, text, jsonb, integer) from public, anon;
grant execute on function public.marcar_acabou(uuid, boolean, integer), public.definir_excecao_hoje(uuid, date, text, jsonb, integer) to authenticated;
grant execute on function public.estado_da_loja(text) to anon, authenticated;
commit;
