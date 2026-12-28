-- Cadastro e aprovação de perfil (V4). Depende de 20261224090000 (operação da loja). NÃO APLICADA em banco hospedado.
-- Atenção ao publicar: todo vínculo que já existe fica suspenso até o operador definir confirmado_em.
-- Ordem das travas em todas as funções: membros, depois lojas, depois rascunho. Não define prazo de retenção.
begin; -- tudo ou nada

-- Vínculos antigos ficam suspensos até revisão administrativa.
alter table public.membros
  add column papel text not null default 'gestor' check (papel in ('proprietario','gestor')),
  add column confirmado_em timestamptz,
  add column revogado_em timestamptz;
create index membros_usuario on public.membros(user_id,loja_id);

create or replace function private.minhas_lojas() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select m.loja_id from public.membros m join auth.users u on u.id=m.user_id
  where m.user_id=auth.uid() and auth.jwt()->'is_anonymous'='false'::jsonb
    and u.is_anonymous is false and u.email_confirmed_at is not null
    and m.confirmado_em is not null and m.revogado_em is null
$$;
alter policy meu_vinculo on public.membros using
  (user_id=(select auth.uid()) and loja_id in (select private.minhas_lojas()));

-- Uma reconfirmação nunca autoriza uma submissão da geração anterior.
alter table public.membros add column geracao uuid not null default gen_random_uuid();
create function private.renovar_vinculo() returns trigger language plpgsql set search_path='' as $$
begin
  new.geracao:=gen_random_uuid();
  return new;
end $$;
create trigger renovar_vinculo before insert or update on public.membros
  for each row execute function private.renovar_vinculo();
revoke all on function private.renovar_vinculo() from public,anon,authenticated;
alter policy cardapio_publico on public.itens using (ativo and exists
  (select from public.lojas l where l.id=loja_id and l.ativa and not l.farmacia));

create table private.midias_publicas (
  loja_id uuid references public.lojas, ref uuid default gen_random_uuid(),
  primary key(loja_id,ref)
);
-- Um rascunho privado por nicho: trocar de atividade não apaga o anterior. No máximo um enviado por loja.
create table private.rascunhos (
  loja_id uuid references public.lojas, nicho smallint check (nicho between 0 and 4),
  dados jsonb not null, revisao uuid not null default gen_random_uuid(),
  enviado boolean not null default false,
  devolvido boolean not null default false, -- só o operador marca (recusar_perfil); é o que permite dizer "Devolvido"
  autor uuid not null, geracao uuid not null,
  primary key(loja_id,nicho)
);
create unique index rascunhos_um_enviado on private.rascunhos(loja_id) where enviado;
-- O que aconteceu com cada envio. "origem" é a revisão que a tela mandou para análise: ela a guarda antes de enviar e
-- reconhece o próprio envio mesmo sem resposta. Sem autor nem conteúdo. Só as funções deste arquivo gravam aqui.
create table private.envios (
  ordem bigint generated always as identity primary key,
  loja_id uuid not null references public.lojas, nicho smallint not null check (nicho between 0 and 4),
  origem uuid not null,
  estado text not null default 'pendente' check (estado in ('pendente','aprovado','devolvido','substituido')),
  unique(loja_id,origem)
);
create table public.perfis_aprovados (
  loja_id uuid primary key references public.lojas,
  nome text not null, categoria text not null, complemento text not null,
  perfil jsonb not null
);
alter table private.midias_publicas enable row level security;
alter table private.rascunhos enable row level security;
alter table private.envios enable row level security;
alter table public.perfis_aprovados enable row level security;
revoke all on private.midias_publicas,private.rascunhos,private.envios,public.perfis_aprovados from public,anon,authenticated;
grant select(loja_id,nome,categoria,complemento,perfil) on public.perfis_aprovados to anon,authenticated;
create policy somente_ativas on public.perfis_aprovados for select to anon,authenticated
  using (exists(select from public.lojas l where l.id=loja_id and l.ativa));
-- Quem tem vínculo vigente vê a própria loja e o próprio perfil antes da ativação.
create policy do_vinculo on public.perfis_aprovados for select to authenticated
  using (loja_id in (select private.minhas_lojas()));
create policy do_vinculo on public.lojas for select to authenticated
  using (id in (select private.minhas_lojas()));

create function private.semana(h jsonb) returns boolean language plpgsql immutable set search_path='' as $$
declare
  dias text[]:=array['mon','tue','wed','thu','fri','sat','sun'];
  i int; p jsonb; a int; b int; faixa int4multirange;
  usado int4multirange:='{}';
begin
  if (jsonb_typeof(h)='object' and h ?& dias and h-dias='{}'::jsonb) is not true then return false; end if;
  for i in 1..7 loop
    if jsonb_typeof(h->dias[i])<>'array' then return false; end if;
    for p in select value from jsonb_array_elements(h->dias[i]) loop
      if jsonb_typeof(p)<>'array' or jsonb_array_length(p)<>2 or
        ((p->>0) ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' and
         (p->>1) ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$') is not true then return false; end if;
      a:=(i-1)*1440+extract(epoch from (p->>0)::time)::int/60;
      b:=(i-1)*1440+extract(epoch from (p->>1)::time)::int/60;
      if a=b then return false; end if;
      if b<a then b:=b+1440; end if;
      faixa:=int4multirange(int4range(a,least(b,10080)),int4range(0,greatest(0,b-10080)));
      if usado && faixa then return false; end if;
      usado:=usado+faixa;
    end loop;
  end loop;
  return usado<>'{}'::int4multirange;
end $$;

-- Constrói a projeção pública só depois de verificar chaves e tipos inclusive dos itens.
create function private.projetar(l uuid,x jsonb) returns jsonb language plpgsql set search_path='' as $$
declare
  n int; i int; r jsonb; foto jsonb; k text; t text; campos text[]; tel text;
  base text[]:=array['n','store','bio','city','area','channel','contact','weeklyHours','items'];
  extra text[]; obrig text[]; ativos boolean;
begin
  if jsonb_typeof(x) is distinct from 'object' or octet_length(x::text)>262144 or
     (jsonb_typeof(x->'n')='number' and x->>'n' ~ '^[0-4]$') is not true then raise exception 'PERFIL'; end if;
  n:=(x->>'n')::int;
  extra:=case n when 0 then array['pickup','delivery'] when 1 then array['retail']
    when 3 then array['address'] when 4 then array['duty','address'] else array[]::text[] end;
  if n=0 and x->'pickup'='true'::jsonb then extra:=extra||array['address']; end if;
  if not (x ?& (base||array['kind','person'])) or x-(base||extra||array['kind','person'])<>'{}'::jsonb
    or jsonb_typeof(x->'items')<>'array' or jsonb_array_length(x->'items')<>5
    or not private.semana(x->'weeklyHours') then raise exception 'PERFIL'; end if;
  foreach k in array array['pickup','delivery','retail','duty'] loop
    if x?k and jsonb_typeof(x->k)<>'boolean' then raise exception 'BOOLEANO'; end if;
  end loop;
  if n=0 and not (x @> '{"pickup":true}' or x @> '{"delivery":true}') then raise exception 'ENTREGA'; end if;
  if n=4 or (n=0 and x @> '{"pickup":true}') then
    if not x?'address' then raise exception 'ENDERECO_PUBLICO'; end if;
  end if;
  foreach k in array array['person','kind','store','city','area','channel','contact','bio','address'] loop
    if k='address' and not x?k then continue; end if;
    t:=x->>k;
    if jsonb_typeof(x->k)<>'string' or length(btrim(t)) not between 2 and (case when k='bio' then 800 else 120 end)
      or t ~ '[[:cntrl:]<>]' or (k<>'contact' and t !~ '[[:alpha:]]')
      or (k in ('area','city') and t ~ '[0-9@/]+') then raise exception 'TEXTO_INVALIDO'; end if;
  end loop;
  tel:=regexp_replace(x->>'contact','[^0-9]','','g');
  if x->>'kind' not in ('Empresa','Autônomo') or x->>'channel' not in ('Telefone','WhatsApp')
    or x->>'contact' !~ '^[0-9 +().-]{10,22}$' or tel !~ '^(55)?[1-9]{2}(9[0-9]{8}|[2-5][0-9]{7})$'
    or tel ~ '^(.)\1+$' then raise exception 'CONTATO'; end if;
  for i in 0..4 loop
    ativos:=i<>4 and (i=n or (n=1 and i=3 and x @> '{"retail":true}'));
    if jsonb_typeof(x->'items'->i)<>'array' or (jsonb_array_length(x->'items'->i)>0)<>ativos
      then raise exception 'MODULO'; end if;
    for r in select value from jsonb_array_elements(x->'items'->i) loop
      campos:=array['title','group','photos','available']||
        case i when 0 then array['price','extra','daily','day','limit','priceType']
          when 1 then array['price','priceType','minutes','place']
          when 2 then array['area','docs','project','detail']
          else array['price','priceType','size','color'] end;
      if jsonb_typeof(r)<>'object' or r-campos<>'{}'::jsonb then raise exception 'ITEM'; end if;
      obrig:=array['title','group'];
      if i=2 then
        obrig:=obrig||array['area','docs'];
        if r?'project' then obrig:=obrig||array['detail'];
        elsif r?'detail' or jsonb_array_length(r->'photos')>0 then raise exception 'PROJETO'; end if;
        if (r->>'docs') !~ '^[[:alpha:] ,;-]+$' or r->>'area' ~ '[0-9@/]' then raise exception 'CHECKLIST'; end if;
      else
        if i=0 then
          if r?'priceType' and (r->>'priceType') is distinct from 'Fixo' then raise exception 'PRECO'; end if;
          if r @> '{"daily":true}' then
            obrig:=obrig||array['day','limit'];
            if (r->>'limit') !~ '^[1-9][0-9]{0,3}$' then raise exception 'LIMITE'; end if;
          elsif r ?| array['day','limit'] then raise exception 'DIA'; end if;
        elsif (r->>'priceType' in ('Fixo','Sob consulta') or (i=1 and r->>'priceType'='A partir de')) is not true
          then raise exception 'TIPO_PRECO'; end if;
        if r->>'priceType'='Sob consulta' then
          if r?'price' then raise exception 'SEM_PRECO'; end if;
        elsif ((r->>'price') ~ '^[0-9]{1,8}([.][0-9]{1,2})?$' and (r->>'price')::numeric>0
          and (r->>'price')::numeric<=99999999) is not true then raise exception 'PRECO'; end if;
        if i=1 and ((r->>'minutes') ~ '^[1-9][0-9]{0,3}$' and (r->>'minutes')::int<=1440
          and r->>'place' in ('No salão','Em domicílio','Ambos')) is not true then raise exception 'DURACAO'; end if;
      end if;
      if not r ?& obrig then raise exception 'OBRIGATORIO'; end if;
      for k in select jsonb_object_keys(r) loop
        t:=r->>k;
        if k='photos' then
          if jsonb_typeof(r->k)<>'array' or jsonb_array_length(r->k)>3 then raise exception 'MIDIA'; end if;
          for foto in select value from jsonb_array_elements(r->k) loop
            perform 1 from private.midias_publicas where loja_id=l and ref::text=(foto#>>'{}') for share;
            if not found then raise exception 'MIDIA'; end if;
          end loop;
        elsif k in ('available','daily') then
          if jsonb_typeof(r->k)<>'boolean' then raise exception 'FLAG'; end if;
        elsif k in ('price','minutes','limit') then
          if jsonb_typeof(r->k) not in ('number','string') then raise exception 'NUMERO'; end if;
        elsif jsonb_typeof(r->k)<>'string' or length(btrim(t)) not between 1 and 400 or t ~ '[[:cntrl:]<>]'
           or (k in ('docs','area','project','detail') and (length(btrim(t))<2 or t !~ '[[:alpha:]]'))
           then raise exception 'CAMPO_ITEM'; end if;
      end loop;
    end loop;
  end loop;
  return (select jsonb_object_agg(key,value) from jsonb_each(x) where key=any(base||extra));
end $$;
revoke all on function private.semana(jsonb),private.projetar(uuid,jsonb) from public,anon,authenticated;

-- Autorização no banco. O vínculo fica travado enquanto a edição está em curso: revogar espera, e vice-versa.
create function private.cadastro(p_loja uuid,p_acao text,p_dados jsonb,p_revisao uuid,p_nicho int)
returns jsonb language plpgsql security definer set search_path='' as $$
declare g uuid; farm boolean; n int; r private.rascunhos;
begin
  select m.geracao into g from public.membros m
    where m.loja_id=p_loja and m.user_id=auth.uid() and m.loja_id in (select private.minhas_lojas())
      and m.confirmado_em is not null and m.revogado_em is null for share of m;
  if not found then raise insufficient_privilege; end if;
  select farmacia into strict farm from public.lojas where id=p_loja for no key update;
  -- Em 'ler', p_revisao (opcional) é a referência de um envio desta loja: ela vem mesmo fora dos 50 recentes.
  if p_acao='ler' and p_dados is null and p_nicho is null then
    return jsonb_build_object(
      'rascunhos',coalesce((select jsonb_agg(to_jsonb(x)-array['autor','geracao','loja_id'] order by x.nicho)
        from private.rascunhos x where x.loja_id=p_loja),'[]'),
      'aprovado',(select to_jsonb(a)-'loja_id' from public.perfis_aprovados a where a.loja_id=p_loja),
      'envios',coalesce((select jsonb_agg(jsonb_build_object('nicho',e.nicho,'origem',e.origem,'estado',e.estado) order by e.ordem)
        from (select * from private.envios where loja_id=p_loja and (origem=p_revisao or ordem in
          (select ordem from private.envios where loja_id=p_loja order by ordem desc limit 50))) e),'[]'));
  elsif p_acao='salvar' and p_dados is not null then
    perform private.projetar(p_loja,p_dados);
    n:=(p_dados->>'n')::int;
    if p_nicho is not null and p_nicho<>n then raise exception 'NICHO'; end if;
    if (n=4)<>farm then raise exception 'FARMACIA'; end if;
    select * into r from private.rascunhos where loja_id=p_loja and nicho=n;
    if p_revisao is distinct from r.revisao then raise exception 'REVISAO_DESATUALIZADA'; end if;
    insert into private.rascunhos(loja_id,nicho,dados,autor,geracao) values(p_loja,n,p_dados,auth.uid(),g)
      on conflict(loja_id,nicho) do update set dados=excluded.dados,autor=excluded.autor,geracao=excluded.geracao,
        revisao=excluded.revisao,enviado=false,devolvido=false
      returning * into r;
    update private.envios set estado='substituido' where loja_id=p_loja and nicho=n and estado='pendente';
  elsif p_acao='enviar' and p_dados is null then
    select * into r from private.rascunhos where loja_id=p_loja and nicho=p_nicho;
    if not found or p_revisao is distinct from r.revisao then raise exception 'REVISAO_DESATUALIZADA'; end if;
    perform private.projetar(p_loja,r.dados);
    if (r.nicho=4)<>farm then raise exception 'FARMACIA'; end if;
    update private.rascunhos set enviado=false,revisao=gen_random_uuid() where loja_id=p_loja and enviado and nicho<>p_nicho;
    update private.rascunhos set enviado=true,devolvido=false,autor=auth.uid(),geracao=g,revisao=gen_random_uuid()
      where loja_id=p_loja and nicho=p_nicho returning * into r;
    update private.envios set estado='substituido' where loja_id=p_loja and estado='pendente';
    insert into private.envios(loja_id,nicho,origem) values(p_loja,p_nicho,p_revisao);
  else raise exception 'ACAO_INVALIDA'; end if;
  return to_jsonb(r)-array['autor','geracao','loja_id'];
end $$;
create function public.cadastro(p_loja uuid,p_acao text,p_dados jsonb default null,p_revisao uuid default null,p_nicho int default null)
returns jsonb language sql security invoker set search_path='' as $$
  select private.cadastro(p_loja,p_acao,p_dados,p_revisao,p_nicho)
$$;
revoke all on function private.cadastro(uuid,text,jsonb,uuid,int),public.cadastro(uuid,text,jsonb,uuid,int) from public,anon,authenticated;
grant execute on function private.cadastro(uuid,text,jsonb,uuid,int),public.cadastro(uuid,text,jsonb,uuid,int) to authenticated;

-- Exclusivo do operador de confiança, por SQL. Não existe endpoint de aprovação.
create function private.aprovar_perfil(p_loja uuid,p_revisao uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare r private.rascunhos; farm boolean; pub jsonb; antes text; agora_e text;
begin
  select * into strict r from private.rascunhos where loja_id=p_loja and enviado and revisao=p_revisao;
  perform 1 from public.membros m join auth.users u on u.id=m.user_id
    where m.loja_id=p_loja and m.user_id=r.autor and m.geracao=r.geracao and m.confirmado_em is not null
      and m.revogado_em is null and u.is_anonymous is false and u.email_confirmed_at is not null for share of m;
  if not found then raise insufficient_privilege; end if;
  select farmacia into strict farm from public.lojas where id=p_loja for no key update;
  select * into strict r from private.rascunhos where loja_id=p_loja and enviado and revisao=p_revisao for update;
  if (r.nicho=4)<>farm then raise exception 'FARMACIA'; end if;
  -- "duty" é simulação do aparelho: plantão validado não vem de quem se cadastra.
  pub:=private.projetar(p_loja,r.dados)-'duty';
  agora_e:=(array['alimentacao','beleza','orcamento','varejo','farmacia'])[r.nicho+1];
  -- Lida com a loja travada: é a atividade para a qual o cardápio atual foi conferido (nula = nunca conferida).
  select categoria into antes from public.perfis_aprovados where loja_id=p_loja;
  insert into public.perfis_aprovados(loja_id,nome,categoria,complemento,perfil) values(p_loja,pub->>'store',
      agora_e,
      case when pub @> '{"retail":true}' then 'produtos' else '' end,pub)
    on conflict(loja_id) do update set nome=excluded.nome,categoria=excluded.categoria,
      complemento=excluded.complemento,perfil=excluded.perfil;
  -- Só a aprovação muda o que o app e o checkout leem. Ativar a loja e ligar pedidos continuam à parte.
  update public.lojas set nome=pub->>'store',horarios=pub->'weeklyHours',
    faz_entrega=case when r.nicho=0 then coalesce((pub->>'delivery')::boolean,false) else faz_entrega end,
    faz_retirada=case when r.nicho=0 then coalesce((pub->>'pickup')::boolean,false) else faz_retirada end,
    aceita_pedidos=aceita_pedidos and r.nicho in (0,3)
    where id=p_loja;
  -- Troca de atividade (ou primeira conferência): itens e preços antigos não voltam a vender sozinhos. Nada é apagado,
  -- pedidos já feitos seguem como estão, e só o operador religa. O pedido em gravação segura a loja (for share).
  if antes is distinct from agora_e then
    update public.lojas set aceita_pedidos=false where id=p_loja;
    update public.itens set ativo=false where loja_id=p_loja and ativo;
  end if;
  update private.envios set estado='aprovado' where loja_id=p_loja and nicho=r.nicho and estado='pendente';
  delete from private.rascunhos where loja_id=p_loja and nicho=r.nicho;
end $$;
create function private.recusar_perfil(p_loja uuid,p_revisao uuid)
returns void language plpgsql security invoker set search_path='' as $$
declare n int;
begin
  update private.rascunhos set enviado=false,devolvido=true,revisao=gen_random_uuid() where loja_id=p_loja and enviado and revisao=p_revisao
    returning nicho into n;
  if not found then raise no_data_found; end if;
  update private.envios set estado='devolvido' where loja_id=p_loja and nicho=n and estado='pendente';
end $$;
revoke all on function private.aprovar_perfil(uuid,uuid),private.recusar_perfil(uuid,uuid) from public,anon,authenticated;
-- "Acabou" e "Fechado hoje" passam a conferir a revogação na própria linha travada. Sem isso, quem esperava a trava
-- de uma revogação por UPDATE ainda gravava. Se a migração 20261224090000 for reaplicada, reaplique este trecho.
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
      and m.confirmado_em is not null and m.revogado_em is null for share of m;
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
      and m.confirmado_em is not null and m.revogado_em is null for share of m;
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

-- Mudar o estado do pedido segue a mesma regra: sem isto, quem esperava o pedido (outro toque na mesma loja) ainda
-- gravava depois de uma revogação já confirmada. O vínculo é travado antes do pedido (ordem: membros, depois o resto).
create or replace function public.mudar_estado_pedido(p_pedido uuid, p_acao text, p_motivo text default '') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p public.pedidos; alvo text; v_agora timestamptz; v_loja uuid;
begin
  select loja_id into v_loja from public.pedidos where id = p_pedido;
  perform 1 from public.membros m
    where m.loja_id = v_loja and m.user_id = auth.uid() and m.loja_id in (select private.minhas_lojas())
      and m.confirmado_em is not null and m.revogado_em is null for share of m;
  if not found then return jsonb_build_object('erro', 'PEDIDO_NAO_ENCONTRADO'); end if;
  select * into p from public.pedidos where id = p_pedido and loja_id = v_loja for update;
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
  v_agora := private.agora(); -- depois das esperas
  update public.pedidos set estado = alvo, atualizado_em = v_agora,
    motivo_cancelamento = case when p_acao = 'cancel' and p_motivo in ('Acabou um item do pedido', 'Não entregamos nesse endereço',
      'A loja vai fechar', 'Não consegui falar com o cliente') then p_motivo else '' end
    where id = p.id;
  insert into public.pedido_historico values (p.id, alvo, v_agora);
  return jsonb_build_object('pedido', private.pedido_json(p.id));
end $$;

commit;
