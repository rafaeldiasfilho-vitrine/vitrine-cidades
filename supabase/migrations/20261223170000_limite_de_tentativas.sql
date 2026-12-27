-- Segurança: freio de tentativas, tamanho do envio e conta do cliente fora da tabela que a API lê.
-- 1. o envio acima de 32 KB é recusado antes do resumo e das travas;
-- 2. por conta: no máximo 30 tentativas gravadas (pedidos e recusas) e 20 chaves abandonadas novas por hora;
--    repetir uma chave já gravada continua respondendo, então a recuperação não muda;
-- 3. quem fez o pedido (cliente_id) passa para private.pedido_donos. public.pedidos deixa de ter a coluna, então o
--    app antigo, que pede select=*, continua funcionando e não recebe o identificador. Não depende de atualizar o app.
-- Cadastro anônimo em massa e limite por IP são configuração do Auth e do gateway, não deste arquivo.
-- Volta: supabase/rollback/20261223170000_volta.sql
begin; -- tudo ou nada
lock table public.tentativas, public.pedidos in access exclusive mode; -- na ordem em que o envio as toca, para não travar em cruz

create index if not exists tentativas_cliente_idx on public.tentativas (cliente_id, criado_em desc);

create table private.pedido_donos (
  pedido_id uuid primary key references public.pedidos on delete cascade,
  cliente_id uuid not null references auth.users on delete cascade,
  criado_em timestamptz not null
);
create index pedido_donos_cliente_idx on private.pedido_donos (cliente_id, criado_em desc);
alter table private.pedido_donos enable row level security; -- sem política: só as funções do banco leem
revoke all on private.pedido_donos from public, anon, authenticated;
insert into private.pedido_donos select id, cliente_id, criado_em from public.pedidos;

create function private.meus_pedidos() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select pedido_id from private.pedido_donos where cliente_id = (select auth.uid())
$$;
revoke execute on function private.meus_pedidos() from public;
grant execute on function private.meus_pedidos() to authenticated;

drop policy cliente_ou_loja on public.pedidos;
create policy cliente_ou_loja on public.pedidos for select to authenticated
  using (id in (select private.meus_pedidos()) or loja_id in (select private.minhas_lojas()));

-- Como antes da mudança: apagar a conta apaga os pedidos dela.
create function private.apagar_pedido_da_conta() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.pedidos where id = old.pedido_id;
  return null;
end $$;
revoke execute on function private.apagar_pedido_da_conta() from public;
create trigger conta_apagada after delete on private.pedido_donos for each row execute function private.apagar_pedido_da_conta();

alter table public.pedidos drop column cliente_id; -- leva junto o índice pedidos_cliente_idx

create or replace function public.enviar_pedido(p jsonb) returns jsonb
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
  if octet_length(p::text) > 32768 then return jsonb_build_object('erro', 'PEDIDO_INVALIDO'); end if;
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
  if (select count(*) from public.tentativas where cliente_id = eu and conteudo_hash is not null and criado_em > v_agora - interval '1 hour') >= 30 then
    return jsonb_build_object('erro', 'MUITAS_TENTATIVAS');
  end if;
  if (select count(*) from private.pedido_donos where cliente_id = eu and criado_em > v_agora - interval '1 hour') >= 10 then
    return jsonb_build_object('erro', 'MUITOS_PEDIDOS');
  end if;

  select * into l from public.lojas where slug = p ->> 'loja' and ativa and aceita_pedidos and not farmacia for share;
  if not found then return jsonb_build_object('erro', 'LOJA_SEM_PEDIDO'); end if;

  if (v_modo = 'delivery' and not l.faz_entrega) or (v_modo = 'pickup' and not l.faz_retirada) then
    problemas := problemas || jsonb_build_object('codigo', 'MODO_INDISPONIVEL');
  end if;
  if not (v_meio = any (l.meios_pagamento)) or (v_modo = 'pickup' and v_meio ~* 'entrega') or (v_modo = 'delivery' and v_meio ~* '(na loja|balc[aã]o)') then problemas := problemas || jsonb_build_object('codigo', 'MEIO_NAO_ACEITO'); end if;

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

  -- A hora vale depois de todas as esperas (itens e fila da loja), não a do começo do envio.
  perform pg_advisory_xact_lock(hashtextextended(l.id::text, 2));
  v_agora := private.agora();
  if not private.loja_aberta(l) then problemas := problemas || jsonb_build_object('codigo', 'LOJA_FECHADA'); end if;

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

  insert into public.pedidos (codigo, loja_id, cliente_nome, modo, endereco, referencia, meio_pagamento, troco_para_centavos,
      quando, observacao, total_itens_centavos, taxa_entrega_centavos, total_centavos, criado_em, atualizado_em)
    values (v_codigo, l.id, v_nome, v_modo, case when v_modo = 'delivery' then v_endereco else '' end,
      case when v_modo = 'delivery' then v_referencia else '' end, v_meio, nullif(v_troco, v_total),
      v_quando, v_obs, v_total_itens, v_taxa, v_total, v_agora, v_agora)
    returning id into v_id;
  insert into private.pedido_donos (pedido_id, cliente_id, criado_em) values (v_id, eu, v_agora);
  insert into public.pedido_itens (pedido_id, linha, item_slug, nome, quantidade, preco_unitario_centavos, adicionais, observacao, total_centavos)
    select v_id, (x ->> 'linha')::int, x ->> 'slug', x ->> 'nome', (x ->> 'qtd')::int, (x ->> 'unit')::int,
      array(select jsonb_array_elements_text(x -> 'ads')), x ->> 'obs', (x ->> 'total')::int
    from jsonb_array_elements(linhas) x;
  insert into public.pedido_historico values (v_id, 'sent', v_agora);
  insert into public.tentativas (chave, cliente_id, conteudo_hash, pedido_id, criado_em) values (v_chave, eu, v_hash, v_id, v_agora);
  return jsonb_build_object('pedido', private.pedido_json(v_id));
end $$;

create or replace function public.abandonar_tentativa(p_chave text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare eu uuid := auth.uid(); t public.tentativas;
begin
  if eu is null then return jsonb_build_object('erro', 'SEM_SESSAO'); end if;
  if p_chave is null or p_chave !~ '^[A-Za-z0-9-]{16,64}$' then return jsonb_build_object('erro', 'PEDIDO_INVALIDO'); end if;
  perform pg_advisory_xact_lock(hashtextextended(p_chave, 0));
  select * into t from public.tentativas where chave = p_chave;
  if not found then
    /* mesma ordem de travas do envio: chave, depois conta */
    perform pg_advisory_xact_lock(hashtextextended(eu::text, 1));
    if (select count(*) from public.tentativas where cliente_id = eu and conteudo_hash is null and criado_em > private.agora() - interval '1 hour') >= 20 then
      return jsonb_build_object('erro', 'MUITAS_TENTATIVAS');
    end if;
    insert into public.tentativas (chave, cliente_id, abandonada, criado_em) values (p_chave, eu, true, private.agora());
    return jsonb_build_object('abandonada', true);
  end if;
  if t.cliente_id <> eu then return jsonb_build_object('erro', 'CHAVE_EM_USO'); end if;
  if t.pedido_id is not null then return jsonb_build_object('pedido', private.pedido_json(t.pedido_id)); end if;
  update public.tentativas set abandonada = true where chave = p_chave;
  return jsonb_build_object('abandonada', true);
end $$;

notify pgrst, 'reload schema';
commit;
