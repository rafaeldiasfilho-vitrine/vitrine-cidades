"use strict";
/* Ensaio de publicação e volta: banco como está hoje, com pedidos, recebe as migrações novas e desfaz a última. */
var test = require("node:test");
var assert = require("node:assert");
var fs = require("fs");
var os = require("os");
var path = require("path");
var child = require("child_process");

var BIN = process.env.PG_BIN || "/usr/lib/postgresql/16/bin";
var ROOT = path.join(__dirname, "..");
var dir = fs.mkdtempSync(path.join(os.tmpdir(), "vitrine-pub-"));
var port = String(56000 + (process.pid % 1000));
var asRoot = process.getuid && process.getuid() === 0;
var PSQL = ["-h", dir, "-p", port, "-U", "postgres", "-d", "postgres", "-X", "-q", "-t", "-A", "-v", "ON_ERROR_STOP=1"];
function run(sql, extra) { return child.execFileSync(path.join(BIN, "psql"), PSQL.concat(extra || []), { input: sql, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] }).trim(); }
function pg(command) { if (asRoot) { child.execFileSync("su", ["postgres", "-c", command.map(function (a) { return "'" + a + "'"; }).join(" ")], { stdio: "ignore" }); } else { child.execFileSync(command[0], command.slice(1), { stdio: "ignore" }); } }
var read = function (file) { return fs.readFileSync(path.join(ROOT, file), "utf8"); };

var TREVO = "lanchonete-do-trevo-demo";
var CLIENT = "00000000-0000-0000-0000-00000000000a", OTHER = "00000000-0000-0000-0000-00000000000b", OWNER = "00000000-0000-0000-0000-0000000000c1";
function as(user, sql) { return run("set role authenticated; set request.jwt.claims = '" + JSON.stringify({ sub: user, is_anonymous: user !== OWNER }) + "';\n" + sql); }
function body(n) {
  return { chave: "publicacao-teste-" + String(n).padStart(6, "0"), loja: TREVO, modo: "pickup", nome: "Cliente Teste", endereco: "", meio: "Pix",
    troco_para_centavos: null, total_centavos: 1800, itens: [{ item: "x-salada", quantidade: 1, preco_centavos: 1800, adicionais: [] }] };
}
function send(user, n) { return JSON.parse(as(user, "select public.enviar_pedido('" + JSON.stringify(body(n)) + "'::jsonb);")); }
/* A leitura que o app antigo faz. */
function oldRead(user) { return JSON.parse(as(user, "select coalesce(json_agg(to_jsonb(p) order by p.id), '[]') from (select * from public.pedidos) p;")); }
var NEW_MIGRATIONS = ["20261223160000_fechamento_e_pagamento.sql", "20261223170000_limite_de_tentativas.sql", "20261224090000_operacao_da_loja.sql", "20261224150000_cadastro.sql"];

test.before(function () {
  if (asRoot) { child.execFileSync("chown", ["postgres", dir]); }
  pg([path.join(BIN, "initdb"), "-D", path.join(dir, "data"), "-U", "postgres", "--auth=trust", "-E", "UTF8", "--locale=C.UTF-8"]);
  pg([path.join(BIN, "pg_ctl"), "-D", path.join(dir, "data"), "-l", path.join(dir, "log"), "-o", "-p " + port + " -k " + dir + " -c listen_addresses=''", "-w", "start"]);
  run(read("tests/supabase_local.sql"));
  fs.readdirSync(path.join(ROOT, "migrations")).sort().filter(function (f) { return NEW_MIGRATIONS.indexOf(f) === -1; }).forEach(function (f) { run(read("migrations/" + f)); });
  run(read("seed.sql"));
  run("insert into auth.users values ('" + [CLIENT, OTHER, OWNER].join("'),('") + "');" +
    "insert into public.membros select id, '" + OWNER + "' from public.lojas where slug = '" + TREVO + "';" +
    "create or replace function private.agora() returns timestamptz language sql stable set search_path = '' as $f$ select timestamptz '2026-12-23 19:00:00-03' $f$;");
});
test.after(function () {
  try { pg([path.join(BIN, "pg_ctl"), "-D", path.join(dir, "data"), "-m", "immediate", "stop"]); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

var before;
function shapeAfterRelease() {
  assert.strictEqual(oldRead(OWNER).some(function (row) { return "cliente_id" in row; }), false);
  assert.strictEqual(oldRead(OTHER).length, 0);
}

test("antes: pedidos gravados com o banco como está hoje", function () {
  assert.ok(send(CLIENT, 1).pedido);
  before = send(CLIENT, 2).pedido;
  assert.strictEqual(oldRead(OWNER).length, 2);
});

test("publicar: migrações em uma transação cada; pedidos antigos continuam visíveis a quem via antes", function () {
  /* A 160000 troca private.agora() pelo relógio real; o ensaio volta a fixar a hora. */
  run(read("migrations/" + NEW_MIGRATIONS[0]));
  run("create or replace function private.agora() returns timestamptz language sql stable set search_path = '' as $f$ select timestamptz '2026-12-23 19:00:00-03' $f$;");
  run(read("migrations/" + NEW_MIGRATIONS[1]));
  assert.strictEqual(oldRead(CLIENT).length, 2);
  assert.strictEqual(oldRead(OWNER).length, 2);
  shapeAfterRelease();
  assert.strictEqual(send(CLIENT, 2).pedido.id, before.id, "repetir a chave de antes devolve o mesmo pedido");
  assert.ok(send(CLIENT, 3).pedido);
  assert.strictEqual(oldRead(CLIENT).length, 3);
});

test("voltar: nenhum pedido se perde e o cliente continua vendo os de antes e os de depois", function () {
  run(read("rollback/20261223170000_volta.sql"));
  assert.strictEqual(run("select count(*) from public.pedidos where cliente_id = '" + CLIENT + "';"), "3");
  assert.strictEqual(oldRead(CLIENT).length, 3);
  assert.strictEqual(oldRead(OTHER).length, 0);
  assert.strictEqual(send(CLIENT, 3).repetido, true);
  assert.ok(send(CLIENT, 4).pedido);
});

test("publicar de novo depois da volta", function () {
  run(read("migrations/" + NEW_MIGRATIONS[1]));
  assert.strictEqual(oldRead(CLIENT).length, 4);
  shapeAfterRelease();
});

test("publicar com envios chegando: nada fica pela metade", async function () {
  run(read("rollback/20261223170000_volta.sql"));
  run("delete from public.pedidos; delete from public.tentativas;");
  var senders = [];
  var results = [];
  for (var i = 0; i < 8; i += 1) {
    var user = "00000000-0000-0000-0001-" + String(i).padStart(12, "0");
    run("insert into auth.users values ('" + user + "') on conflict do nothing;");
    var statements = "set role authenticated; set request.jwt.claims = '" + JSON.stringify({ sub: user, is_anonymous: true }) + "';\n";
    for (var j = 0; j < 8; j += 1) { statements += "select public.enviar_pedido('" + JSON.stringify(body(1000 + i * 10 + j)) + "'::jsonb);\n"; }
    senders.push(new Promise(function (resolve) {
      var psql = child.spawn(path.join(BIN, "psql"), PSQL.filter(function (a, n) { return a !== "ON_ERROR_STOP=1" && PSQL[n + 1] !== "ON_ERROR_STOP=1"; }));
      var out = ""; psql.stdout.on("data", function (d) { out += d; }); psql.on("close", function () { results.push(out); resolve(); });
      psql.stdin.end(statements);
    }));
  }
  run(read("migrations/" + NEW_MIGRATIONS[1]));
  await Promise.all(senders);
  var accepted = results.join("").split("\n").filter(function (line) { return line.indexOf('"pedido"') !== -1; }).length;
  var saved = run("select count(*), (select count(*) from private.pedido_donos) from public.pedidos;").split("|");
  assert.strictEqual(saved[0], saved[1], "todo pedido tem dono");
  assert.strictEqual(Number(saved[0]), accepted, "só está gravado o que respondeu que gravou");
  assert.strictEqual(run("select count(*) from public.tentativas where pedido_id is not null;"), saved[0]);
});

test("operação do dia na ordem da publicação: publica, volta e publica de novo sem perder pedidos nem marcas", function () {
  var count = run("select count(*) from public.pedidos;");
  var item = run("select i.id from public.itens i join public.lojas l on l.id = i.loja_id where l.slug = '" + TREVO + "' and i.slug = 'x-salada';");
  var migrate = function () { run(read("migrations/" + NEW_MIGRATIONS[2])); };
  migrate();
  assert.strictEqual(JSON.parse(as(OWNER, "select public.marcar_acabou('" + item + "', true, 0);")).versao, 1);
  run(read("rollback/20261224090000_volta.sql"));
  migrate();
  assert.strictEqual(JSON.parse(as(OWNER, "select public.marcar_acabou('" + item + "', false, 0);")).erro, "CONFLITO");
  assert.strictEqual(run("select count(*) from public.pedidos;"), count);
});

test("cadastro: publicar suspende o vínculo antigo até a conferência; a volta não apaga pedidos nem devolve acesso", function () {
  var count = run("select count(*) from public.pedidos;");
  assert.ok(oldRead(OWNER).length > 0);
  run(read("migrations/" + NEW_MIGRATIONS[3]));
  assert.strictEqual(oldRead(OWNER).length, 0, "vínculo sem confirmação não vê pedidos");
  run("update public.membros set confirmado_em = now() where user_id = '" + OWNER + "';");
  assert.strictEqual(oldRead(OWNER).length, Number(count));
  run(read("rollback/20261224150000_volta.sql"));
  assert.throws(function () { as(OWNER, "select public.cadastro(id, 'ler') from public.lojas where slug = '" + TREVO + "';"); }, /permission denied/);
  assert.strictEqual(oldRead(OWNER).length, Number(count));
});
