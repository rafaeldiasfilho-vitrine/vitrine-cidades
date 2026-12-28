"use strict";
/* Cadastro, aprovação, vínculo e revogação num Postgres descartável. Uso: node --test supabase/tests/cadastro.test.js */
var test = require("node:test");
var assert = require("node:assert");
var fs = require("fs");
var os = require("os");
var path = require("path");
var child = require("child_process");

var BIN = process.env.PG_BIN || "/usr/lib/postgresql/16/bin";
var ROOT = path.join(__dirname, "..");
var dir = fs.mkdtempSync(path.join(os.tmpdir(), "vitrine-cad-"));
var port = String(58000 + (process.pid % 1000));
var asRoot = process.getuid && process.getuid() === 0;
var PSQL = ["-h", dir, "-p", port, "-U", "postgres", "-d", "postgres", "-X", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1"];
function run(sql) { return child.execFileSync(path.join(BIN, "psql"), PSQL, { input: sql, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim(); }
function pg(command) { if (asRoot) { child.execFileSync("su", ["postgres", "-c", command.map(function (a) { return "'" + a + "'"; }).join(" ")], { stdio: "ignore" }); } else { child.execFileSync(command[0], command.slice(1), { stdio: "ignore" }); } }


var A = "00000000-0000-0000-0000-0000000000c1", B = "00000000-0000-0000-0000-0000000000c2", A2 = "00000000-0000-0000-0000-0000000000c3";
var CLIENT = "00000000-0000-0000-0000-00000000000a", PENDING = "00000000-0000-0000-0000-0000000000c4";
var storeA, storeB, pharmacy;

function lit(value) { return value === null || value === undefined ? "null" : "'" + JSON.stringify(value).replace(/'/g, "''") + "'::jsonb"; }
function who(user, anonymous) { return "set role authenticated; set request.jwt.claims = '" + JSON.stringify({ sub: user, is_anonymous: Boolean(anonymous) }) + "';\n"; }
function call(store, action, data, revision, niche) {
  return "public.cadastro('" + store + "', '" + action + "', " + lit(data) + ", " + (revision ? "'" + revision + "'" : "null") + ", " + (niche === undefined ? "null" : niche) + ")";
}
function cad(user, store, action, data, revision, niche, anonymous) { return JSON.parse(run(who(user, anonymous) + "select " + call(store, action, data, revision, niche) + ";")); }
function approve(store, revision) { run("select private.aprovar_perfil('" + store + "', '" + revision + "');"); }
function refused(fn, pattern) { assert.throws(fn, function (error) { return pattern.test(String(error.stderr)); }); }
function week(extra) { return Object.assign({ mon: [["08:00", "12:00"], ["14:00", "18:00"]], tue: [], wed: [], thu: [], fri: [], sat: [["20:00", "03:00"]], sun: [] }, extra || {}); }
var ITEM = [
  { title: "Prato da casa", group: "Destaques", price: "35", priceType: "Fixo", available: true, daily: true, day: "Hoje", limit: 12, extra: "Ovo R$ 3", photos: [] },
  { title: "Corte", group: "Cabelo", price: "45", priceType: "A partir de", minutes: 45, place: "No salão", available: true },
  { title: "Regularização", group: "Engenharia", area: "Ibirá e região", docs: "Planta, medidas e fotos do terreno" },
  { title: "Camiseta", group: "Roupas", price: "35.50", priceType: "Fixo", size: "P, M, G", color: "Preto", available: true }
];
function draft(n, extra) {
  var items = [[], [], [], [], []];
  if (n < 4) { items[n] = [Object.assign({}, ITEM[n])]; }
  var data = { n: n, person: "Ana Exemplo", kind: "Autônomo", store: "Loja Exemplo", bio: "Atendimento local", city: "Ibirá", area: "Centro e região",
    channel: "Telefone", contact: "(17) 99999-1234", weeklyHours: week(), items: items };
  if (n === 0) { data.pickup = true; data.delivery = false; data.address = "Praça Exemplo, 10"; }
  if (n === 4) { data.address = "Praça Exemplo, 10"; data.duty = true; }
  return Object.assign(data, extra || {});
}
function reset() {
  /* Volta o relógio do banco ao real: um caso anterior pode tê-lo fixado, e aí o "sent" gravado com now() ficava depois do "received". */
  run("create or replace function private.agora() returns timestamptz language sql volatile set search_path = '' as $$ select clock_timestamp() $$;");
  run("delete from public.pedidos; delete from private.envios;");
  run("delete from public.perfis_aprovados; delete from private.rascunhos; delete from private.midias_publicas; delete from public.membros; delete from public.lojas;");
  run("insert into public.lojas (slug, nome, ativa, aceita_pedidos, farmacia) values ('cad-a','Provisória',false,true,false),('cad-b','Outra',false,false,false),('cad-f','Farmácia',false,false,true);");
  storeA = run("select id from public.lojas where slug='cad-a';"); storeB = run("select id from public.lojas where slug='cad-b';"); pharmacy = run("select id from public.lojas where slug='cad-f';");
  run("insert into public.membros (loja_id,user_id,papel,confirmado_em) values ('" + storeA + "','" + A + "','proprietario',now()),('" + storeA + "','" + A2 + "','gestor',now())," +
    "('" + storeB + "','" + B + "','proprietario',now()),('" + pharmacy + "','" + B + "','proprietario',now()),('" + storeA + "','" + PENDING + "','gestor',null);");
}
function submit(user, store, data) {
  var saved = cad(user, store, "salvar", data);
  return cad(user, store, "enviar", null, saved.revisao, data.n);
}
function lojaRow(store) { return JSON.parse(run("select to_jsonb(l) from public.lojas l where id='" + store + "';")); }

/* A psql session that stays open, to hold a transaction while another one acts. */
function session(user, anonymous) {
  var proc = child.spawn(path.join(BIN, "psql"), PSQL);
  var out = "", waiting = null, marker = 0;
  proc.stdout.on("data", function (chunk) { out += chunk; if (waiting) { waiting(); } });
  var errors = "";
  proc.stderr.on("data", function (chunk) { errors += chunk; });
  function exec(sql) {
    marker += 1;
    var tag = "--fim-" + marker + "--";
    return new Promise(function (resolve, reject) {
      var timer = setTimeout(function () { reject(new Error("sessão sem resposta: " + sql + " " + errors)); }, 10000);
      waiting = function () {
        var at = out.indexOf(tag);
        if (at < 0) { return; }
        var result = out.slice(0, at).trim();
        out = out.slice(at + tag.length);
        waiting = null; clearTimeout(timer); resolve(result);
      };
      proc.stdin.write(sql + "\n\\echo " + tag + "\n");
    });
  }
  return { exec: exec, begin: function () { return exec((user ? who(user, anonymous) : "") + "begin;"); },
    close: function () { proc.stdin.end(); }, pid: function () { return exec("select pg_backend_pid();"); } };
}
async function waitsForLock(pid) {
  for (var i = 0; i < 200; i += 1) {
    if (run("select count(*) from pg_stat_activity where pid = " + pid + " and wait_event_type = 'Lock';") === "1") { return true; }
    await new Promise(function (resolve) { setTimeout(resolve, 25); });
  }
  return false;
}
/* first acts and keeps the transaction open; second must wait; then first commits. Returns both answers. */
async function race(first, second, whileWaiting) {
  var one = session(first.user, first.anonymous), two = session(second.user, second.anonymous);
  try {
    await one.begin();
    await two.exec(who(second.user, second.anonymous));
    var pid = await two.pid();
    var answerOne = await one.exec(first.sql);
    var pending = two.exec(second.sql);
    var blocked = await waitsForLock(pid);
    if (whileWaiting) { whileWaiting(); }
    await one.exec("commit;");
    var answerTwo = await pending;
    return { blocked: blocked, one: answerOne, two: answerTwo };
  } finally { one.close(); two.close(); }
}
var asOwner = function (call, user) { return { user: user || OWNER_A, sql: "select " + call + ";" }; };
var asClient = function (call) { return { user: CLIENT, anonymous: true, sql: "select " + call + ";" }; };

test.before(function () {
  if (asRoot) { child.execFileSync("chown", ["postgres", dir]); }
  pg([path.join(BIN, "initdb"), "-D", path.join(dir, "data"), "-U", "postgres", "--auth=trust", "-E", "UTF8", "--locale=C.UTF-8"]);
  pg([path.join(BIN, "pg_ctl"), "-D", path.join(dir, "data"), "-l", path.join(dir, "log"), "-o", "-p " + port + " -k " + dir + " -c listen_addresses='' -c track_commit_timestamp=on", "-w", "start"]);
  run(fs.readFileSync(path.join(__dirname, "supabase_local.sql"), "utf8"));
  fs.readdirSync(path.join(ROOT, "migrations")).sort().forEach(function (file) { run(fs.readFileSync(path.join(ROOT, "migrations", file), "utf8")); });
  run("insert into auth.users (id) values ('" + [CLIENT, A, B, A2, PENDING].join("'),('") + "');");
});
test.after(function () {
  try { pg([path.join(BIN, "pg_ctl"), "-D", path.join(dir, "data"), "-m", "immediate", "stop"]); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test.beforeEach(reset);

test("os cinco nichos: salvar, enviar e aprovar; a projeção pública não leva dado privado nem plantão", function () {
  [0, 1, 2, 3].forEach(function (n) {
    var sent = submit(A, storeA, draft(n));
    assert.strictEqual(sent.enviado, true, "nicho " + n);
    approve(storeA, sent.revisao);
    var profile = cad(A, storeA, "ler").aprovado;
    assert.strictEqual(profile.categoria, ["alimentacao", "beleza", "orcamento", "varejo"][n]);
    assert.strictEqual("person" in profile.perfil || "kind" in profile.perfil, false);
  });
  var sent = submit(B, pharmacy, draft(4));
  approve(pharmacy, sent.revisao);
  var profile = cad(B, pharmacy, "ler").aprovado;
  assert.strictEqual(profile.categoria, "farmacia");
  assert.strictEqual("duty" in profile.perfil, false);
  assert.strictEqual(lojaRow(pharmacy).aceita_pedidos, false);
});

test("um nicho principal: combinações inválidas são recusadas sem gravar", function () {
  var two = draft(0); two.items[1] = [ITEM[1]];
  var retailOutsideSalon = draft(0, { retail: true });
  [[two, /MODULO/], [retailOutsideSalon, /PERFIL/], [draft(0, { n: [0, 1] }), /PERFIL/], [draft(0, { n: 5 }), /PERFIL/], [draft(4), /FARMACIA/],
    [draft(0, { segredo: "x" }), /PERFIL/], [draft(0, { pickup: false, delivery: false }), /ENTREGA|PERFIL/],
    [draft(0, { contact: "123" }), /CONTATO/], [draft(0, { store: "<b>x</b>" }), /TEXTO_INVALIDO/],
    [draft(0, { weeklyHours: week({ sun: [["02:00", "04:00"]] }) }), /PERFIL/],
    [draft(3, { items: [[], [], [], [Object.assign({ price: "1" }, ITEM[3], { photos: ["00000000-0000-0000-0000-000000000000"] })], []] }), /MIDIA/]
  ].forEach(function (entry) { refused(function () { cad(A, storeA, "salvar", entry[0]); }, entry[1]); });
  refused(function () { cad(B, pharmacy, "salvar", draft(0)); }, /FARMACIA/);
  assert.strictEqual(run("select count(*) from private.rascunhos;"), "0");
  /* salão que também vende: um nicho, dois módulos */
  var salon = draft(1, { retail: true }); salon.items[3] = [ITEM[3]];
  var sent = submit(A, storeA, salon); approve(storeA, sent.revisao);
  assert.strictEqual(cad(A, storeA, "ler").aprovado.complemento, "produtos");
});

test("horários com dois turnos e virada do sábado chegam à loja só na aprovação, e o banco responde por eles", function () {
  var sent = submit(A, storeA, draft(0));
  assert.deepStrictEqual(lojaRow(storeA).horarios, {});
  approve(storeA, sent.revisao);
  assert.deepStrictEqual(lojaRow(storeA).horarios, week());
  var open = function (iso) {
    run("create or replace function private.agora() returns timestamptz language sql volatile set search_path='' as $f$ select timestamptz '" + iso + "' $f$;");
    return run("select private.loja_aberta(l) from public.lojas l where id='" + storeA + "';") === "t";
  };
  assert.strictEqual(open("2026-12-28 13:00:00-03"), false, "segunda, na pausa");
  assert.strictEqual(open("2026-12-28 17:59:00-03"), true);
  assert.strictEqual(open("2027-01-03 00:01:00-03"), true, "domingo, turno de sábado");
  assert.strictEqual(open("2027-01-03 02:59:00-03"), true);
  assert.strictEqual(open("2027-01-03 03:00:00-03"), false);
  run("create or replace function private.agora() returns timestamptz language sql volatile set search_path = '' as $$ select clock_timestamp() $$;");
});

test("o que já foi aprovado só muda com nova decisão; trocar de nicho não apaga o outro rascunho", function () {
  approve(storeA, submit(A, storeA, draft(0)).revisao);
  var before = cad(A, storeA, "ler").aprovado;
  var sent = submit(A, storeA, draft(1, { store: "Salão Novo" }));
  cad(A, storeA, "salvar", draft(2));
  var read = cad(A, storeA, "ler");
  assert.deepStrictEqual(read.aprovado, before);
  assert.strictEqual(lojaRow(storeA).nome, "Loja Exemplo");
  assert.deepStrictEqual(read.rascunhos.map(function (r) { return r.nicho; }), [1, 2]);
  /* enviar outro nicho tira o anterior da fila: a revisão antiga não aprova */
  var other = read.rascunhos[1];
  cad(A, storeA, "enviar", null, other.revisao, 2);
  refused(function () { approve(storeA, sent.revisao); }, /no rows/i);
  assert.strictEqual(run("select count(*) from private.rascunhos where enviado;"), "1");
});

test("duas lojas e quem não tem vínculo: nada de ler nem gravar a loja dos outros", function () {
  submit(A, storeA, draft(0));
  [[B, storeA], [A, storeB], [PENDING, storeA], [CLIENT, storeA]].forEach(function (pair) {
    refused(function () { cad(pair[0], pair[1], "ler"); }, /insufficient|denied|privilege|42501|ERROR/);
  });
  refused(function () { cad(A, storeA, "ler", null, null, undefined, true); }, /ERROR/);
  assert.strictEqual(cad(B, storeB, "ler").rascunhos.length, 0);
  assert.strictEqual(run(who(B) + "select count(*) from public.lojas;"), "2", "vê só as próprias lojas inativas");
  assert.strictEqual(run("set role anon; select count(*) from public.lojas where slug like 'cad-%';"), "0");
  assert.throws(function () { run(who(A) + "select * from private.rascunhos;"); });
  assert.throws(function () { run(who(A) + "select private.aprovar_perfil('" + storeA + "', gen_random_uuid());"); });
  assert.throws(function () { run(who(A) + "update public.membros set confirmado_em = now();"); });
  assert.throws(function () { run("set role anon; select " + call(storeA, "ler") + ";"); });
});

test("rascunho não aparece ao público; perfil aprovado aparece só com a loja ativada", function () {
  approve(storeA, submit(A, storeA, draft(0)).revisao);
  assert.strictEqual(run("set role anon; select count(*) from public.perfis_aprovados;"), "0");
  run("update public.lojas set ativa = true where id = '" + storeA + "';");
  assert.strictEqual(run("set role anon; select nome from public.perfis_aprovados;"), "Loja Exemplo");
});

test("revisão velha não grava por cima da mais nova", function () {
  var first = cad(A, storeA, "salvar", draft(0));
  cad(A2, storeA, "salvar", draft(0, { store: "Segunda" }), first.revisao);
  refused(function () { cad(A, storeA, "salvar", draft(0), first.revisao); }, /REVISAO_DESATUALIZADA/);
  refused(function () { cad(A, storeA, "enviar", null, first.revisao, 0); }, /REVISAO_DESATUALIZADA/);
  refused(function () { cad(A, storeA, "salvar", draft(0)); }, /REVISAO_DESATUALIZADA/);
  assert.strictEqual(cad(A, storeA, "ler").rascunhos[0].dados.store, "Segunda");
});

test("revogar corta o acesso e invalida o envio, mesmo que o vínculo seja reconfirmado depois", function () {
  var sent = submit(A2, storeA, draft(0));
  run("update public.membros set revogado_em = now() where user_id = '" + A2 + "';");
  refused(function () { cad(A2, storeA, "ler"); }, /ERROR/);
  refused(function () { approve(storeA, sent.revisao); }, /ERROR/);
  run("update public.membros set revogado_em = null, confirmado_em = now() where user_id = '" + A2 + "';");
  refused(function () { approve(storeA, sent.revisao); }, /ERROR/);
  assert.strictEqual(run("select count(*) from public.perfis_aprovados;"), "0");
  var again = cad(A2, storeA, "salvar", draft(0), sent.revisao);
  approve(storeA, cad(A2, storeA, "enviar", null, again.revisao, 0).revisao);
});

test("recusar devolve para edição e preserva o perfil anterior", function () {
  approve(storeA, submit(A, storeA, draft(0)).revisao);
  var sent = submit(A, storeA, draft(0, { store: "Outro Nome" }));
  run("select private.recusar_perfil('" + storeA + "', '" + sent.revisao + "');");
  var read = cad(A, storeA, "ler");
  assert.strictEqual(read.rascunhos[0].enviado, false);
  assert.strictEqual(read.aprovado.nome, "Loja Exemplo");
  refused(function () { approve(storeA, sent.revisao); }, /ERROR/);
});

test("travas: revogação e gravação esperam uma pela outra, nas duas ordens, e aprovação não trava com edição", async function () {
  var revoke = "update public.membros set revogado_em = now() where user_id = '" + A + "';";
  var one = session(A), two = session(null);
  try {
    await one.begin();
    await one.exec("select " + call(storeA, "salvar", draft(0)) + ";");
    var pid = await two.pid();
    var pending = two.exec(revoke + " select 'revogado';");
    assert.strictEqual(await waitsForLock(pid), true);
    await one.exec("commit;");
    assert.strictEqual(await pending, "revogado");
  } finally { one.close(); two.close(); }
  refused(function () { cad(A, storeA, "ler"); }, /ERROR/);
  run("update public.membros set revogado_em = null, confirmado_em = now() where user_id = '" + A + "';");
  var operator = session(null), editor = session(A);
  try {
    await operator.begin();
    await editor.exec("\\set ON_ERROR_STOP 0\n" + who(A));
    var editorPid = await editor.pid();
    await operator.exec(revoke);
    var blocked = editor.exec("select " + call(storeA, "ler") + ";");
    assert.strictEqual(await waitsForLock(editorPid), true);
    await operator.exec("commit;");
    assert.strictEqual(await blocked, "", "depois da revogação a chamada é negada");
  } finally { operator.close(); editor.close(); }
  run("update public.membros set revogado_em = null, confirmado_em = now() where user_id = '" + A + "';");
  var sent = submit(A, storeA, draft(1));
  var approver = session(null), writer = session(A2);
  try {
    await approver.begin();
    await writer.exec(who(A2));
    var writerPid = await writer.pid();
    await approver.exec("select private.aprovar_perfil('" + storeA + "', '" + sent.revisao + "');");
    var writing = writer.exec("select " + call(storeA, "salvar", draft(2, { store: "Depois" })) + ";");
    assert.strictEqual(await waitsForLock(writerPid), true);
    await approver.exec("commit;");
    assert.match(await writing, /Depois/);
  } finally { approver.close(); writer.close(); }
});

test("regressão: revogar (sem apagar a linha) no meio de um Acabou ou de um Fechado hoje nega a gravação que esperava", async function () {
  run("insert into public.itens (loja_id, slug, nome, preco_centavos) values ('" + storeA + "', 'x', 'Item', 1000);");
  run("update public.lojas set ativa = true where id = '" + storeA + "';");
  var item = run("select id from public.itens where loja_id = '" + storeA + "';");
  var day = run("select (private.agora() at time zone 'America/Sao_Paulo')::date;");
  var calls = ["public.marcar_acabou('" + item + "', true, 0)", "public.definir_excecao_hoje('" + storeA + "', '" + day + "', 'fechado', null, 0)"];
  for (var i = 0; i < calls.length; i += 1) {
    run("update public.membros set revogado_em = null, confirmado_em = now() where user_id = '" + A + "';");
    var operator = session(null), writer = session(A);
    try {
      await operator.begin();
      await writer.exec(who(A));
      var pid = await writer.pid();
      await operator.exec("update public.membros set revogado_em = now() where user_id = '" + A + "';");
      var pending = writer.exec("select " + calls[i] + ";");
      assert.strictEqual(await waitsForLock(pid), true);
      await operator.exec("commit;");
      assert.match(await pending, /NAO_ENCONTRAD/, calls[i]);
    } finally { operator.close(); writer.close(); }
  }
  assert.strictEqual(run("select count(*) from public.excecoes_do_dia;"), "0");
  assert.strictEqual(run("select acabou from public.itens where id = '" + item + "';"), "f");
});

/* Loja de comida já vendendo: ativa, com pedidos ligados, item e um pedido feito. */
function sellingStore() {
  run("update public.lojas set ativa = true, aceita_pedidos = true, faz_retirada = true, meios_pagamento = array['Pix'], horarios = '" + JSON.stringify(week()) + "' where id = '" + storeA + "';");
  run("insert into public.itens (loja_id, slug, nome, preco_centavos, adicionais) values ('" + storeA + "', 'x', 'Lanche', 1000, '[]');");
  run("create or replace function private.agora() returns timestamptz language sql volatile set search_path='' as $f$ select timestamptz '2026-12-28 09:00:00-03' $f$;");
}
var orderSeq = 0;
function orderCall() {
  orderSeq += 1;
  return "public.enviar_pedido(" + lit({ chave: "cadastro-pedido-" + String(orderSeq).padStart(6, "0"), loja: "cad-a", modo: "pickup", nome: "Cliente Teste", endereco: "",
    meio: "Pix", troco_para_centavos: null, total_centavos: 1000, itens: [{ item: "x", quantidade: 1, preco_centavos: 1000, adicionais: [] }] }) + ")";
}
function order() { return JSON.parse(run(who(CLIENT, true) + "select " + orderCall() + ";")); }
function ordersSaved() { return run("select count(*) from public.pedidos where loja_id = '" + storeA + "';"); }

test("regressão: aprovar outro nicho não deixa o cardápio antigo vender; o histórico fica e só o operador religa", function () {
  sellingStore();
  assert.ok(order().pedido);
  approve(storeA, submit(A, storeA, draft(3)).revisao);
  var refusedOrder = order();
  assert.ok(refusedOrder.erro || !refusedOrder.pedido, JSON.stringify(refusedOrder));
  assert.strictEqual(ordersSaved(), "1");
  assert.strictEqual(run("select ativo from public.itens where loja_id = '" + storeA + "';"), "f");
  assert.strictEqual(run("select count(*) from public.pedido_itens;"), "1");
  /* voltar para comida também é troca: nada religa sozinho */
  approve(storeA, submit(A, storeA, draft(0)).revisao);
  assert.strictEqual(lojaRow(storeA).aceita_pedidos, false);
  assert.strictEqual(run("select ativo from public.itens where loja_id = '" + storeA + "';"), "f");
  run("update public.lojas set aceita_pedidos = true where id = '" + storeA + "'; update public.itens set ativo = true where loja_id = '" + storeA + "';");
  /* mesma atividade, só mudando o nome: o que o operador ligou continua ligado */
  approve(storeA, submit(A, storeA, draft(0, { store: "Novo Nome" })).revisao);
  assert.strictEqual(lojaRow(storeA).aceita_pedidos, true);
  assert.ok(order().pedido);
});

test("aprovação e pedido ao mesmo tempo, nas duas ordens", async function () {
  for (var first of ["approval", "order"]) {
    reset(); run("delete from public.tentativas;"); sellingStore();
    var sent = submit(A, storeA, draft(2));
    var one = session(null), two = session(first === "approval" ? CLIENT : null, first === "approval");
    var approval = "select private.aprovar_perfil('" + storeA + "', '" + sent.revisao + "');";
    try {
      if (first === "approval") {
        await one.begin();
        await two.exec(who(CLIENT, true));
        var pid = await two.pid();
        await one.exec(approval);
        var pending = two.exec("select " + orderCall() + ";");
        assert.strictEqual(await waitsForLock(pid), true);
        await one.exec("commit;");
        assert.strictEqual(JSON.parse(await pending).pedido, undefined);
        assert.strictEqual(ordersSaved(), "0");
      } else {
        await one.exec(who(CLIENT, true) + "begin;");
        var operatorPid = await two.pid();
        assert.ok(JSON.parse(await one.exec("select " + orderCall() + ";")).pedido);
        var waiting = two.exec(approval);
        assert.strictEqual(await waitsForLock(operatorPid), true);
        await one.exec("commit;");
        await waiting;
        assert.strictEqual(ordersSaved(), "1");
        assert.strictEqual(lojaRow(storeA).aceita_pedidos, false);
      }
    } finally { one.close(); two.close(); }
  }
});

test("o registro do envio diz o que houve: aprovado, devolvido ou substituído, sem autor nem conteúdo", function () {
  var states = function () { return JSON.parse(run("select coalesce(jsonb_agg(estado order by ordem),'[]') from private.envios where loja_id = '" + storeA + "';")); };
  var first = submit(A, storeA, draft(0));
  assert.deepStrictEqual(states(), ["pendente"]);
  submit(A2, storeA, draft(2));
  assert.deepStrictEqual(states(), ["substituido", "pendente"]);
  var again = function (data) {
    var row = cad(A, storeA, "ler").rascunhos.filter(function (r) { return r.nicho === 0; })[0];
    var saved = cad(A, storeA, "salvar", data, row && row.revisao);
    return cad(A, storeA, "enviar", null, saved.revisao, 0);
  };
  var third = again(draft(0, { store: "Outra versão" }));
  run("select private.recusar_perfil('" + storeA + "', '" + third.revisao + "');");
  var fourth = again(draft(0, { store: "Mais uma" }));
  approve(storeA, fourth.revisao);
  assert.deepStrictEqual(states(), ["substituido", "substituido", "devolvido", "aprovado"]);
  assert.strictEqual(run("select count(*) from information_schema.columns where table_schema='private' and table_name='envios' and column_name in ('autor','dados');"), "0");
  assert.ok(first.revisao);
});

test("a referência exata vem mesmo fora dos 50 recentes, só para a própria loja; ausente não vem", function () {
  var first = submit(A, storeA, draft(0));
  var reference = run("select origem from private.envios where loja_id = '" + storeA + "';");
  run("insert into private.envios (loja_id, nicho, origem, estado) select '" + storeA + "', 0, gen_random_uuid(), 'substituido' from generate_series(1, 60);");
  var origins = function (answer) { return answer.envios.map(function (row) { return row.origem; }); };
  assert.strictEqual(cad(A, storeA, "ler").envios.length, 50);
  assert.strictEqual(origins(cad(A, storeA, "ler")).indexOf(reference), -1);
  var exact = cad(A, storeA, "ler", null, reference);
  assert.strictEqual(exact.envios.length, 51);
  assert.deepStrictEqual(Object.keys(exact.envios.filter(function (row) { return row.origem === reference; })[0]).sort(), ["estado", "nicho", "origem"]);
  assert.strictEqual(cad(A, storeA, "ler", null, "00000000-0000-0000-0000-00000000dead").envios.length, 50);
  assert.strictEqual(origins(cad(B, storeB, "ler", null, reference)).length, 0);
  refused(function () { cad(B, storeA, "ler", null, reference); }, /permission|privilege/i);
  assert.ok(first.revisao);
});

/* Mudança de estado do pedido x revogação. Sem pausa fixa: cada passo espera um estado que o próprio Postgres
   informa (quem bloqueia quem, ou a chamada terminou) e a ordem final é a dos horários de confirmação. */
var ORDER = "00000000-0000-0000-0000-0000000000d1";
var REVOKE = "update public.membros set revogado_em = now() where user_id = '" + A + "'";
var CHANGE = "select public.mudar_estado_pedido('" + ORDER + "', 'receive');";
function seedOrder() {
  run("update public.lojas set ativa = true where id = '" + storeA + "';" +
    "insert into public.pedidos (id, codigo, loja_id, cliente_nome, modo, meio_pagamento, total_itens_centavos, total_centavos, criado_em, atualizado_em) values ('" + ORDER + "', 'AAAA', '" + storeA + "', 'Cliente Teste', 'pickup', 'Pix', 1000, 1000, now(), now());" +
    "insert into public.pedido_historico values ('" + ORDER + "', 'sent', now());");
}
function orderState() {
  return run("select estado || ':' || (select string_agg(estado, ',' order by em) from public.pedido_historico h where h.pedido_id = p.id) from public.pedidos p where id = '" + ORDER + "';");
}
var committed = function (from) { return "(select pg_xact_commit_timestamp(xmin) from " + from + ")"; };
var revokedAt = function () { return committed("public.membros where user_id = '" + A + "' and loja_id = '" + storeA + "'"); };
function track(promise) { var t = { done: false }; t.value = promise.then(function (r) { t.done = true; return r; }); return t; }
/* "bloqueada" quando blocker aparece em pg_blocking_pids(pid); "terminou" quando a chamada volta. */
async function blockedOrDone(pid, blocker, call) {
  for (var i = 0; i < 400; i += 1) {
    if (call.done) { return "terminou"; }
    if (run("select " + blocker + " = any(pg_blocking_pids(" + pid + "));") === "t") { return "bloqueada"; }
    await new Promise(function (resolve) { setTimeout(resolve, 10); });
  }
  throw new Error("nem bloqueada nem terminada");
}
/* Solta as travas antes de fechar: run() é síncrono, e uma transação esquecida por um teste que falhou travaria a limpeza. */
function hangUp(sessions) {
  run("select pg_terminate_backend(pid) from pg_stat_activity where pid <> pg_backend_pid() and backend_type = 'client backend';");
  sessions.forEach(function (s) { s.close(); });
}
function assertDeniedAfter(state) {
  assert.strictEqual(JSON.parse(run(who(A) + "select public.mudar_estado_pedido('" + ORDER + "', 'prepare');")).erro, "PEDIDO_NAO_ENCONTRADO");
  assert.strictEqual(orderState(), state);
  assert.strictEqual(run("select deadlocks from pg_stat_database where datname = current_database();"), "0");
}

test("regressão: revogar com a mudança de estado na fila do pedido não deixa gravar depois", async function () {
  seedOrder();
  var holder = session(), owner = session(A), operator = session();
  try {
    await holder.begin();
    await holder.exec("select 1 from public.pedidos where id = '" + ORDER + "' for update;");
    await owner.exec(who(A));
    var holderPid = await holder.pid(), ownerPid = await owner.pid(), operatorPid = await operator.pid();
    var change = track(owner.exec(CHANGE));
    assert.strictEqual(await blockedOrDone(ownerPid, holderPid, change), "bloqueada");
    var revoke = track(operator.exec(REVOKE + "; select 'revogado';"));
    var seen = await blockedOrDone(operatorPid, ownerPid, revoke);
    await holder.exec("commit;");
    var answer = JSON.parse(await change.value);
    assert.strictEqual(await revoke.value, "revogado");
    if (seen === "terminou") {
      assert.strictEqual(answer.erro, "PEDIDO_NAO_ENCONTRADO", "gravou depois de a revogação já estar confirmada: " + orderState());
    } else {
      assert.strictEqual(answer.pedido.estado, "received");
      assert.strictEqual(run("select " + committed("public.pedidos where id = '" + ORDER + "'") + " < " + revokedAt() + ";"), "t");
    }
    assert.strictEqual(seen, "bloqueada", "a revogação deveria esperar a mudança que já tinha o vínculo");
    assertDeniedAfter("received:sent,received");
  } finally { hangUp([holder, owner, operator]); }
});

test("regressão: mudança primeiro, a revogação fica bloqueada até ela confirmar", async function () {
  seedOrder();
  var owner = session(A), operator = session();
  try {
    await owner.begin();
    var ownerPid = await owner.pid(), operatorPid = await operator.pid();
    assert.strictEqual(JSON.parse(await owner.exec(CHANGE)).pedido.estado, "received");
    var revoke = track(operator.exec(REVOKE + "; select 'revogado';"));
    assert.strictEqual(await blockedOrDone(operatorPid, ownerPid, revoke), "bloqueada", "a revogação foi confirmada com a mudança ainda aberta");
    assert.strictEqual(orderState(), "sent:sent", "nada visível antes da confirmação");
    await owner.exec("commit;");
    assert.strictEqual(await revoke.value, "revogado");
    assert.strictEqual(run("select " + committed("public.pedidos where id = '" + ORDER + "'") + " < " + revokedAt() + ";"), "t");
    assertDeniedAfter("received:sent,received");
  } finally { hangUp([owner, operator]); }
});

test("regressão: revogação primeiro, a mudança espera e é negada sem tocar no pedido", async function () {
  seedOrder();
  var owner = session(A), operator = session();
  try {
    await operator.begin();
    await operator.exec(REVOKE + ";");
    await owner.exec(who(A));
    var ownerPid = await owner.pid(), operatorPid = await operator.pid();
    var change = track(owner.exec(CHANGE));
    assert.strictEqual(await blockedOrDone(ownerPid, operatorPid, change), "bloqueada", "a mudança não esperou a revogação em curso: " + orderState());
    await operator.exec("commit;");
    assert.strictEqual(JSON.parse(await change.value).erro, "PEDIDO_NAO_ENCONTRADO");
    assert.strictEqual(run("select " + committed("public.pedidos where id = '" + ORDER + "'") + " < " + revokedAt() + ";"), "t", "o pedido não foi regravado");
    assertDeniedAfter("sent:sent");
  } finally { hangUp([owner, operator]); }
});
