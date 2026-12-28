"use strict";
/* Regras do banco num Postgres descartável. Uso: node --test supabase/tests/pedidos.test.js (precisa do PostgreSQL 15+ instalado). */
var test = require("node:test");
var assert = require("node:assert");
var fs = require("fs");
var os = require("os");
var path = require("path");
var child = require("child_process");

var BIN = process.env.PG_BIN || "/usr/lib/postgresql/16/bin";
var ROOT = path.join(__dirname, "..");
var dir = fs.mkdtempSync(path.join(os.tmpdir(), "vitrine-pg-"));
var port = String(55000 + (process.pid % 1000));
var asRoot = process.getuid && process.getuid() === 0; /* o Postgres não roda como root */

function server(args) {
  var full = [path.join(BIN, "pg_ctl")].concat(args);
  return asRoot ? child.execFileSync("su", ["postgres", "-c", full.map(function (a) { return "'" + a + "'"; }).join(" ")], { stdio: "ignore" })
    : child.execFileSync(full[0], full.slice(1), { stdio: "ignore" });
}
var PSQL = ["-h", dir, "-p", port, "-U", "postgres", "-d", "postgres", "-X", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1"];
function run(sql) { return child.execFileSync(path.join(BIN, "psql"), PSQL, { input: sql, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim(); }

var CLIENT_A = "00000000-0000-0000-0000-00000000000a";
var CLIENT_B = "00000000-0000-0000-0000-00000000000b";
var OWNER_TREVO = "00000000-0000-0000-0000-0000000000c1";
var OWNER_ICE = "00000000-0000-0000-0000-0000000000c2";
var TREVO = "lanchonete-do-trevo-demo";

function asSql(user, sql, anonymous) {
  var claims = JSON.stringify({ sub: user, is_anonymous: Boolean(anonymous) });
  return "set role authenticated; set request.jwt.claims = '" + claims + "';\n" + sql;
}
function as(user, sql, anonymous) { return run(asSql(user, sql, anonymous)); }
function lit(value) { return "'" + JSON.stringify(value).replace(/'/g, "''") + "'::jsonb"; }
var keySeq = 0;
function order(changes) {
  keySeq += 1;
  return Object.assign({ chave: "chave-de-teste-" + String(keySeq).padStart(4, "0"), loja: TREVO, modo: "delivery", nome: "Cliente Teste",
    endereco: "Rua Fictícia, 1", meio: "Dinheiro", troco_para_centavos: 5000, total_centavos: 4700,
    itens: [{ item: "x-salada", quantidade: 2, preco_centavos: 1800, adicionais: [{ nome: "Bacon", preco_centavos: 300 }] }] }, changes);
}
function send(user, body, anonymous) { return JSON.parse(as(user, "select public.enviar_pedido(" + lit(body) + ");", anonymous !== false)); }
function codes(result) { return (result.problemas || []).map(function (p) { return p.codigo; }); }
function count() { return Number(run("select count(*) from public.pedidos;")); }
/* Quarta, 23/12/2026, 19h em Ibirá. */
function clock(iso) { run("create or replace function private.agora() returns timestamptz language sql stable set search_path = '' as $f$ select timestamptz '" + iso + "' $f$;"); }

test.before(function () {
  if (asRoot) { child.execFileSync("chown", ["postgres", dir]); }
  var init = [path.join(BIN, "initdb"), "-D", path.join(dir, "data"), "-U", "postgres", "--auth=trust", "-E", "UTF8", "--locale=C.UTF-8"];
  if (asRoot) { child.execFileSync("su", ["postgres", "-c", init.join(" ")], { stdio: "ignore" }); }
  else { child.execFileSync(init[0], init.slice(1), { stdio: "ignore" }); }
  server(["-D", path.join(dir, "data"), "-l", path.join(dir, "log"), "-o", "-p " + port + " -k " + dir + " -c listen_addresses=''", "-w", "start"]);
  run(fs.readFileSync(path.join(__dirname, "supabase_local.sql"), "utf8"));
  fs.readdirSync(path.join(ROOT, "migrations")).sort().forEach(function (file) { run(fs.readFileSync(path.join(ROOT, "migrations", file), "utf8")); });
  run(fs.readFileSync(path.join(ROOT, "seed.sql"), "utf8"));
  run(fs.readFileSync(path.join(ROOT, "seed.sql"), "utf8")); /* rodar de novo não duplica */
  run("insert into auth.users values ('" + [CLIENT_A, CLIENT_B, OWNER_TREVO, OWNER_ICE].join("'),('") + "');" +
    "insert into public.membros (loja_id, confirmado_em, user_id) select id, now(), '" + OWNER_TREVO + "' from public.lojas where slug = '" + TREVO + "';" +
    "insert into public.membros (loja_id, confirmado_em, user_id) select id, now(), '" + OWNER_ICE + "' from public.lojas where slug = 'sorveteria-geladinho-demo';");
  clock("2026-12-23 19:00:00-03");
});
test.after(function () {
  try { server(["-D", path.join(dir, "data"), "-m", "immediate", "stop"]); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

var first;
test("pedido certo é gravado com total, itens e troco", function () {
  var result = send(CLIENT_A, order());
  assert.ok(result.pedido, JSON.stringify(result));
  first = result.pedido;
  assert.strictEqual(first.estado, "sent");
  assert.strictEqual(first.total_centavos, 4700);
  assert.strictEqual(first.taxa_entrega_centavos, 500);
  assert.strictEqual(first.troco_para_centavos, 5000);
  assert.strictEqual(first.itens[0].preco_unitario_centavos, 2100);
  assert.match(first.codigo, /^[A-Z0-9]{4}$/);
  assert.strictEqual("cliente_id" in first, false);
});

test("repetir a mesma chave devolve o mesmo pedido; outro conteúdo ou outra pessoa é recusado", function () {
  var body = order();
  var one = send(CLIENT_A, body);
  var before = count();
  var two = send(CLIENT_A, body);
  assert.strictEqual(two.repetido, true);
  assert.strictEqual(two.pedido.id, one.pedido.id);
  assert.strictEqual(send(CLIENT_A, Object.assign({}, body, { nome: "Outro" })).erro, "CHAVE_COM_OUTRO_CONTEUDO");
  assert.strictEqual(send(CLIENT_B, body).erro, "CHAVE_EM_USO");
  assert.strictEqual(count(), before);
});

test("25 envios simultâneos da mesma chave geram 1 pedido", async function () {
  var body = order();
  var before = count();
  var sql = asSql(CLIENT_B, "select public.enviar_pedido(" + lit(body) + ");", true);
  var results = await Promise.all(Array.from({ length: 25 }, function () {
    return new Promise(function (resolve, reject) {
      var proc = child.execFile(path.join(BIN, "psql"), PSQL, function (error, out) { error ? reject(error) : resolve(JSON.parse(out.trim())); });
      proc.stdin.end(sql);
    });
  }));
  assert.strictEqual(new Set(results.map(function (r) { return r.pedido.id; })).size, 1);
  assert.strictEqual(count(), before + 1);
});

test("preço, total, Acabou, adicional, meio, troco e modo errados não gravam", function () {
  var before = count();
  var line = order().itens[0];
  assert.deepStrictEqual(codes(send(CLIENT_A, order({ itens: [Object.assign({}, line, { preco_centavos: 1 })] }))), ["PRECO_MUDOU"]);
  assert.deepStrictEqual(codes(send(CLIENT_A, order({ total_centavos: 1 }))), ["TOTAL_DIFERENTE"]);
  assert.ok(codes(send(CLIENT_A, order({ itens: [Object.assign({}, line, { item: "suco-laranja", preco_centavos: 900, adicionais: [] })] }))).includes("ACABOU"));
  assert.ok(codes(send(CLIENT_A, order({ itens: [Object.assign({}, line, { adicionais: [{ nome: "Ouro", preco_centavos: 1 }] })] }))).includes("ADICIONAL_INDISPONIVEL"));
  assert.ok(codes(send(CLIENT_A, order({ meio: "Cheque", troco_para_centavos: null }))).includes("MEIO_NAO_ACEITO"));
  assert.deepStrictEqual(codes(send(CLIENT_A, order({ troco_para_centavos: 100 }))), ["TROCO_INVALIDO"]);
  assert.ok(codes(send(CLIENT_A, order({ loja: "doces-da-dona-cida-demo" }))).includes("MODO_INDISPONIVEL"));
  assert.strictEqual(count(), before);
});

test("formato ruim é recusado sem erro do banco", function () {
  [order({ nome: "" }), order({ modo: null }), order({ endereco: "" }), order({ itens: [] }), order({ itens: [3] }),
    order({ total_centavos: "4700" }), order({ nome: "x".repeat(81) }),
    order({ itens: [{ item: "x-salada", quantidade: 21, preco_centavos: 1800 }] })].forEach(function (body) {
    assert.strictEqual(send(CLIENT_A, body).erro, "PEDIDO_INVALIDO", JSON.stringify(body));
  });
});

test("loja fechada pelo horário, pelo dia ou pelo recesso não recebe; turno da madrugada vale", function () {
  clock("2026-12-23 10:00:00-03");
  assert.ok(codes(send(CLIENT_A, order())).includes("LOJA_FECHADA"));
  clock("2026-12-26 00:10:00-03"); /* sábado 00h10: ainda o turno de sexta (18h às 00h30) */
  assert.ok(send(CLIENT_A, order()).pedido);
  run("update public.lojas set fechada_hoje_em = '2026-12-25' where slug = '" + TREVO + "';");
  assert.ok(codes(send(CLIENT_A, order())).includes("LOJA_FECHADA"));
  clock("2026-12-23 19:00:00-03");
  run("update public.lojas set fechada_hoje_em = null, recesso_ate = '2026-12-23' where slug = '" + TREVO + "';");
  assert.ok(codes(send(CLIENT_A, order())).includes("LOJA_FECHADA"));
  run("update public.lojas set recesso_ate = null where slug = '" + TREVO + "';");
});

test("farmácia não recebe pedido, nem por engano de cadastro", function () {
  assert.throws(function () { run("insert into public.lojas (slug, nome, farmacia) values ('f', 'F', true);"); });
});

test("toda função nossa fixa o search_path; a ajudante de RLS do Supabase não é chamável pela API", function () {
  assert.strictEqual(run("select coalesce(string_agg(n.nspname || '.' || p.proname, ','), '') from pg_proc p join pg_namespace n on n.oid = p.pronamespace " +
    "where n.nspname in ('public', 'private') and p.proname <> 'rls_auto_enable' and not coalesce(p.proconfig::text like '%search_path=%', false);"), "");
  ["anon", "authenticated"].forEach(function (role) {
    assert.strictEqual(run("select has_function_privilege('" + role + "', 'public.rls_auto_enable()', 'execute');"), "f", role);
  });
});

test("cada cliente vê só os seus; cada loja vê só os dela", function () {
  var total = count();
  var see = function (user, table) { return Number(as(user, "select count(*) from public." + table + ";")); };
  var mine = see(CLIENT_A, "pedidos");
  assert.ok(mine > 0 && mine < total);
  assert.strictEqual(mine + see(CLIENT_B, "pedidos"), total);
  assert.strictEqual(see(OWNER_TREVO, "pedidos"), total);
  assert.strictEqual(see(OWNER_ICE, "pedidos"), 0);
  assert.strictEqual(see(OWNER_ICE, "pedido_itens"), 0);
  assert.strictEqual(see(OWNER_ICE, "pedido_historico"), 0);
  assert.strictEqual(see(OWNER_ICE, "membros"), 1);
});

test("ninguém grava direto, nem lê as chaves; visitante sem sessão não envia nem lê pedidos", function () {
  ["update public.pedidos set total_centavos = 0;", "delete from public.pedidos;", "update public.itens set preco_centavos = 1;",
    "insert into public.membros (loja_id, confirmado_em, user_id) select id, now(), '" + CLIENT_A + "' from public.lojas limit 1;", "select * from public.tentativas;",
    "truncate public.pedidos cascade;"].forEach(function (sql) {
    assert.throws(function () { as(CLIENT_A, sql); }, /permission denied/, sql);
  });
  ["select * from public.pedidos;", "select public.enviar_pedido('{}'::jsonb);", "select private.pedido_json('" + first.id + "');"].forEach(function (sql) {
    assert.throws(function () { run("set role anon;\n" + sql); }, /permission denied/, sql);
  });
  assert.throws(function () { as(CLIENT_B, "select private.pedido_json('" + first.id + "');"); }, /permission denied/);
  assert.ok(Number(run("set role anon; select count(*) from public.itens;")) > 0);
});

test("só a loja do pedido muda o estado, na ordem certa", function () {
  var change = function (user, action, anonymous) {
    return JSON.parse(as(user, "select public.mudar_estado_pedido('" + first.id + "', '" + action + "');", anonymous));
  };
  assert.strictEqual(change(OWNER_ICE, "receive").erro, "PEDIDO_NAO_ENCONTRADO");
  assert.strictEqual(change(CLIENT_A, "receive").erro, "PEDIDO_NAO_ENCONTRADO");
  assert.strictEqual(change(OWNER_TREVO, "receive", true).erro, "PEDIDO_NAO_ENCONTRADO"); /* sessão anônima nunca é lojista */
  assert.strictEqual(change(OWNER_TREVO, "finish").erro, "ESTADO_INCOMPATIVEL");
  ["receive", "receive", "prepare", "dispatch", "finish"].forEach(function (action) { assert.ok(!change(OWNER_TREVO, action).erro, action); });
  assert.strictEqual(change(OWNER_TREVO, "cancel").erro, "ESTADO_INCOMPATIVEL");
  assert.strictEqual(change(OWNER_TREVO, "x").erro, "ACAO_INVALIDA");
});

test("Acabou: só a loja dona do item marca, e o envio seguinte é recusado", function () {
  var itemId = run("select id from public.itens where slug = 'x-salada';");
  var mark = function (user) { return JSON.parse(as(user, "select public.marcar_acabou('" + itemId + "', true, 0);")); };
  assert.strictEqual(mark(OWNER_ICE).erro, "ITEM_NAO_ENCONTRADO");
  assert.strictEqual(mark(OWNER_TREVO).ok, true);
  assert.ok(codes(send(CLIENT_A, order())).includes("ACABOU"));
  run("update public.itens set acabou = false;");
});

test("desistir de um envio bloqueia o envio atrasado; consultar não vaza o pedido alheio", function () {
  var body = order();
  var abandon = function (user, key) { return JSON.parse(as(user, "select public.abandonar_tentativa('" + key + "');", true)); };
  var ask = function (user, key) { return JSON.parse(as(user, "select public.consultar_tentativa('" + key + "');", true)); };
  assert.strictEqual(ask(CLIENT_A, body.chave).erro, "NAO_REGISTRADA");
  assert.strictEqual(abandon(CLIENT_A, body.chave).abandonada, true);
  assert.strictEqual(send(CLIENT_A, body).erro, "TENTATIVA_ABANDONADA");
  var sent = order();
  var made = send(CLIENT_A, sent);
  assert.strictEqual(ask(CLIENT_A, sent.chave).pedido.id, made.pedido.id);
  assert.strictEqual(abandon(CLIENT_A, sent.chave).pedido.id, made.pedido.id);
  assert.strictEqual(ask(CLIENT_B, sent.chave).erro, "NAO_REGISTRADA");
});

test("freio: no máximo 10 pedidos por hora por sessão", function () {
  run("delete from public.pedidos;");
  for (var i = 0; i < 10; i += 1) { assert.ok(send(CLIENT_A, order()).pedido); }
  assert.strictEqual(send(CLIENT_A, order()).erro, "MUITOS_PEDIDOS");
});

test("bug loja fecha enquanto o pedido espera o item: o fechamento só vale depois que o pedido termina", async function () {
  var background = function (sql) {
    return new Promise(function (resolve, reject) {
      var psql = child.execFile(path.join(BIN, "psql"), PSQL, { encoding: "utf8" }, function (error, stdout) { if (error) { reject(error); } else { resolve(stdout.trim()); } });
      psql.stdin.end(sql);
    });
  };
  var wait = function (ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); };
  clock("2026-12-23 19:00:00-03");
  var holdItem = background("begin; select 1 from public.itens where slug = 'x-salada' for update; select pg_sleep(1.5); commit;");
  await wait(400);
  var before = count();
  var sending = background(asSql(CLIENT_B, "select public.enviar_pedido(" + lit(order()) + ");", true));
  await wait(400);
  await background("update public.lojas set fechada_hoje_em = date '2026-12-23' where slug = '" + TREVO + "';");
  var whenClosed = count();
  await Promise.all([holdItem, sending]);
  run("update public.lojas set fechada_hoje_em = null where slug = '" + TREVO + "';");
  assert.strictEqual(count(), whenClosed, "um pedido foi gravado depois que o fechamento já valia");
  assert.strictEqual(count(), before + 1);
});

var runBackground = function (sql) {
  return new Promise(function (resolve, reject) {
    var psql = child.execFile(path.join(BIN, "psql"), PSQL, { encoding: "utf8" }, function (error, stdout) { if (error) { reject(error); } else { resolve(stdout.trim()); } });
    psql.stdin.end(sql);
  });
};
var pause = function (ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); };

test("bug o horário vira enquanto o pedido espera o item: o pedido é recusado", async function () {
  run("create table public.relogio (agora timestamptz not null); insert into public.relogio values ('2026-12-23 19:00:00-03');" +
    "create or replace function private.agora() returns timestamptz language sql volatile security definer set search_path = '' as $f$ select agora from public.relogio $f$;");
  var holdItem = runBackground("begin; select 1 from public.itens where slug = 'x-salada' for update; select pg_sleep(1.5); commit;");
  await pause(400);
  var sending = runBackground(asSql(CLIENT_B, "select public.enviar_pedido(" + lit(order()) + ");", true));
  await pause(400);
  run("update public.relogio set agora = '2026-12-24 04:00:00-03';");
  var answer = await sending;
  await holdItem;
  run("drop table public.relogio cascade;");
  clock("2026-12-23 19:00:00-03");
  assert.deepStrictEqual(codes(JSON.parse(answer.split("\n").pop())), ["LOJA_FECHADA"]);
});

var CARD_CLIENT = "00000000-0000-0000-0000-00000000000d";
test("cartão na entrega não vale na retirada, nem cartão na loja na entrega", function () {
  run("insert into auth.users values ('" + CARD_CLIENT + "') on conflict do nothing;");
  run("update public.lojas set meios_pagamento = array['Pix','Cartão na entrega','Cartão na loja'], faz_retirada = true where slug = '" + TREVO + "';");
  var pickup = send(CARD_CLIENT, order({ modo: "pickup", meio: "Cartão na entrega", troco_para_centavos: null, total_centavos: 4200 }));
  var delivery = send(CARD_CLIENT, order({ meio: "Cartão na loja", troco_para_centavos: null }));
  var counter = send(CARD_CLIENT, order({ modo: "pickup", meio: "Cartão na loja", troco_para_centavos: null, total_centavos: 4200 }));
  assert.deepStrictEqual(codes(pickup), ["MEIO_NAO_ACEITO"]);
  assert.deepStrictEqual(codes(delivery), ["MEIO_NAO_ACEITO"]);
  assert.ok(counter.pedido, JSON.stringify(counter));
  run("update public.lojas set meios_pagamento = array['Pix','Dinheiro','Cartão na entrega'] where slug = '" + TREVO + "';");
});

test("painel: a conta da loja lê o próprio vínculo com o nome da loja; sem vínculo não lê nenhum", function () {
  var mine = "select count(l.slug) from public.membros m join public.lojas l on l.id = m.loja_id;";
  assert.ok(Number(as(OWNER_TREVO, mine)) > 0);
  assert.strictEqual(Number(as(CLIENT_A, mine, true)), 0);
});

/* --- patch de segurança: abuso e dados mínimos --- */
var SPAMMER = "00000000-0000-0000-0000-0000000000f1", QUITTER = "00000000-0000-0000-0000-0000000000f2", BUYER = "00000000-0000-0000-0000-0000000000f3";
var keyFor = function (tag, i) { return tag + "-" + String(i).padStart(24, "0"); };
var attemptsOf = function (user) { return Number(run("select count(*) from public.tentativas where cliente_id = '" + user + "';")); };

test("bug recusas sem limite: depois de 30 tentativas em 1 hora nada novo é gravado, e a repetição continua respondendo", function () {
  run("insert into auth.users values ('" + SPAMMER + "') on conflict do nothing;");
  var bad = function (i) { return send(SPAMMER, order({ chave: keyFor("abuso", i), total_centavos: 1 })); };
  var first = bad(0);
  for (var i = 1; i < 30; i += 1) { bad(i); }
  assert.strictEqual(bad(30).erro, "MUITAS_TENTATIVAS");
  assert.strictEqual(attemptsOf(SPAMMER), 30);
  assert.deepStrictEqual(bad(0), first);
});

test("bug chaves abandonadas sem limite: no máximo 20 novas por hora; a de um pedido gravado sempre responde", function () {
  run("insert into auth.users values ('" + QUITTER + "') on conflict do nothing;");
  var abandon = function (key) { return JSON.parse(as(QUITTER, "select public.abandonar_tentativa('" + key + "');", true)); };
  var saved = send(QUITTER, order({ chave: keyFor("gravado", 0), meio: "Pix", troco_para_centavos: null }));
  assert.ok(saved.pedido, JSON.stringify(saved));
  for (var i = 0; i < 20; i += 1) { assert.ok(abandon(keyFor("desisto", i)).abandonada); }
  assert.strictEqual(abandon(keyFor("desisto", 20)).erro, "MUITAS_TENTATIVAS");
  assert.strictEqual(attemptsOf(QUITTER), 21);
  assert.ok(abandon(keyFor("gravado", 0)).pedido);
  assert.ok(abandon(keyFor("desisto", 3)).abandonada);
});

test("bug envio gigante era processado: acima de 32 KB é recusado antes de qualquer trava, sem gastar chave", function () {
  run("insert into auth.users values ('" + BUYER + "') on conflict do nothing;");
  var huge = send(BUYER, order({ chave: keyFor("gigante", 0), lixo: "x".repeat(40000) }));
  assert.strictEqual(huge.erro, "PEDIDO_INVALIDO");
  assert.strictEqual(attemptsOf(BUYER), 0);
});

test("bug select=* do app antigo passava a ser recusado: lê tudo, sem o identificador da conta, e cada um só o seu", function () {
  var keys = function (user, anonymous) { return JSON.parse(as(user, "select coalesce(json_agg(to_jsonb(p)), '[]') from (select * from public.pedidos) p;", anonymous)); };
  var owner = keys(OWNER_TREVO);
  assert.ok(owner.length > 0);
  assert.strictEqual(owner.some(function (row) { return "cliente_id" in row; }), false);
  assert.strictEqual(keys(SPAMMER, true).length, 0);
  assert.strictEqual(keys(OWNER_ICE).length, 0);
  assert.strictEqual(keys(BUYER, true).length, 0);
  var mine = keys(QUITTER, true);
  assert.strictEqual(mine.length, 1);
  assert.strictEqual(Number(as(QUITTER, "select count(*) from public.pedido_itens;", true)), 1);
  assert.throws(function () { as(OWNER_TREVO, "select * from private.pedido_donos;"); }, /permission denied/);
  assert.throws(function () { as(OWNER_TREVO, "select cliente_id from public.pedidos;"); }, /does not exist/);
});

test("apagar a conta continua apagando os pedidos dela, com itens e histórico", function () {
  var id = JSON.parse(as(QUITTER, "select to_json(id) from public.pedidos;", true));
  run("delete from auth.users where id = '" + QUITTER + "';");
  assert.strictEqual(run("select count(*) from public.pedidos where id = '" + id + "';"), "0");
  assert.strictEqual(run("select count(*) from public.pedido_itens where pedido_id = '" + id + "';"), "0");
});

/* Proposta, fora das migrações: só roda aqui, no banco descartável, e altera o esquema (fica por último). */
var LEAVING = "00000000-0000-0000-0000-00000000000e";
test("proposta de retenção: excluir a conta mantém o pedido da loja sem nome, endereço nem observações", function () {
  run("insert into auth.users values ('" + LEAVING + "') on conflict do nothing;");
  run(fs.readFileSync(path.join(ROOT, "propostas", "retencao_anonimizacao.sql"), "utf8"));
  var mine = send(LEAVING, order({ observacao: "portão azul", quando: "às 20h", itens: [{ item: "x-salada", quantidade: 2, preco_centavos: 1800, observacao: "sem tomate", adicionais: [{ nome: "Bacon", preco_centavos: 300 }] }] }));
  assert.ok(mine.pedido, JSON.stringify(mine));
  run("delete from auth.users where id = '" + LEAVING + "';");
  var id = mine.pedido.id;
  assert.strictEqual(run("select count(*) from private.pedido_donos where pedido_id = '" + id + "';"), "0");
  assert.strictEqual(run("select cliente_nome, endereco || referencia || observacao || quando, total_centavos from public.pedidos where id = '" + id + "';"), "(conta excluída)||4700");
  assert.strictEqual(run("select string_agg(observacao, '') from public.pedido_itens where pedido_id = '" + id + "';"), "");
  assert.strictEqual(run("select count(*) from public.pedido_historico where pedido_id = '" + id + "';"), "1");
  assert.strictEqual(run("select count(*) from public.tentativas where cliente_id = '" + LEAVING + "';"), "0");
  assert.strictEqual(as(OWNER_TREVO, "select count(*) from public.pedidos where id = '" + id + "';"), "1");
});
