"use strict";
/* Operação do dia num Postgres descartável, com duas sessões reais. Uso: node --test supabase/tests/operacao.test.js */
var test = require("node:test");
var assert = require("node:assert");
var fs = require("fs");
var os = require("os");
var path = require("path");
var child = require("child_process");

var BIN = process.env.PG_BIN || "/usr/lib/postgresql/16/bin";
var ROOT = path.join(__dirname, "..");
var APP = path.join(ROOT, "..", "prototype", "src");
globalThis.parseClockTimeToMinutes = require(path.join(APP, "business_hours_logic.js")).parseClockTimeToMinutes;
var operating = require(path.join(APP, "operating_status_logic.js"));
var operation = require(path.join(APP, "store_operation_logic.js"));

var dir = fs.mkdtempSync(path.join(os.tmpdir(), "vitrine-op-"));
var port = String(57000 + (process.pid % 1000));
var asRoot = process.getuid && process.getuid() === 0;
var PSQL = ["-h", dir, "-p", port, "-U", "postgres", "-d", "postgres", "-X", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1"];
function run(sql) { return child.execFileSync(path.join(BIN, "psql"), PSQL, { input: sql, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim(); }
function pg(command) { if (asRoot) { child.execFileSync("su", ["postgres", "-c", command.map(function (a) { return "'" + a + "'"; }).join(" ")], { stdio: "ignore" }); } else { child.execFileSync(command[0], command.slice(1), { stdio: "ignore" }); } }

var CLIENT = "00000000-0000-0000-0000-00000000000a";
var OWNER_A = "00000000-0000-0000-0000-0000000000c1", OWNER_B = "00000000-0000-0000-0000-0000000000c2", OWNER_A2 = "00000000-0000-0000-0000-0000000000c3";
/* Lojas só deste teste. 26/12/2026 é sábado. */
var WEEK = { sat: [["18:00", "02:00"]], sun: [["18:00", "23:30"]], mon: [["18:00", "23:00"]] };
var storeA, storeB, itemX, itemY;

function lit(value) { return value === null ? "null" : "'" + JSON.stringify(value).replace(/'/g, "''") + "'::jsonb"; }
function who(user, anonymous) { return "set role authenticated; set request.jwt.claims = '" + JSON.stringify({ sub: user, is_anonymous: Boolean(anonymous) }) + "';\n"; }
function json(user, call, anonymous) { return JSON.parse(run(who(user, anonymous) + "select " + call + ";")); }
function markCall(item, value, version) { return "public.marcar_acabou('" + item + "', " + value + ", " + version + ")"; }
function exceptionCall(store, day, kind, turns, version) { return "public.definir_excecao_hoje('" + store + "', '" + day + "', '" + kind + "', " + lit(turns || null) + ", " + version + ")"; }
var seq = 0;
function orderBody(slug) {
  seq += 1;
  return { chave: "operacao-teste-" + String(seq).padStart(6, "0"), loja: slug || "op-a", modo: "pickup", nome: "Cliente Teste", endereco: "", meio: "Pix",
    troco_para_centavos: null, total_centavos: 1000, itens: [{ item: "x", quantidade: 1, preco_centavos: 1000, adicionais: [] }] };
}
function orderCall(body) { return "public.enviar_pedido(" + lit(body) + ")"; }
function send(slug) { return json(CLIENT, orderCall(orderBody(slug)), true); }
function codes(result) { return (result.problemas || []).map(function (p) { return p.codigo; }); }
function count() { return Number(run("select count(*) from public.pedidos;")); }
function clock(iso) { run("update public.relogio set agora = timestamptz '" + iso + "';"); }
function state(slug) { return JSON.parse(run("set role anon; select public.estado_da_loja('" + (slug || "op-a") + "');")); }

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
  pg([path.join(BIN, "pg_ctl"), "-D", path.join(dir, "data"), "-l", path.join(dir, "log"), "-o", "-p " + port + " -k " + dir + " -c listen_addresses=''", "-w", "start"]);
  run(fs.readFileSync(path.join(__dirname, "supabase_local.sql"), "utf8"));
  fs.readdirSync(path.join(ROOT, "migrations")).sort().forEach(function (file) { run(fs.readFileSync(path.join(ROOT, "migrations", file), "utf8")); });
  run("create table public.relogio (agora timestamptz not null); revoke all on public.relogio from public, anon, authenticated;" +
    "insert into public.relogio values ('2026-12-26 19:00:00-03');" +
    "create or replace function private.agora() returns timestamptz language sql volatile security definer set search_path = '' as $f$ select agora from public.relogio $f$;");
  run("insert into auth.users values ('" + [CLIENT, OWNER_A, OWNER_B, OWNER_A2].join("'),('") + "');");
});
/* Each test starts from two clean stores. */
test.beforeEach(function () {
  run("delete from public.pedidos; delete from public.tentativas; delete from public.lojas;");
  ["op-a", "op-b"].forEach(function (slug) {
    run("insert into public.lojas (slug, nome, faz_entrega, faz_retirada, taxa_entrega_centavos, meios_pagamento, horarios) values ('" + slug + "', 'Loja Teste', true, true, 0, array['Pix'], " + lit(WEEK) + ");");
    run("insert into public.itens (loja_id, slug, nome, preco_centavos, adicionais) select id, i, 'Item Teste', 1000, '[]' from public.lojas, unnest(array['x','y']) i where slug = '" + slug + "';");
  });
  storeA = run("select id from public.lojas where slug = 'op-a';"); storeB = run("select id from public.lojas where slug = 'op-b';");
  itemX = run("select id from public.itens where loja_id = '" + storeA + "' and slug = 'x';");
  itemY = run("select id from public.itens where loja_id = '" + storeA + "' and slug = 'y';");
  run("insert into public.membros (loja_id, user_id, confirmado_em) select v.l::uuid, v.u::uuid, now() from (values ('" + storeA + "', '" + OWNER_A + "'), ('" + storeA + "', '" + OWNER_A2 + "'), ('" + storeB + "', '" + OWNER_B + "')) v(l, u);");
  clock("2026-12-26 19:00:00-03");
});
test.after(function () {
  try { pg([path.join(BIN, "pg_ctl"), "-D", path.join(dir, "data"), "-m", "immediate", "stop"]); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test("Acabou atravessa a meia-noite e os dias; só a loja desfaz", function () {
  assert.deepStrictEqual(json(OWNER_A, markCall(itemX, true, 0)), { ok: true, mudou: true, acabou: true, versao: 1 });
  clock("2026-12-27 19:00:00-03");
  assert.deepStrictEqual(codes(send()), ["ACABOU"]);
  clock("2027-03-01 19:00:00-03");
  assert.strictEqual(state().itens[0].acabou, true);
  assert.strictEqual(json(OWNER_A, markCall(itemX, false, 1)).versao, 2);
});

test("marca, volta, marca: reenvio antigo nunca muda nada, mesmo com o estado final igual", function () {
  json(OWNER_A, markCall(itemX, true, 0));
  json(OWNER_A, markCall(itemX, false, 1));
  json(OWNER_A2, markCall(itemX, true, 2));
  [[false, 1], [true, 0]].forEach(function (old) {
    assert.deepStrictEqual(json(OWNER_A, markCall(itemX, old[0], old[1])), { erro: "CONFLITO", acabou: true, versao: 3 });
  });
  assert.deepStrictEqual(json(OWNER_A, markCall(itemX, true, 3)), { ok: true, mudou: false, acabou: true, versao: 3 });
  run("update public.itens set acabou = false where id = '" + itemX + "';"); /* mudança à mão também conta */
  assert.strictEqual(json(OWNER_A, markCall(itemX, false, 3)).erro, "CONFLITO");
});

test("fechar, voltar ao normal e reenvio antigo: a lápide guarda a versão", function () {
  var day = "2026-12-26";
  assert.strictEqual(json(OWNER_A, exceptionCall(storeA, day, "fechado", null, 0)).versao, 1);
  assert.strictEqual(json(OWNER_A, exceptionCall(storeA, day, "normal", null, 1)).versao, 2);
  var replay = json(OWNER_A, exceptionCall(storeA, day, "fechado", null, 0));
  assert.strictEqual(replay.erro, "CONFLITO");
  assert.strictEqual(replay.tipo, "normal");
  var sameState = json(OWNER_A, exceptionCall(storeA, day, "normal", null, 0));
  assert.strictEqual(sameState.erro, "CONFLITO", "estado igual com versão vencida não finge que executou");
  assert.strictEqual(state().aberta, true);
  assert.strictEqual(run("select count(*) from public.excecoes_do_dia;"), "1");
});

test("dia enviado, horário inválido e item ou loja alheios", function () {
  assert.deepStrictEqual(json(OWNER_A, exceptionCall(storeA, "2026-12-25", "fechado", null, 0)), { erro: "DIA_MUDOU", hoje: "2026-12-26" });
  [[], [["18:00", "18:00"]], [["25:00", "26:00"]], [["18:00"]], [[18, 23]], "x"].forEach(function (turns) {
    assert.strictEqual(json(OWNER_A, exceptionCall(storeA, "2026-12-26", "horario", turns, 0)).erro, "HORARIO_INVALIDO", JSON.stringify(turns));
  });
  assert.strictEqual(json(OWNER_B, markCall(itemX, true, 0)).erro, "ITEM_NAO_ENCONTRADO");
  assert.strictEqual(json(OWNER_B, exceptionCall(storeA, "2026-12-26", "fechado", null, 0)).erro, "LOJA_NAO_ENCONTRADA");
  assert.strictEqual(json(OWNER_A, markCall(itemX, true, 0), true).erro, "ITEM_NAO_ENCONTRADO");
  assert.throws(function () { run("set role anon; select " + markCall(itemX, true, 0) + ";"); }, /permission denied/);
  assert.throws(function () { run("set role anon; select " + exceptionCall(storeA, "2026-12-26", "fechado", null, 0) + ";"); }, /permission denied/);
  assert.strictEqual(state().itens[0].acabou, false);
  assert.strictEqual(state().excecoes.length, 0);
});

test("leitura pública: sem quem marcou, sem acesso direto à tabela, só loja ativa e sem farmácia", function () {
  json(OWNER_A, exceptionCall(storeA, "2026-12-26", "fechado", null, 0));
  var read = state();
  assert.deepStrictEqual(Object.keys(read.excecoes[0]).sort(), ["dia", "tipo", "turnos", "versao"]);
  assert.ok(!JSON.stringify(read).includes(OWNER_A));
  assert.strictEqual(read.segundos_ate_virar, 5 * 3600, "19h00 no servidor: cinco horas até o dia virar");
  ["set role anon;", who(OWNER_A)].forEach(function (role) {
    assert.throws(function () { run(role + "select * from public.excecoes_do_dia;"); }, /permission denied/);
  });
  run("update public.lojas set farmacia = true, aceita_pedidos = false where id = '" + storeA + "';");
  assert.strictEqual(state().erro, "LOJA_NAO_ENCONTRADA");
  run("update public.lojas set farmacia = false, ativa = false where id = '" + storeA + "';");
  assert.strictEqual(state().erro, "LOJA_NAO_ENCONTRADA");
  assert.strictEqual(json(OWNER_A, markCall(itemX, true, 0)).erro, "ITEM_NAO_ENCONTRADO");
});

test("regra do #75 e paridade: o banco e as funções do app respondem igual em todos os cenários e horas", function () {
  var H = [["20:00", "03:00"]], DAY = [["10:00", "14:00"]];
  var kinds = { nada: null, normal: { tipo: "normal" }, fechado: { tipo: "fechado" }, noite: { tipo: "horario", turnos: H }, dia: { tipo: "horario", turnos: DAY } };
  var instants = ["00:00", "00:30", "01:59", "02:00", "02:30", "02:59", "03:00", "09:59", "10:00", "13:59", "14:00", "18:00", "19:00", "20:00", "23:29", "23:30"];
  var checked = 0, differences = [];
  Object.keys(kinds).forEach(function (yesterdayName) {
    Object.keys(kinds).forEach(function (todayName) {
      run("delete from public.excecoes_do_dia;");
      [["2026-12-26", kinds[yesterdayName]], ["2026-12-27", kinds[todayName]]].forEach(function (pair) {
        if (pair[1]) { run("insert into public.excecoes_do_dia values ('" + storeA + "', '" + pair[0] + "', '" + pair[1].tipo + "', " + lit(pair[1].turnos || null) + ", 1, null, now());"); }
      });
      instants.forEach(function (time) {
        clock("2026-12-27 " + time + ":00-03");
        var read = state();
        var business = operation.applyServerStateToBusiness({ weeklyHours: WEEK, closedTodayOn: "2026-12-27", vacationUntil: "2027-01-10" }, read);
        var app = operating.checkBusinessAcceptsOrderToday(business, new Date("2026-12-27T" + time + ":00-03:00")).code === "SUCCESS_BUSINESS_ACCEPTS_ORDER";
        checked += 1;
        if (app !== read.aberta) { differences.push([yesterdayName, todayName, time, "banco " + read.aberta, "app " + app].join(" ")); }
      });
    });
  });
  assert.strictEqual(checked, 400);
  assert.deepStrictEqual(differences, []);
});

test("caso do reteste: exceção de hoje corta a sobra especial de ontem", function () {
  json(OWNER_A, exceptionCall(storeA, "2026-12-26", "horario", [["20:00", "03:00"]], 0));
  clock("2026-12-27 02:30:00-03");
  assert.ok(send().pedido, "só com a exceção de ontem, o turno dela vale");
  json(OWNER_A, exceptionCall(storeA, "2026-12-27", "horario", [["10:00", "14:00"]], 0));
  assert.deepStrictEqual(codes(send()), ["LOJA_FECHADA"]);
});

test("corrida: pedido primeiro, a marca espera e o pedido fica", async function () {
  var result = await race(asClient(orderCall(orderBody())), asOwner(markCall(itemX, true, 0)));
  assert.strictEqual(result.blocked, true);
  assert.ok(JSON.parse(result.one).pedido);
  assert.strictEqual(JSON.parse(result.two).ok, true);
  assert.deepStrictEqual(codes(send()), ["ACABOU"]);
});

test("corrida: marca primeiro, o pedido espera e é recusado", async function () {
  var result = await race(asOwner(markCall(itemX, true, 0)), asClient(orderCall(orderBody())));
  assert.strictEqual(result.blocked, true);
  assert.deepStrictEqual(codes(JSON.parse(result.two)), ["ACABOU"]);
  assert.strictEqual(count(), 0);
});

test("corrida: fechar e pedir, nas duas ordens", async function () {
  var closed = await race(asOwner(exceptionCall(storeA, "2026-12-26", "fechado", null, 0)), asClient(orderCall(orderBody())));
  assert.strictEqual(closed.blocked, true);
  assert.deepStrictEqual(codes(JSON.parse(closed.two)), ["LOJA_FECHADA"]);
  json(OWNER_A, exceptionCall(storeA, "2026-12-26", "normal", null, 1));
  var ordered = await race(asClient(orderCall(orderBody())), asOwner(exceptionCall(storeA, "2026-12-26", "fechado", null, 2)));
  assert.strictEqual(ordered.blocked, true);
  assert.ok(JSON.parse(ordered.one).pedido);
  assert.strictEqual(JSON.parse(ordered.two).ok, true);
  assert.strictEqual(count(), 1);
});

test("hora e dia são lidos depois da espera", async function () {
  clock("2026-12-26 23:59:00-03");
  var midnight = await race(asClient(orderCall(orderBody())), asOwner(exceptionCall(storeA, "2026-12-26", "fechado", null, 0)),
    function () { clock("2026-12-27 00:01:00-03"); });
  assert.strictEqual(midnight.blocked, true);
  assert.strictEqual(JSON.parse(midnight.two).erro, "DIA_MUDOU");
  clock("2026-12-27 01:59:00-03");
  var late = await race(asOwner(markCall(itemY, true, 0)), asClient(orderCall({ chave: "operacao-teste-duplo", loja: "op-a", modo: "pickup", nome: "Cliente Teste", endereco: "", meio: "Pix",
    troco_para_centavos: null, total_centavos: 1000, itens: [{ item: "y", quantidade: 1, preco_centavos: 1000, adicionais: [] }] })), function () { clock("2026-12-27 02:00:00-03"); });
  assert.deepStrictEqual(codes(JSON.parse(late.two)).sort(), ["ACABOU", "LOJA_FECHADA"]);
});

test("dois painéis partindo da mesma versão: o segundo vê o conflito", async function () {
  var items = await race(asOwner(markCall(itemX, true, 0)), asOwner(markCall(itemX, false, 0), OWNER_A2));
  assert.strictEqual(items.blocked, true);
  assert.deepStrictEqual(JSON.parse(items.two), { erro: "CONFLITO", acabou: true, versao: 1 });
  var days = await race(asOwner(exceptionCall(storeA, "2026-12-26", "fechado", null, 0)),
    asOwner(exceptionCall(storeA, "2026-12-26", "horario", [["10:00", "12:00"]], 0), OWNER_A2));
  assert.strictEqual(days.blocked, true);
  assert.strictEqual(JSON.parse(days.two).erro, "CONFLITO");
});

test("revogação: espera a gravação em curso e vale na chamada seguinte, nas duas ordens", async function () {
  var revoke = { user: null, sql: "delete from public.membros where user_id = '" + OWNER_A + "';" };
  var writing = await race(asOwner(markCall(itemX, true, 0)), { user: OWNER_A2, sql: "reset role; " + revoke.sql + " select 'revogado';" });
  assert.strictEqual(writing.blocked, true);
  assert.strictEqual(json(OWNER_A, markCall(itemX, false, 1)).erro, "ITEM_NAO_ENCONTRADO");
  run("insert into public.membros (loja_id, user_id, confirmado_em) select v.l::uuid, v.u::uuid, now() from (values ('" + storeA + "', '" + OWNER_A + "')) v(l, u);");
  var one = session(null), two = session(OWNER_A);
  try {
    await one.begin();
    await two.exec(who(OWNER_A));
    var pid = await two.pid();
    await one.exec(revoke.sql);
    var pending = two.exec("select " + markCall(itemX, false, 1) + ";");
    assert.strictEqual(await waitsForLock(pid), true);
    await one.exec("commit;");
    assert.strictEqual(JSON.parse(await pending).erro, "ITEM_NAO_ENCONTRADO");
  } finally { one.close(); two.close(); }
  assert.strictEqual(state().itens[0].acabou, true);
});

test("fila: um pedido novo não passa na frente do lojista que está esperando", async function () {
  var first = session(CLIENT, true), owner = session(OWNER_A), next = session(CLIENT, true);
  try {
    await first.begin();
    await first.exec("select " + orderCall(orderBody()) + ";");
    await owner.exec(who(OWNER_A));
    await next.exec(who(CLIENT, true));
    var ownerPid = await owner.pid(), nextPid = await next.pid();
    var closing = owner.exec("select " + exceptionCall(storeA, "2026-12-26", "fechado", null, 0) + ";");
    assert.strictEqual(await waitsForLock(ownerPid), true);
    var later = next.exec("select " + orderCall(orderBody()) + ";");
    var queued = await waitsForLock(nextPid);
    await first.exec("commit;");
    var answers = [JSON.parse(await closing), JSON.parse(await later)];
    assert.strictEqual(answers[0].ok, true);
    assert.strictEqual(queued, true, "o pedido novo pegou a trava antes do lojista");
  } finally { first.close(); owner.close(); next.close(); }
});

test("volta da migração: Acabou e o fechamento de hoje continuam valendo", function () {
  json(OWNER_A, markCall(itemX, true, 0));
  json(OWNER_A, exceptionCall(storeA, "2026-12-26", "fechado", null, 0));
  run(fs.readFileSync(path.join(ROOT, "rollback", "20261224090000_volta.sql"), "utf8"));
  assert.deepStrictEqual(codes(send()).sort(), ["ACABOU", "LOJA_FECHADA"]);
  assert.strictEqual(json(OWNER_A, "public.marcar_acabou('" + itemX + "', false)").ok, true);
});

/* Vem depois do teste da volta: o banco está voltado e a publicação roda por cima. */
var migrate = function () { run(fs.readFileSync(path.join(ROOT, "migrations", "20261224090000_operacao_da_loja.sql"), "utf8")); };
var rollback = function () { run(fs.readFileSync(path.join(ROOT, "rollback", "20261224090000_volta.sql"), "utf8")); };
var today = function () { return state().excecoes.filter(function (e) { return e.dia === state().hoje; })[0]; };

test("publicar de novo depois da volta: marcas, versões e horário especial continuam; pedido antigo é recusado", function () {
  migrate();
  json(OWNER_A, markCall(itemX, true, 0));
  json(OWNER_A, markCall(itemX, false, 1));
  json(OWNER_A, markCall(itemX, true, 2));
  json(OWNER_A, exceptionCall(storeA, "2026-12-26", "horario", [["10:00", "12:00"], ["18:00", "23:00"]], 0));
  rollback();
  assert.strictEqual(json(OWNER_A, "public.marcar_acabou('" + itemY + "', true)").ok, true);
  migrate();
  assert.deepStrictEqual(state().itens.map(function (i) { return [i.item, i.acabou, i.versao]; }), [["x", true, 3], ["y", true, 1]]);
  assert.deepStrictEqual(today(), { dia: "2026-12-26", tipo: "horario", turnos: [["10:00", "12:00"], ["18:00", "23:00"]], versao: 1 });
  assert.strictEqual(json(OWNER_A, markCall(itemX, false, 1)).erro, "CONFLITO");
  assert.strictEqual(json(OWNER_A, markCall(itemY, false, 0)).erro, "CONFLITO", "mudança feita durante a volta também conta");
  assert.strictEqual(json(OWNER_A, exceptionCall(storeA, "2026-12-26", "normal", null, 0)).erro, "CONFLITO");
});

test("loja fechada hoje: volta, publica de novo e o painel consegue reabrir", function () {
  json(OWNER_A, exceptionCall(storeA, "2026-12-26", "fechado", null, 0));
  rollback();
  assert.deepStrictEqual(codes(send()), ["LOJA_FECHADA"]);
  migrate();
  assert.strictEqual(run("select count(*) from public.lojas where fechada_hoje_em is not null;"), "0");
  assert.strictEqual(state().aberta, false);
  assert.strictEqual(json(OWNER_A, exceptionCall(storeA, "2026-12-26", "normal", null, today().versao)).ok, true);
  assert.strictEqual(state().aberta, true);
});

test("fechada ou reaberta à mão durante a volta: a publicação respeita e sobe a versão", function () {
  json(OWNER_A, exceptionCall(storeA, "2026-12-26", "fechado", null, 0));
  json(OWNER_B, exceptionCall(storeB, "2026-12-26", "horario", [["18:00", "23:00"]], 0));
  rollback();
  run("update public.lojas set fechada_hoje_em = case when id = '" + storeA + "' then null else date '2026-12-26' end;");
  migrate();
  assert.deepStrictEqual(today(), { dia: "2026-12-26", tipo: "normal", turnos: null, versao: 2 });
  assert.strictEqual(state().aberta, true);
  assert.deepStrictEqual(state("op-b").excecoes[0], { dia: "2026-12-26", tipo: "fechado", turnos: null, versao: 2 });
  assert.strictEqual(state("op-b").aberta, false);
});

test("fechada ontem: a sobra da noite continua cortada depois da volta e da nova publicação", function () {
  json(OWNER_A, exceptionCall(storeA, "2026-12-26", "fechado", null, 0));
  clock("2026-12-27 01:00:00-03");
  rollback();
  assert.deepStrictEqual(codes(send()), ["LOJA_FECHADA"]);
  migrate();
  assert.strictEqual(state().aberta, false);
  assert.strictEqual(state().excecoes[0].versao, 1);
});

test("rodar a publicação duas vezes sem volta não reabre loja fechada", function () {
  json(OWNER_A, exceptionCall(storeA, "2026-12-26", "fechado", null, 0));
  migrate();
  assert.strictEqual(today().tipo, "fechado");
  assert.strictEqual(state().aberta, false);
});

test("revogação ou suspensão por UPDATE, com a gravação esperando a trava, não grava", async function () {
  migrate(); /* publicar de novo mantém a conferência */
  /* As colunas vêm da migração do cadastro; sem ela, o teste as cria e tira depois. */
  var missing = run("select count(*) from information_schema.columns where table_name = 'membros' and column_name = 'revogado_em';") === "0";
  if (missing) { run("alter table public.membros add column confirmado_em timestamptz default now(), add column revogado_em timestamptz;"); }
  try {
    var changes = ["revogado_em = now()", "confirmado_em = null"];
    var calls = [markCall(itemX, true, 0), exceptionCall(storeA, "2026-12-26", "fechado", null, 0)];
    for (var change of changes) {
      for (var call of calls) {
        var result = await race({ user: null, sql: "update public.membros set " + change + " where user_id = '" + OWNER_A + "';" }, asOwner(call));
        assert.strictEqual(result.blocked, true);
        assert.ok(["ITEM_NAO_ENCONTRADO", "LOJA_NAO_ENCONTRADA"].indexOf(JSON.parse(result.two).erro) !== -1, change + " " + result.two);
        run("update public.membros set confirmado_em = now(), revogado_em = null;");
      }
    }
    assert.strictEqual(state().itens[0].acabou, false);
    assert.strictEqual(state().excecoes.length, 0);
    assert.strictEqual(json(OWNER_A, markCall(itemX, true, 0)).ok, true, "vínculo em ordem continua gravando");
  } finally { if (missing) { run("alter table public.membros drop column confirmado_em, drop column revogado_em;"); } }
});

test("a leitura vale só até o próximo horário de abrir ou fechar", function () {
  migrate();
  var life = function (time) { clock("2026-12-26 " + time + "-03"); return state().segundos_ate_virar; };
  assert.strictEqual(life("17:59:58"), 2, "vai abrir");
  assert.strictEqual(life("19:00:00"), 5 * 3600, "só fecha amanhã: vale até o dia virar");
  json(OWNER_A, exceptionCall(storeA, "2026-12-26", "horario", [["10:00", "12:00"]], 0));
  assert.strictEqual(life("11:59:58"), 2, "fecha pelo horário especial");
  clock("2026-12-27 01:59:58-03");
  run("delete from public.excecoes_do_dia;");
  assert.strictEqual(state().segundos_ate_virar, 2, "turno da noite de ontem acabando");
});
