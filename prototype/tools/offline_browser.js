"use strict";
/* Navegador dos robôs sem saída de rede. Todo contexto nasce com o bloqueio instalado, antes de qualquer navegação.
   Só passam file:, data:, blob: e o servidor de teste em 127.0.0.1. Um mock registrado depois pelo roteiro tem
   prioridade sobre o bloqueio. O que o bloqueio não enxerga (ex.: pedido do trabalhador offline) cai num
   coletor local (proxy) que registra e derruba a conexão. No fim, o total de cada um é impresso.
   Prova mais forte, sem nenhuma interface de rede: tools/no_network.sh <comando> */
const net = require("node:net");

const LOCAL_HOSTS = ["127.0.0.1", "localhost"];
function isExternal(url) { return /^(https?|wss?):$/.test(url.protocol) && LOCAL_HOSTS.indexOf(url.hostname) === -1; }

async function guardContext(context, record) {
  await context.route(isExternal, (route) => { record.blocked.push(route.request().url()); return route.abort(); });
  if (context.routeWebSocket) { await context.routeWebSocket(isExternal, (socket) => { record.blocked.push(socket.url()); socket.close(); }); }
}

async function launchOffline(chromium, options, guard) {
  const useRoutes = !guard || guard.routes !== false;
  const record = { blocked: [], sink: [] };
  const sink = net.createServer((socket) => {
    socket.on("error", () => {});
    socket.once("data", (data) => { record.sink.push(String(data).split("\r\n")[0]); socket.destroy(); });
  });
  await new Promise((resolve) => sink.listen(0, "127.0.0.1", resolve));
  const browser = await chromium.launch(Object.assign({}, options, { proxy: { server: "http://127.0.0.1:" + sink.address().port, bypass: LOCAL_HOSTS.join(",") } }));
  const newContext = browser.newContext.bind(browser), close = browser.close.bind(browser);
  browser.newContext = async (contextOptions) => {
    const context = await newContext(contextOptions);
    if (useRoutes) { await guardContext(context, record); }
    return context;
  };
  browser.newPage = async (contextOptions) => {
    const context = await browser.newContext(contextOptions);
    const page = await context.newPage();
    page.on("close", () => context.close().catch(() => {}));
    return page;
  };
  browser.close = async () => {
    await close();
    sink.close();
    const hosts = (list) => Array.from(new Set(list.map((entry) => (/(?:https?:\/\/|CONNECT )([^/ :]+)/.exec(entry) || [0, entry])[1]))).join(", ");
    console.log("rede externa: " + record.blocked.length + " pedidos abortados no contexto [" + hosts(record.blocked) + "]; " +
      record.sink.length + " parados no coletor local [" + hosts(record.sink) + "]; nenhum saiu");
  };
  browser.egress = record;
  browser.newUnguardedContext = newContext; /* só para o teste do próprio coletor */
  return browser;
}

module.exports = { launchOffline, guardContext, isExternal };
