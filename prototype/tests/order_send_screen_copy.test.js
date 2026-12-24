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
 const c=vm.createContext({...batch,...cart, CURRENT_CART_STATE:{items:steps.flatMap(x=>x.items)},
  replaceCurrentCartState(s){c.CURRENT_CART_STATE=s;},
  escapeHtmlText:String,formatPriceCentsAsBRL:()=>'R$ 1',calculateItemTotalCents:()=>100,
  findDemoBusinessBySlug:(slug)=>({businessSlug:slug}),
  checkOrderAvailability:(shop)=>block&&shop.businessSlug==='a'?{code:'ERROR_CLOSED_OR_STOCK',reason:block}:{code:'SUCCESS_BUSINESS_ACCEPTS_ORDER'},
  watchAppOrdersFromOtherTabs(){},readPrefersReducedMotion:()=>false,
  buildAppOrderFromStep(){assert.fail('pedido foi montado mesmo com bloqueio');},
  showToastMessage:(msg)=>toasts.push(msg),
  window:{location:{hash:'#/enviar'},setTimeout(fn){timers.push(fn);}},
  document:{body:{contains:()=>true},getElementById:()=>null}
 });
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
 test('Bloqueio após Enviando…: '+reason,()=>{
  const {c,root,timers,toasts,setBlock}=setup();
  const b={getAttribute:()=> 'a',setAttribute(){},closest:()=>null};
  c.handleSendByAppClick(root,b);
  assert.equal(c.findSendStep('a').status,'sending');
  setBlock(reason);
  assert.equal(timers.length,1);
  timers.shift()();
  assert.equal(c.findSendStep('a').status,'pending');
  assert.equal(c.findSendStep('b').status,'pending');
  assert.deepEqual(c.CURRENT_CART_STATE.items.map(x=>x.businessSlug),['a','b']);
  assert.equal(toasts.at(-1),reason+' O pedido não foi enviado. Os itens continuam na sacola.');
 });
}
