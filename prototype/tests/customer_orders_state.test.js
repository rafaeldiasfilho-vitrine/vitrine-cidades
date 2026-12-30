"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

function fixture() {
  const folder = process.env.VITRINE_TEST_SRC || path.join(__dirname, "../src");
  const context = vm.createContext({
    window: { localStorage: {}, sessionStorage: {} },
    document: { getElementById: () => null, body: { contains: () => true } },
    escapeHtmlText: s => String(s),
    APP_ORDER_HANDMADE_NOTE: "",
    describeAppOrderForCustomer: () => ({statusKind:"sent",statusText:"Enviado",detailText:"Enviado"}),
    buildAppOrderTimeline: () => [],
    formatAppOrderClock: () => "10:00",
    formatPriceCentsAsBRL: () => "R$ 10",
    findDemoBusinessBySlug: () => null,
    isAppOrderClosed: () => false
  });
  for (const file of ["server_orders_state.js","app_order_inbox_state.js","screen_order_track.js"])
    vm.runInContext(fs.readFileSync(path.join(folder,file),"utf8"),context,{filename:file});
  context.isServerMode = () => true;
  context.watchServerOrders = () => {};
  context.watchAppOrdersFromOtherTabs = () => {};
  context.fetchStoreBox = async () => ({orders:[],link:{state:"loading",slugs:[]}});
  context.readServerToken = async () => "fixture-token";
  context.fetchServerOrders = async () => [];
  function render(detail = false) {
    const root = {innerHTML:"",querySelector:()=>null};
    if (detail) context.renderAppOrderTrackScreen(root,"QA99");
    else context.renderMyOrdersScreen(root);
    return root.innerHTML;
  }
  return {context,render};
}

test("antes da primeira resposta, lista e link direto mostram consulta, não ausência", () => {
  const {render}=fixture();
  for(const detail of [false,true]){
    const html=render(detail);
    assert.match(html,/Conferindo seus pedidos/);
    assert.doesNotMatch(html,/Nenhum pedido|Não achamos|somem daqui/);
  }
});
test("falha inicial redesenha mesmo sem itens e nunca afirma ausência", async () => {
  const {context,render}=fixture();
  context.fetchServerOrders=async()=>{throw Error("fixture sem rede");};
  assert.equal(await context.refreshServerOrders(),true);
  for(const detail of [false,true]){
    assert.match(render(detail),/Não deu para conferir/);
    assert.doesNotMatch(render(detail),/Nenhum pedido|Não achamos|somem daqui/);
  }
  assert.equal(await context.refreshServerOrders(),false);
});
test("resposta vazia confirmada e pedido direto fora da lista, sem prazo fictício",async()=>{
  const {context,render}=fixture();
  assert.equal(await context.refreshServerOrders(),true);
  assert.match(render(),/Nenhum pedido na lista consultada/);
  assert.match(render(true),/finalizados mais recentes/);
  assert.doesNotMatch(render(true),/2 dias/);
});
test("recuperação após falha, atualização e cache com aviso em nova falha",async()=>{
  const {context,render}=fixture();
  context.fetchServerOrders=async()=>{throw Error("fixture");};
  await context.refreshServerOrders();
  context.fetchServerOrders=async()=>[{orderCode:"QA99",serverId:"fixture-order",businessName:"Loja fictícia",businessSlug:"fixture",items:[],placedAtMs:1,status:"sent"}];
  assert.equal(await context.refreshServerOrders(),true);
  assert.match(render(),/QA99/);
  assert.match(render(true),/Enviado/);
  context.fetchServerOrders=async()=>{throw Error("fixture");};
  assert.equal(await context.refreshServerOrders(),true);
  for(const detail of [false,true]){
    assert.match(render(detail),/QA99/);
    assert.match(render(detail),/última informação disponível/);
  }
});
test("ausência de sessão ou recusa de acesso não é lista confirmada vazia",async()=>{
  const {context,render}=fixture();
  context.readServerToken=async()=>null;
  assert.equal(await context.refreshServerOrders(),true);
  assert.match(render(),/Não foi possível acessar/);
  context.readServerToken=async()=> "fixture-token";
  context.fetchServerOrders=async()=>{throw Object.assign(Error("fixture"),{status:403});};
  assert.equal(await context.refreshServerOrders(),true);
  assert.match(render(true),/Não foi possível acessar/);
});
