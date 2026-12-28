-- Pedidos pelo app: o cliente monta a sacola, o pedido chega pronto à loja.
-- O Vitrine só informa o pedido: não cobra, não processa pagamento e não marca como pago.
-- Regra geral: ninguém grava direto nas tabelas. Toda escrita passa pelas funções deste arquivo,
-- que conferem quem está chamando. A leitura é filtrada linha a linha (RLS).

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- Relógio num lugar só, para os testes poderem fixar a hora.
create function private.agora() returns timestamptz language sql stable set search_path = '' as $$ select now() $$;

create table public.lojas (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique,
  nome text not null,
  ativa boolean not null default true,
  farmacia boolean not null default false,
  aceita_pedidos boolean not null default true,
  faz_entrega boolean not null default false,
  faz_retirada boolean not null default true,
  taxa_entrega_centavos integer check (taxa_entrega_centavos >= 0), -- nulo = "a combinar"
  meios_pagamento text[] not null default '{}',
  horarios jsonb not null default '{}',
  fechada_hoje_em date,
  recesso_ate date,
  constraint farmacia_sem_pedido check (not (farmacia and aceita_pedidos))
);

create table public.itens (
  id uuid primary key default gen_random_uuid(),
  loja_id uuid not null references public.lojas on delete cascade,
  slug text not null,
  nome text not null,
  preco_centavos integer not null check (preco_centavos >= 0),
  adicionais jsonb not null default '[]', -- [{"nome":"Bacon","preco_centavos":300}]
  acabou boolean not null default false,  -- só volta quando a loja marcar
  ativo boolean not null default true,
  unique (loja_id, slug)
);

create table public.membros (
  loja_id uuid not null references public.lojas on delete cascade,
  user_id uuid not null references auth.users on delete cascade,
  primary key (loja_id, user_id)
);

create table public.pedidos (
  id uuid primary key default gen_random_uuid(),
  codigo text not null,
  loja_id uuid not null references public.lojas,
  cliente_id uuid not null references auth.users on delete cascade,
  cliente_nome text not null,
  modo text not null check (modo in ('delivery', 'pickup')),
  endereco text not null default '',
  referencia text not null default '',
  meio_pagamento text not null,
  troco_para_centavos integer,
  quando text not null default '',
  observacao text not null default '',
  total_itens_centavos integer not null,
  taxa_entrega_centavos integer, -- nulo = "a combinar"
  total_centavos integer not null,
  estado text not null default 'sent' check (estado in
    ('sent', 'received', 'preparing', 'on_the_way', 'ready_for_pickup', 'completed', 'cancelled')),
  motivo_cancelamento text not null default '',
  criado_em timestamptz not null,
  atualizado_em timestamptz not null
);
create index pedidos_loja_idx on public.pedidos (loja_id, criado_em desc);
create index pedidos_cliente_idx on public.pedidos (cliente_id, criado_em desc);

create table public.pedido_itens (
  pedido_id uuid not null references public.pedidos on delete cascade,
  linha integer not null,
  item_slug text not null,
  nome text not null,
  quantidade integer not null,
  preco_unitario_centavos integer not null, -- já com os adicionais
  adicionais text[] not null default '{}',
  observacao text not null default '',
  total_centavos integer not null,
  primary key (pedido_id, linha)
);

create table public.pedido_historico (
  pedido_id uuid not null references public.pedidos on delete cascade,
  estado text not null,
  em timestamptz not null,
  primary key (pedido_id, estado)
);

-- Chave de repetição: o mesmo envio, repetido, nunca vira dois pedidos.
create table public.tentativas (
  chave text primary key,
  cliente_id uuid not null references auth.users on delete cascade,
  conteudo_hash text,
  pedido_id uuid references public.pedidos on delete cascade,
  recusa jsonb,
  abandonada boolean not null default false,
  criado_em timestamptz not null
);

-- Ajudantes ----------------------------------------------------------------

-- Lojista é quem tem vínculo com a loja e uma conta de verdade (sessão anônima nunca é lojista).
create function private.minhas_lojas() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select m.loja_id from public.membros m
  where m.user_id = auth.uid()
    and coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) = false
$$;

-- Inteiro de um valor JSON; nulo se não for um número inteiro pequeno.
create function private.inteiro(v jsonb) returns integer language sql immutable as $$
  select case when jsonb_typeof(v) = 'number' and (v #>> '{}') ~ '^[0-9]{1,8}$' then (v #>> '{}')::integer end
$$;

create function private.texto(v jsonb, maximo integer) returns text language sql immutable as $$
  select case
    when v is null or jsonb_typeof(v) = 'null' then ''
    when jsonb_typeof(v) = 'string' and length(v #>> '{}') <= maximo
      then btrim(regexp_replace(v #>> '{}', '[[:cntrl:][:space:]]+', ' ', 'g'))
  end
$$;

-- Aberta agora, no relógio de Ibirá. Turno que passa da meia-noite vale no dia seguinte,
-- menos quando a loja fechou "hoje" ou está em recesso.
create function private.loja_aberta(l public.lojas) returns boolean
language plpgsql stable set search_path = '' as $$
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

create function private.pedido_json(p_id uuid) returns jsonb
language sql stable set search_path = '' as $$
  select to_jsonb(p) - 'cliente_id' || jsonb_build_object(
    'loja', l.slug, 'loja_nome', l.nome,
    'itens', (select jsonb_agg(to_jsonb(i) - 'pedido_id' order by i.linha) from public.pedido_itens i where i.pedido_id = p.id),
    'historico', (select jsonb_agg(jsonb_build_object('estado', h.estado, 'em', h.em) order by h.em) from public.pedido_historico h where h.pedido_id = p.id))
  from public.pedidos p join public.lojas l on l.id = p.loja_id where p.id = p_id
$$;

-- Cliente ------------------------------------------------------------------

-- Envia o pedido de UMA loja. Tudo é conferido e gravado na mesma transação.
-- Respostas: {pedido} | {pedido, repetido:true} | {erro:'REVISAR', problemas:[...]} | {erro:...}
create function public.enviar_pedido(p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  eu uuid := auth.uid();
  v_chave text := p ->> 'chave';
  v_hash text;
  t public.tentativas;
  l public.lojas;
  it public.itens;
  linha jsonb;
  ad jsonb;
  n integer := 0;
  problemas jsonb := '[]';
  linhas jsonb := '[]';
  v_nome text; v_modo text; v_endereco text; v_referencia text; v_meio text; v_quando text; v_obs text; v_obs_item text;
  v_qtd integer; v_preco integer; v_troco integer; v_taxa integer;
  v_soma_ad integer; v_nomes_ad text[];
  v_total_itens bigint := 0;
  v_total integer;
  v_id uuid;
  v_codigo text;
  v_agora timestamptz := private.agora();
  alfabeto constant text := 'ACDEFGHJKMNPQRTUVWXY34679';
begin
  if eu is null then return jsonb_build_object('erro', 'SEM_SESSAO'); end if;
  if jsonb_typeof(p) is distinct from 'object' or v_chave is null or v_chave !~ '^[A-Za-z0-9-]{16,64}$' then
    return jsonb_build_object('erro', 'PEDIDO_INVALIDO');
  end if;
  v_hash := encode(sha256(convert_to((p - 'chave')::text, 'UTF8')), 'hex');

  -- Envios simultâneos da mesma chave entram em fila; o segundo encontra o resultado do primeiro.
  perform pg_advisory_xact_lock(hashtextextended(v_chave, 0));
  select * into t from public.tentativas where chave = v_chave;
  if found then
    if t.cliente_id <> eu then return jsonb_build_object('erro', 'CHAVE_EM_USO'); end if;
    if t.abandonada then return jsonb_build_object('erro', 'TENTATIVA_ABANDONADA'); end if;
    if t.conteudo_hash <> v_hash then return jsonb_build_object('erro', 'CHAVE_COM_OUTRO_CONTEUDO'); end if;
    if t.pedido_id is not null then return jsonb_build_object('pedido', private.pedido_json(t.pedido_id), 'repetido', true); end if;
    return t.recusa;
  end if;

  -- Formato (erro aqui não gasta a chave).
  v_nome := private.texto(p -> 'nome', 80);
  v_modo := p ->> 'modo';
  v_endereco := private.texto(p -> 'endereco', 160);
  v_referencia := private.texto(p -> 'referencia', 120);
  v_meio := private.texto(p -> 'meio', 40);
  v_quando := private.texto(p -> 'quando', 80);
  v_obs := private.texto(p -> 'observacao', 160);
  if v_nome is null or v_nome = '' or v_modo is null or v_modo not in ('delivery', 'pickup')
     or v_endereco is null or v_referencia is null or v_meio is null or v_quando is null or v_obs is null
     or (v_modo = 'delivery' and v_endereco = '')
     or jsonb_typeof(p -> 'itens') is distinct from 'array'
     or private.inteiro(p -> 'total_centavos') is null
     or (p ? 'troco_para_centavos' and jsonb_typeof(p -> 'troco_para_centavos') <> 'null' and private.inteiro(p -> 'troco_para_centavos') is null)
  then return jsonb_build_object('erro', 'PEDIDO_INVALIDO'); end if;
  if jsonb_array_length(p -> 'itens') not between 1 and 30 then return jsonb_build_object('erro', 'PEDIDO_INVALIDO'); end if;

  -- Freio contra enxurrada de pedidos de uma mesma sessão (fila por cliente, para não furar em paralelo).
  perform pg_advisory_xact_lock(hashtextextended(eu::text, 1));
  if (select count(*) from public.pedidos where cliente_id = eu and criado_em > v_agora - interval '1 hour') >= 10 then
    return jsonb_build_object('erro', 'MUITOS_PEDIDOS');
  end if;

  select * into l from public.lojas where slug = p ->> 'loja' and ativa and aceita_pedidos and not farmacia;
  if not found then return jsonb_build_object('erro', 'LOJA_SEM_PEDIDO'); end if;

  if not private.loja_aberta(l) then problemas := problemas || jsonb_build_object('codigo', 'LOJA_FECHADA'); end if;
  if (v_modo = 'delivery' and not l.faz_entrega) or (v_modo = 'pickup' and not l.faz_retirada) then
    problemas := problemas || jsonb_build_object('codigo', 'MODO_INDISPONIVEL');
  end if;
  if not (v_meio = any (l.meios_pagamento)) then problemas := problemas || jsonb_build_object('codigo', 'MEIO_NAO_ACEITO'); end if;

  for linha in select * from jsonb_array_elements(p -> 'itens') loop
    n := n + 1;
    if jsonb_typeof(linha) <> 'object' then return jsonb_build_object('erro', 'PEDIDO_INVALIDO'); end if;
    v_qtd := private.inteiro(linha -> 'quantidade');
    v_preco := private.inteiro(linha -> 'preco_centavos');
    v_obs_item := private.texto(linha -> 'observacao', 120);
    if v_qtd is null or v_qtd not between 1 and 20 or v_preco is null or v_obs_item is null
       or jsonb_typeof(coalesce(linha -> 'adicionais', '[]')) <> 'array'
    then return jsonb_build_object('erro', 'PEDIDO_INVALIDO'); end if;
    if jsonb_array_length(coalesce(linha -> 'adicionais', '[]')) > 20 then return jsonb_build_object('erro', 'PEDIDO_INVALIDO'); end if;

    -- FOR SHARE: se a loja marcar "Acabou" agora, um dos dois espera o outro terminar.
    select * into it from public.itens where loja_id = l.id and slug = linha ->> 'item' and ativo for share;
    if not found then
      problemas := problemas || jsonb_build_object('codigo', 'ITEM_INDISPONIVEL', 'item', linha ->> 'item');
      continue;
    end if;
    if it.acabou then problemas := problemas || jsonb_build_object('codigo', 'ACABOU', 'item', it.slug); end if;
    if it.preco_centavos <> v_preco then
      problemas := problemas || jsonb_build_object('codigo', 'PRECO_MUDOU', 'item', it.slug, 'era', v_preco, 'agora', it.preco_centavos);
    end if;

    v_soma_ad := 0;
    v_nomes_ad := '{}';
    for ad in select * from jsonb_array_elements(coalesce(linha -> 'adicionais', '[]')) loop
      select private.inteiro(a -> 'preco_centavos') into v_preco from jsonb_array_elements(it.adicionais) a where a ->> 'nome' = ad ->> 'nome';
      if v_preco is null or (ad ->> 'nome') = any (v_nomes_ad) then
        problemas := problemas || jsonb_build_object('codigo', 'ADICIONAL_INDISPONIVEL', 'item', it.slug, 'adicional', ad ->> 'nome');
        continue;
      end if;
      if private.inteiro(ad -> 'preco_centavos') is distinct from v_preco then
        problemas := problemas || jsonb_build_object('codigo', 'PRECO_MUDOU', 'item', it.slug, 'adicional', ad ->> 'nome', 'agora', v_preco);
      end if;
      v_soma_ad := v_soma_ad + v_preco;
      v_nomes_ad := v_nomes_ad || (ad ->> 'nome');
    end loop;

    v_total_itens := v_total_itens + (it.preco_centavos + v_soma_ad)::bigint * v_qtd;
    linhas := linhas || jsonb_build_object('linha', n, 'slug', it.slug, 'nome', it.nome, 'qtd', v_qtd,
      'unit', it.preco_centavos + v_soma_ad, 'ads', to_jsonb(v_nomes_ad), 'obs', v_obs_item,
      'total', (it.preco_centavos + v_soma_ad)::bigint * v_qtd);
  end loop;

  v_taxa := case when v_modo = 'delivery' then l.taxa_entrega_centavos else 0 end;
  if v_total_itens + coalesce(v_taxa, 0) > 10000000 then return jsonb_build_object('erro', 'PEDIDO_INVALIDO'); end if;
  v_total := v_total_itens + coalesce(v_taxa, 0);
  if jsonb_array_length(problemas) = 0 and v_total <> private.inteiro(p -> 'total_centavos') then
    problemas := problemas || jsonb_build_object('codigo', 'TOTAL_DIFERENTE', 'agora', v_total);
  end if;
  v_troco := private.inteiro(p -> 'troco_para_centavos');
  if v_troco is not null and (v_meio !~* 'dinheiro' or v_troco < v_total) then
    problemas := problemas || jsonb_build_object('codigo', 'TROCO_INVALIDO');
  end if;

  if jsonb_array_length(problemas) > 0 then
    insert into public.tentativas (chave, cliente_id, conteudo_hash, recusa, criado_em)
      values (v_chave, eu, v_hash, jsonb_build_object('erro', 'REVISAR', 'problemas', problemas), v_agora);
    return jsonb_build_object('erro', 'REVISAR', 'problemas', problemas);
  end if;

  -- Código curto para falar em voz alta, sem repetir entre os pedidos abertos da loja.
  perform pg_advisory_xact_lock(hashtextextended(l.id::text, 2));
  loop
    select string_agg(substr(alfabeto, 1 + floor(random() * length(alfabeto))::int, 1), '') into v_codigo from generate_series(1, 4);
    exit when not exists (select 1 from public.pedidos where loja_id = l.id and codigo = v_codigo and estado not in ('completed', 'cancelled'));
  end loop;

  insert into public.pedidos (codigo, loja_id, cliente_id, cliente_nome, modo, endereco, referencia, meio_pagamento, troco_para_centavos,
      quando, observacao, total_itens_centavos, taxa_entrega_centavos, total_centavos, criado_em, atualizado_em)
    values (v_codigo, l.id, eu, v_nome, v_modo, case when v_modo = 'delivery' then v_endereco else '' end,
      case when v_modo = 'delivery' then v_referencia else '' end, v_meio, nullif(v_troco, v_total),
      v_quando, v_obs, v_total_itens, v_taxa, v_total, v_agora, v_agora)
    returning id into v_id;
  insert into public.pedido_itens (pedido_id, linha, item_slug, nome, quantidade, preco_unitario_centavos, adicionais, observacao, total_centavos)
    select v_id, (x ->> 'linha')::int, x ->> 'slug', x ->> 'nome', (x ->> 'qtd')::int, (x ->> 'unit')::int,
      array(select jsonb_array_elements_text(x -> 'ads')), x ->> 'obs', (x ->> 'total')::int
    from jsonb_array_elements(linhas) x;
  insert into public.pedido_historico values (v_id, 'sent', v_agora);
  insert into public.tentativas (chave, cliente_id, conteudo_hash, pedido_id, criado_em) values (v_chave, eu, v_hash, v_id, v_agora);
  return jsonb_build_object('pedido', private.pedido_json(v_id));
end $$;

-- Resposta perdida no caminho: o aparelho pergunta o que aconteceu com a chave.
create function public.consultar_tentativa(p_chave text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case when t.pedido_id is not null then jsonb_build_object('pedido', private.pedido_json(t.pedido_id))
                when t.abandonada then jsonb_build_object('erro', 'TENTATIVA_ABANDONADA')
                else t.recusa end
    from public.tentativas t where t.chave = p_chave and t.cliente_id = auth.uid()
  ), jsonb_build_object('erro', 'NAO_REGISTRADA'))
$$;

-- Desistir de um envio sem resposta: se já gravou, devolve o pedido; senão, um envio atrasado é recusado.
create function public.abandonar_tentativa(p_chave text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare eu uuid := auth.uid(); t public.tentativas;
begin
  if eu is null then return jsonb_build_object('erro', 'SEM_SESSAO'); end if;
  if p_chave is null or p_chave !~ '^[A-Za-z0-9-]{16,64}$' then return jsonb_build_object('erro', 'PEDIDO_INVALIDO'); end if;
  perform pg_advisory_xact_lock(hashtextextended(p_chave, 0));
  select * into t from public.tentativas where chave = p_chave;
  if not found then
    insert into public.tentativas (chave, cliente_id, abandonada, criado_em) values (p_chave, eu, true, private.agora());
    return jsonb_build_object('abandonada', true);
  end if;
  if t.cliente_id <> eu then return jsonb_build_object('erro', 'CHAVE_EM_USO'); end if;
  if t.pedido_id is not null then return jsonb_build_object('pedido', private.pedido_json(t.pedido_id)); end if;
  update public.tentativas set abandonada = true where chave = p_chave;
  return jsonb_build_object('abandonada', true);
end $$;

-- Lojista ------------------------------------------------------------------

-- Os mesmos passos da tela de hoje (app_order_inbox_logic.js): receive, prepare, dispatch, finish, cancel.
create function public.mudar_estado_pedido(p_pedido uuid, p_acao text, p_motivo text default '') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p public.pedidos; alvo text; v_agora timestamptz := private.agora();
begin
  select * into p from public.pedidos where id = p_pedido and loja_id in (select private.minhas_lojas()) for update;
  if not found then return jsonb_build_object('erro', 'PEDIDO_NAO_ENCONTRADO'); end if;
  alvo := case p_acao
    when 'receive' then 'received'
    when 'prepare' then 'preparing'
    when 'dispatch' then case when p.modo = 'delivery' then 'on_the_way' else 'ready_for_pickup' end
    when 'finish' then 'completed'
    when 'cancel' then 'cancelled' end;
  if alvo is null then return jsonb_build_object('erro', 'ACAO_INVALIDA'); end if;
  if p.estado = alvo then return jsonb_build_object('pedido', private.pedido_json(p.id)); end if; -- toque repetido
  if not coalesce(case p_acao
      when 'receive' then p.estado = 'sent'
      when 'prepare' then p.estado = 'received'
      when 'dispatch' then p.estado = 'preparing'
      when 'finish' then p.estado in ('on_the_way', 'ready_for_pickup')
      when 'cancel' then p.estado in ('sent', 'received', 'preparing') end, false)
  then return jsonb_build_object('erro', 'ESTADO_INCOMPATIVEL', 'pedido', private.pedido_json(p.id)); end if;
  update public.pedidos set estado = alvo, atualizado_em = v_agora,
    motivo_cancelamento = case when p_acao = 'cancel' and p_motivo in ('Acabou um item do pedido', 'Não entregamos nesse endereço',
      'A loja vai fechar', 'Não consegui falar com o cliente') then p_motivo else '' end
    where id = p.id;
  insert into public.pedido_historico values (p.id, alvo, v_agora);
  return jsonb_build_object('pedido', private.pedido_json(p.id));
end $$;

create function public.marcar_acabou(p_item uuid, p_acabou boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  update public.itens set acabou = p_acabou where id = p_item and loja_id in (select private.minhas_lojas()) and p_acabou is not null;
  if not found then return jsonb_build_object('erro', 'ITEM_NAO_ENCONTRADO'); end if;
  return jsonb_build_object('ok', true, 'acabou', p_acabou);
end $$;

-- Permissões ---------------------------------------------------------------

alter table public.lojas enable row level security;
alter table public.itens enable row level security;
alter table public.membros enable row level security;
alter table public.pedidos enable row level security;
alter table public.pedido_itens enable row level security;
alter table public.pedido_historico enable row level security;
alter table public.tentativas enable row level security; -- sem política: ninguém lê direto

-- O Supabase libera tudo por padrão nas tabelas novas; aqui se tira tudo e se devolve só a leitura.
revoke all on public.lojas, public.itens, public.membros, public.pedidos, public.pedido_itens, public.pedido_historico, public.tentativas
  from anon, authenticated;
grant select on public.lojas, public.itens to anon, authenticated;
grant select on public.membros, public.pedidos, public.pedido_itens, public.pedido_historico to authenticated;

grant usage on schema private to authenticated; -- só para as políticas chamarem minhas_lojas()
revoke execute on all functions in schema private from public, anon, authenticated;
grant execute on function private.minhas_lojas() to authenticated;

create policy vitrine_publica on public.lojas for select to anon, authenticated using (ativa);
create policy cardapio_publico on public.itens for select to anon, authenticated
  using (ativo and exists (select 1 from public.lojas l where l.id = loja_id and l.ativa));
create policy meu_vinculo on public.membros for select to authenticated using (user_id = (select auth.uid()));
create policy cliente_ou_loja on public.pedidos for select to authenticated
  using (cliente_id = (select auth.uid()) or loja_id in (select private.minhas_lojas()));
-- Itens e histórico seguem a regra do pedido (a consulta abaixo já passa pela política de pedidos).
create policy segue_o_pedido on public.pedido_itens for select to authenticated
  using (exists (select 1 from public.pedidos p where p.id = pedido_id));
create policy segue_o_pedido on public.pedido_historico for select to authenticated
  using (exists (select 1 from public.pedidos p where p.id = pedido_id));

revoke execute on function public.enviar_pedido(jsonb), public.consultar_tentativa(text), public.abandonar_tentativa(text),
  public.mudar_estado_pedido(uuid, text, text), public.marcar_acabou(uuid, boolean) from public, anon;
grant execute on function public.enviar_pedido(jsonb), public.consultar_tentativa(text), public.abandonar_tentativa(text),
  public.mudar_estado_pedido(uuid, text, text), public.marcar_acabou(uuid, boolean) to authenticated;

-- A tela da loja recebe o pedido na hora (o Realtime respeita as políticas acima).
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.pedidos;
  end if;
end $$;
