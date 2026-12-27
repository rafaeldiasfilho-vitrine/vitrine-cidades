"use strict";
/* Checkout renderer, real cart/batch reducers and simulated availability/DOM. No network or real orders. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const dir=path.join(__dirname, '..', 'src');
const batch=require(path.join(dir,'order_send_batch_logic.js'));
const cart=require(path.join(dir,'cart_logic.js'));
function setup(){
 const root={innerHTML:'',querySelectorAll:()=>[]}, timers=[], toasts=[];
 let block='';
 const steps=['a','b'].map(businessSlug=>({businessSlug,businessName:businessSlug,status:'pending',canUseApp:true,messageText:'teste',items:[{businessSlug,quantity:1,productName:'Teste'}]}));
 const bag={items:steps.flatMap(x=>x.items.map(i=>({...i,lineId:'l-'+x.businessSlug})))};
 steps.forEach(x=>{x.items=bag.items.filter(i=>i.businessSlug===x.businessSlug);});
 const c=vm.createContext({...batch,...cart, CURRENT_CART_STATE:bag,
  replaceCurrentCartState(s){c.CURRENT_CART_STATE=s;},
  debitCartLines(slug,lines,key){c.CURRENT_CART_STATE=cart.consumeSentLines(c.CURRENT_CART_STATE,slug,lines,key).cartState;return true;},
  claimLocalSend:()=>Promise.resolve('ok'), isUsingServerOrders:()=>false,
  escapeHtmlText:String,formatPriceCentsAsBRL:()=>'R$ 1',calculateItemTotalCents:()=>100,
  findDemoBusinessBySlug:(slug)=>({businessSlug:slug}),
  checkOrderAvailability:(shop)=>block&&shop.businessSlug==='a'?{code:'ERROR_CLOSED_OR_STOCK',reason:block}:{code:'SUCCESS_BUSINESS_ACCEPTS_ORDER'},
  watchAppOrdersFromOtherTabs(){},readPrefersReducedMotion:()=>false,
  buildAppOrderFromStep(){assert.fail('pedido foi montado mesmo com bloqueio');},
  showToastMessage:(msg)=>toasts.push(msg),
  window:{location:{hash:'#/enviar'},setTimeout(fn){timers.push(fn);}},
  document:{body:{contains:()=>true},getElementById:()=>null}
 });
 vm.runInContext(fs.readFileSync(path.join(dir,'cart_state.js'),'utf8').match(/function withCartLock[\s\S]*?\n}/)[0],c);
 vm.runInContext(fs.readFileSync(path.join(dir,'screen_order_send.js'),'utf8'),c);
 c.startOrderSendBatch({steps,heldStores:[]},{});
 return {c,root,timers,toasts,setBlock(value){block=value;}};
}
test('WhatsApp 1 de 2: instrução não promete recebimento e só baixa a loja marcada',()=>{
 const {c,root}=setup();
 assert.equal(c.completeSendStep('a','whatsapp'), 'SUCCESS_STEP_SENT');
 c.renderOrderSendScreen(root);
 const hint=root.innerHTML.match(/class="send-hint">([^<]*)/)?.[1]||'';
 assert.match(root.innerHTML,/1 de 2 enviados/);
 assert.match(root.innerHTML,/não significa que a loja recebeu/);
 assert.deepEqual(c.CURRENT_CART_STATE.items.map(x=>x.businessSlug),['b']);
 assert.match(hint,/Isso não confirma o recebimento pela loja/);
 assert.doesNotMatch(hint,/lojas que já receberam/);
 assert.equal(c.completeSendStep('b','whatsapp'), 'SUCCESS_STEP_SENT');
 c.renderOrderSendScreen(root);
 assert.match(root.innerHTML,/O app não vê o WhatsApp, então não sabe se a loja recebeu/);
 assert.equal(c.CURRENT_CART_STATE.items.length,0);
});
for(const reason of ['A loja fechou.','O sanduíche está esgotado.']){
 test('Bloqueio após Enviando…: '+reason,async()=>{
  const {c,root,timers,toasts,setBlock}=setup();
  const b={getAttribute:()=> 'a',setAttribute(){},closest:()=>null};
  c.handleSendByAppClick(root,b);
  assert.equal(c.findSendStep('a').status,'sending');
  setBlock(reason);
  assert.equal(timers.length,1);
  timers.shift()();
  await new Promise(r=>setImmediate(r));
  assert.equal(c.findSendStep('a').status,'pending');
  assert.equal(c.findSendStep('b').status,'pending');
  assert.deepEqual(c.CURRENT_CART_STATE.items.map(x=>x.businessSlug),['a','b']);
  assert.equal(toasts.at(-1),reason+' O pedido não foi enviado. Os itens continuam na sacola.');
 });
}

test('servidor: loja que fecha durante o Enviando… não manda pedido e solta a reserva',async()=>{
 const {c,setBlock}=setup();
 const released=[];
 Object.assign(c,{listSentLines:()=>[],closeServerClaim:(slug,token)=>{released.push(slug+':'+token);return Promise.resolve();},sendOrderToServer:()=>assert.fail('foi ao banco')});
 c.findSendStep('a').sendIntent={};
 assert.equal(c.beginSendStepByApp('a').code,'SUCCESS_STEP_SENDING');
 setBlock('A loja fechou.');
 const result=await c.finishSendStepOnServer('a',{token:'t'});
 assert.equal(result.code,'ERROR_STEP_UNAVAILABLE');
 assert.deepEqual([released,c.findSendStep('a').status],[['a:t'],'pending']);
});
test('loja travada continua mostrando o aviso do pedido antigo e o botão de conferir',()=>{
 const {c,root,setBlock}=setup();
 Object.assign(c,{readLandedSend:(slug)=>slug==='a'?'C0':null,readServerSends:()=>({a:{key:'k1'}}),describeServerSendFailure:()=>'Seu pedido anterior C0 já chegou.'});
 setBlock('A loja fechou.');
 c.renderOrderSendScreen(root);
 assert.match(root.innerHTML,/Seu pedido anterior C0 já chegou\./);
 assert.match(root.innerHTML,/data-send-release="a" data-send-key="k1">Já conferi a sacola/);
 assert.doesNotMatch(root.innerHTML,/data-send-app="a"/);
 assert.match(root.innerHTML,/data-send-app="b"/);
});

/* Tela da mensagem: elementos de mentira só para os botões que existirem no HTML desenhado. */
function openMessageScreen(c, slug) {
  const handlers = {}, nav = [];
  const element = (key) => ({ addEventListener: (type, fn) => { handlers[key] = fn; } });
  const screen = { innerHTML: '', querySelector: () => screen.innerHTML.includes('whatsapp-send-button" href') ? element('open') : null };
  Object.assign(c, {
    LAST_GENERATED_ORDER: null, maskDemoWhatsappNumber: String, buildWhatsappShareLink: () => ({ code: 'SUCCESS_LINK_BUILT', linkUrl: 'https://wa.me/0' }),
    copyTextWithClipboardApi: () => Promise.resolve({ code: 'SUCCESS_TEXT_COPIED' }), navigator: {},
  });
  c.window.sessionStorage = { getItem: () => '5517999999999', setItem() {}, removeItem() {} };
  c.window.location.replace = (hash) => { nav.push(hash); c.window.location.hash = hash; };
  c.document.getElementById = (id) => screen.innerHTML.includes('id="' + id + '"') ? element(id) : null;
  vm.runInContext(fs.readFileSync(path.join(dir, 'screen_order_message.js'), 'utf8'), c);
  c.renderOrderMessageScreen(screen, slug);
  return { screen, handlers, nav };
}
function tap(handler) { let prevented = false; handler({ preventDefault() { prevented = true; } }); return prevented; }

test('rota direta de pedido já feito pelo app vai ao acompanhamento, sem WhatsApp nem "você marcou"', () => {
  const { c } = setup();
  Object.assign(c.findSendStep('a'), { status: 'sent', sentChannel: 'app', appOrderId: 'AB12' });
  c.findAppOrderByCode = () => ({ orderCode: 'AB12' });
  c.debitCartLines('a', c.findSendStep('a').items, 'app:AB12');
  const before = c.CURRENT_CART_STATE.items.length;
  const { screen, nav } = openMessageScreen(c, 'a');
  assert.deepEqual([screen.innerHTML, nav, c.CURRENT_CART_STATE.items.length], ['', ['#/pedido/AB12'], before]);
});
test('pedido vira "pelo app" com a mensagem aberta: toque e cópia não mandam de novo', () => {
  const { c } = setup();
  const { handlers, nav } = openMessageScreen(c, 'a');
  Object.assign(c.findSendStep('a'), { status: 'sent', sentChannel: 'app', appOrderId: 'AB12' });
  c.findAppOrderByCode = () => null;
  assert.equal(tap(handlers.open), true);
  c.copyTextWithClipboardApi = () => assert.fail('copiou');
  handlers['copy-message-button']();
  assert.deepEqual(nav, ['#/enviar', '#/enviar']);
});
test('loja que some depois da tela desenhada trava o toque e a sacola fica', () => {
  const { c, toasts } = setup();
  const { screen, handlers } = openMessageScreen(c, 'a');
  const before = c.CURRENT_CART_STATE.items.length;
  c.findDemoBusinessBySlug = () => null;
  assert.equal(tap(handlers.open), true);
  assert.doesNotMatch(screen.innerHTML, /whatsapp-send-button" href/);
  assert.match(screen.innerHTML, /não está disponível/);
  assert.deepEqual([c.CURRENT_CART_STATE.items.length, toasts.length], [before, 1]);
});

test('bug botão de envio preso: banco que falha antes de mandar solta o passo e não vai ao servidor', async () => {
  const { c } = setup();
  Object.assign(c, { listSentLines: () => [], usesCartDatabase: () => true, withCartLock: () => Promise.reject(new Error('transação')),
    closeServerClaim: () => Promise.reject(new Error('transação')), sendOrderToServer: () => assert.fail('foi ao banco') });
  assert.equal(c.beginSendStepByApp('a').code, 'SUCCESS_STEP_SENDING');
  const result = await c.finishSendStepOnServer('a', { token: 't' });
  assert.deepEqual([result.code, c.findSendStep('a').status], ['ERROR_ORDER_NOT_SAVED', 'pending']);
});
test('bug botão de envio preso na demonstração: portão que falha solta o passo', async () => {
  const { c } = setup();
  Object.assign(c, { claimLocalSend: () => Promise.reject(new Error('transação')) });
  assert.equal(c.beginSendStepByApp('a').code, 'SUCCESS_STEP_SENDING');
  const result = await c.finishSendStepByApp('a');
  assert.deepEqual([result.code, c.findSendStep('a').status], ['ERROR_ORDER_NOT_SAVED', 'pending']);
});

test('bug botão de envio preso: loja fecha após o toque e o portão falha ao soltar a reserva', async () => {
  const { c } = setup();
  Object.assign(c, { listSentLines: () => [], closeServerClaim: () => Promise.reject(new Error('portão')),
    sendOrderToServer: () => assert.fail('foi ao banco') });
  assert.equal(c.beginSendStepByApp('a').code, 'SUCCESS_STEP_SENDING');
  c.getSendStepBlockReason = () => 'Loja fechada agora.';
  const result = await c.finishSendStepOnServer('a', { token: 't' });
  assert.deepEqual([result.code, result.reason, c.findSendStep('a').status], ['ERROR_STEP_UNAVAILABLE', 'Loja fechada agora.', 'pending']);
});
