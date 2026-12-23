"use strict";
/* #/editar-loja (cardápio) and #/editar-loja/dados: where the merchant of an approved signup builds the store (pacote 2, 14/12).
   Everything is saved on this device; the store joins the vitrine as soon as it has one visible product. */

var OWN_EDITOR_EDITING_SLUG = "";
var OWN_EDITOR_PENDING_REMOVE_SLUG = "";
var OWN_PRODUCT_ERROR_MESSAGES = {
  ERROR_PRODUCT_NAME_MISSING: ["own-product-name", "Escreva o nome do produto."],
  ERROR_PRODUCT_PRICE_INVALID: ["own-product-price", "Escreva o preço assim: 12,50."],
  ERROR_PRODUCT_SECTION_INVALID: ["own-product-section", "O grupo precisa de um nome com pelo menos 2 letras."],
  ERROR_PRODUCT_DUPLICATE: ["own-product-name", "Já existe um produto com esse nome neste grupo."],
  ERROR_PRODUCT_LIMIT_REACHED: ["own-product-name", "O plano Grátis aceita até 30 produtos."]
};

function buildOwnEditorTabsHtml(activeTab) {
  function tab(key, href, label) { return '<a class="owner-tab' + (activeTab === key ? " is-current" : "") + '" href="' + href + '"' + (activeTab === key ? ' aria-current="page"' : "") + ">" + label + "</a>"; }
  return '<nav class="owner-tabs" aria-label="Editar loja">' + tab("cardapio", "#/editar-loja", "Cardápio") + tab("dados", "#/editar-loja/dados", "Dados e horário") + "</nav>";
}

function buildOwnPublishBannerHtml(store, signup) {
  if (isOwnStorePublished(store, signup)) {
    return '<p class="own-banner own-banner-live" role="status">Sua loja aparece na vitrine só neste navegador (demonstração). <a class="signup-inline-link" href="#/loja/' + escapeHtmlText(store.businessSlug) + '">Ver prévia neste navegador</a></p>';
  }
  return '<p class="own-banner" role="status">Sua loja ainda não aparece na vitrine. Ela entra na vitrine deste navegador (demonstração) assim que tiver pelo menos um produto à vista. O ideal é começar com uns 5.</p>';
}

function buildOwnProductFormHtml(store) {
  var editing = OWN_EDITOR_EDITING_SLUG ? listOwnStoreProducts(store).find(function (product) { return product.productSlug === OWN_EDITOR_EDITING_SLUG; }) : null;
  var editingSection = editing ? store.sections.find(function (section) { return section.products.indexOf(editing) !== -1; }) : null;
  var sectionOptions = store.sections.map(function (section) { return '<option value="' + escapeHtmlText(section.sectionName) + '">'; }).join("");
  var priceText = editing ? (editing.priceCents / 100).toFixed(2).replace(".", ",") : "";
  return '<h2 class="section-heading">' + (editing ? "Editando: " + escapeHtmlText(editing.productName) : "Adicionar produto") + "</h2>" +
    '<form id="own-product-form" novalidate>' +
    '<div class="field-group"><label class="field-label" for="own-product-name">Nome do produto</label><input id="own-product-name" class="field-input" maxlength="60" value="' + escapeHtmlText(editing ? editing.productName : "") + '"></div>' +
    '<div class="field-group"><label class="field-label" for="own-product-price">Preço (R$)</label><input id="own-product-price" class="field-input" inputmode="decimal" placeholder="12,50" value="' + priceText + '"></div>' +
    '<div class="field-group"><label class="field-label" for="own-product-description">Descrição (opcional)</label><input id="own-product-description" class="field-input" maxlength="120" value="' + escapeHtmlText(editing ? editing.productDescription : "") + '"></div>' +
    '<div class="field-group"><label class="field-label" for="own-product-section">Grupo do cardápio</label><input id="own-product-section" class="field-input" maxlength="30" list="own-section-list" placeholder="' + OWN_STORE_DEFAULT_SECTION + '" value="' + escapeHtmlText(editingSection ? editingSection.sectionName : "") + '">' +
    '<datalist id="own-section-list">' + sectionOptions + "</datalist></div>" +
    '<div class="field-error-text" id="own-product-error" role="alert" style="margin:0 16px 10px"></div>' +
    '<div class="field-group own-form-actions"><button type="submit" class="primary-button">' + (editing ? "Salvar produto" : "Adicionar produto") + "</button>" +
    (editing ? '<button type="button" class="ghost-button" id="own-product-cancel">Cancelar</button>' : "") + "</div></form>";
}

function buildOwnProductRowHtml(product, sectionIndex, productIndex, sectionSize) {
  var slug = escapeHtmlText(product.productSlug);
  var isPendingRemove = OWN_EDITOR_PENDING_REMOVE_SLUG === product.productSlug;
  function button(action, label, text, extra) { return '<button type="button" class="ghost-button own-row-button" data-own-action="' + action + '" data-own-slug="' + slug + '" aria-label="' + escapeHtmlText(label + ": " + product.productName) + '"' + (extra || "") + ">" + text + "</button>"; }
  return '<li class="own-product-row' + (product.hidden ? " own-product-hidden" : "") + '"><div class="own-product-main"><strong>' + escapeHtmlText(product.productName) + "</strong><span>" + formatPriceCentsAsBRL(product.priceCents) + "</span>" +
    (product.soldOut ? '<span class="manager-chip manager-chip-open">Esgotado</span>' : "") + (product.hidden ? '<span class="manager-chip manager-chip-dismissed">Oculto</span>' : "") + "</div>" +
    (product.productDescription ? '<p class="manager-meta">' + escapeHtmlText(product.productDescription) + "</p>" : "") +
    '<div class="own-product-actions">' + button("up", "Subir", "↑", productIndex === 0 ? " disabled" : "") + button("down", "Descer", "↓", productIndex === sectionSize - 1 ? " disabled" : "") +
    button("soldout", product.soldOut ? "Voltou ao cardápio" : "Marcar esgotado", product.soldOut ? "Voltou" : "Esgotou", " aria-pressed=\"" + product.soldOut + "\"") +
    button("hide", product.hidden ? "Mostrar no cardápio" : "Ocultar do cardápio", product.hidden ? "Mostrar" : "Ocultar", " aria-pressed=\"" + product.hidden + "\"") +
    button("edit", "Editar", "Editar") + (isPendingRemove ? button("remove-confirm", "Confirmar remover", "Confirmar remover") + button("remove-cancel", "Não remover", "Não remover") : button("remove", "Remover", "Remover")) + "</div></li>";
}

function buildOwnMenuListHtml(store) {
  if (store.sections.length === 0) { return '<div class="empty-state">Nenhum produto ainda. Adicione o primeiro acima.</div>'; }
  return store.sections.map(function (section, sectionIndex) {
    return '<h2 class="section-heading">' + escapeHtmlText(section.sectionName) + '</h2><ul class="own-product-list">' + section.products.map(function (product, productIndex) {
      return buildOwnProductRowHtml(product, sectionIndex, productIndex, section.products.length);
    }).join("") + "</ul>";
  }).join("");
}

function applyOwnProductAction(store, action, slug) {
  if (action === "up" || action === "down") { return moveOwnProduct(store, slug, action === "up" ? -1 : 1); }
  if (action === "soldout" || action === "hide") {
    var product = listOwnStoreProducts(store).find(function (candidate) { return candidate.productSlug === slug; });
    return setOwnProductFlag(store, slug, action === "soldout" ? "soldOut" : "hidden", product ? !product[action === "soldout" ? "soldOut" : "hidden"] : false);
  }
  if (action === "remove-confirm") { OWN_EDITOR_PENDING_REMOVE_SLUG = ""; return removeOwnProduct(store, slug); }
  return { code: "SUCCESS_NO_CHANGE", store: store };
}

function wireOwnMenuEditor(screenRootElement, store, rerender) {
  screenRootElement.querySelectorAll("[data-own-action]").forEach(function (actionButton) {
    actionButton.addEventListener("click", function () {
      var action = actionButton.getAttribute("data-own-action");
      var slug = actionButton.getAttribute("data-own-slug");
      if (action === "remove") { OWN_EDITOR_PENDING_REMOVE_SLUG = slug; rerender(); return; }
      if (action !== "remove-confirm") { OWN_EDITOR_PENDING_REMOVE_SLUG = ""; } /* any other tap disarms a pending removal */
      if (action === "edit") { OWN_EDITOR_EDITING_SLUG = slug; rerender(); return; }
      if (action === "remove-cancel") { rerender(); return; }
      var result = applyOwnProductAction(store, action, slug);
      if (result.store !== store) { saveOwnStoreToStorage(result.store); }
      if (OWN_EDITOR_EDITING_SLUG === slug && action === "remove-confirm") { OWN_EDITOR_EDITING_SLUG = ""; }
      rerender();
    });
  });
  var cancelButton = document.getElementById("own-product-cancel");
  if (cancelButton) { cancelButton.addEventListener("click", function () { OWN_EDITOR_EDITING_SLUG = ""; rerender(); }); }
  document.getElementById("own-product-form").addEventListener("submit", function (submitEvent) {
    submitEvent.preventDefault();
    var input = { productName: document.getElementById("own-product-name").value, priceText: document.getElementById("own-product-price").value,
      productDescription: document.getElementById("own-product-description").value, sectionName: document.getElementById("own-product-section").value };
    var result = OWN_EDITOR_EDITING_SLUG ? updateOwnProduct(store, OWN_EDITOR_EDITING_SLUG, input) : addOwnProduct(store, input);
    if (result.code !== "SUCCESS_PRODUCT_ADDED" && result.code !== "SUCCESS_PRODUCT_UPDATED") {
      var info = OWN_PRODUCT_ERROR_MESSAGES[result.code] || ["own-product-name", "Confira os dados do produto."];
      var errorElement = document.getElementById("own-product-error");
      errorElement.textContent = info[1];
      var fieldElement = document.getElementById(info[0]);
      placeSignupErrorAtField(errorElement, fieldElement);
      return;
    }
    saveOwnStoreToStorage(result.store);
    OWN_EDITOR_EDITING_SLUG = "";
    showToastMessage(result.code === "SUCCESS_PRODUCT_ADDED" ? "Produto adicionado." : "Produto salvo.");
    rerender();
    document.getElementById("own-product-name").focus();
  });
}

function renderOwnStoreEditorScreen(screenRootElement, routeParam) {
  var access = readOwnStoreForEditing();
  var headerHtml = '<div class="screen-header"><a class="back-button" href="#/meu-cadastro" aria-label="Voltar">←</a><h1 class="screen-title">Editar minha loja</h1></div>';
  if (access.code !== "SUCCESS_OWN_STORE_READY") {
    var signupState = access.signup ? access.signup.statusKey : "none";
    var reasonText = access.code === "ERROR_EDITOR_NOT_AVAILABLE_FOR_CATEGORY" ? "O editor de cardápio por enquanto é só para comida. O editor do seu tipo de comércio vem em seguida."
      : signupState === "rejected" ? "O cadastro da sua loja não foi aprovado, então não há loja para editar. Veja o motivo e envie de novo."
      : signupState === "pending" ? "O editor abre depois que o gestor aprovar o cadastro da sua loja."
      : "Você ainda não cadastrou uma loja neste aparelho. Cadastre primeiro; o editor abre depois que o gestor aprovar.";
    screenRootElement.innerHTML = headerHtml + '<div class="empty-state"><div class="empty-state-emoji" aria-hidden="true">🏪</div><p>' + reasonText + "</p></div>" + '<a class="primary-button empty-state-action" href="' + (access.signup ? "#/meu-cadastro" : "#/cadastrar-loja") + '">' + (access.signup ? "Ver meu cadastro" : "Cadastrar minha loja") + "</a>";
    return;
  }
  var store = access.store;
  var isDataTab = routeParam === "dados";
  var rerender = function () { var keptY = window.scrollY; renderOwnStoreEditorScreen(screenRootElement, routeParam); window.scrollTo(0, keptY); };
  screenRootElement.innerHTML = headerHtml + '<p class="muted-text" style="margin:0 16px 8px"><strong>' + escapeHtmlText(store.businessName) + "</strong></p>" + buildOwnEditorTabsHtml(isDataTab ? "dados" : "cardapio") +
    buildOwnPublishBannerHtml(store, access.signup) + (isDataTab ? buildOwnDetailsFormHtml(store) : buildOwnProductFormHtml(store) + buildOwnMenuListHtml(store)) +
    '<div class="demo-footer-note">Demonstração: as mudanças ficam só neste aparelho. Foto do produto e adicionais vêm numa próxima atualização.</div>';
  if (isDataTab) { wireOwnDetailsForm(screenRootElement, store, rerender); return; }
  wireOwnMenuEditor(screenRootElement, store, rerender);
}
