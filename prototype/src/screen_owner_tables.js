"use strict";
/* "Pedidos de mesa" on the owner dashboard (#/dono): what the waiters delivered, the time it took, totals by table and
   by waiter, the link to the waiter screen and the QR code of each table. Only delivered orders count, like the orders
   placed by the app. Prototype: the data comes from this browser (table_order_state.js). */

var OWNER_TABLE_QR_NUMBER = 7;

function formatOwnerTableMinutes(waitMs) { return waitMs > 0 ? formatTableWait(waitMs) + " min" : "—"; }

function buildOwnerTableQrHtml(business) {
  var linkResult = buildTableLinkUrl(PUBLIC_STORE_BASE_URL, business.businessSlug, OWNER_TABLE_QR_NUMBER);
  var qrSvg = linkResult.code === "SUCCESS_LINK_BUILT" ? buildQrCodeSvg(encodeQrCodeMatrix(linkResult.linkUrl), "QR code da mesa " + OWNER_TABLE_QR_NUMBER + " de " + business.businessName) : "";
  var optionsHtml = [];
  for (var tableNumber = 1; tableNumber <= 12; tableNumber += 1) { optionsHtml.push('<option value="' + tableNumber + '"' + (tableNumber === OWNER_TABLE_QR_NUMBER ? " selected" : "") + ">Mesa " + tableNumber + "</option>"); }
  return '<div class="owner-table-qr"><div class="owner-table-qr-code">' + (qrSvg || '<p class="muted-text">Não deu para gerar o QR.</p>') + '</div><div><label class="field-label" for="owner-table-qr-select">QR da mesa</label>' +
    '<select class="field-input" id="owner-table-qr-select">' + optionsHtml.join("") + "</select>" +
    '<p class="owner-metric-note">Imprima um por mesa, ou grave o mesmo endereço numa etiqueta NFC. Ele abre o cardápio já na mesa ' + OWNER_TABLE_QR_NUMBER + ".</p></div></div>";
}

function buildOwnerTablesHtml(business) {
  if (!canBusinessTakeTableOrders(business)) { return ""; }
  var summary = summarizeTableOrdersForOwner(loadTableState().orders, business.businessSlug, Date.now());
  var isPilot = typeof PILOT_MODE !== "undefined" && PILOT_MODE;
  if (isPilot && !summary.deliveredCount && !summary.openCount) { return ""; } /* nothing stored: no card at all */
  var tablesHtml = summary.tables.length ? '<table class="owner-table-list"><thead><tr><th>Mesa</th><th>Pedidos</th><th>Total</th></tr></thead><tbody>' + summary.tables.map(function (tableRow) {
    return "<tr><td>Mesa " + tableRow.tableNumber + "</td><td>" + tableRow.orderCount + "</td><td>" + formatPriceCentsAsBRL(tableRow.totalCents) + "</td></tr>";
  }).join("") + "</tbody></table>" : '<p class="owner-metric-note">Ainda nenhum pedido de mesa entregue.</p>';
  var waitersHtml = summary.waiters.length ? '<table class="owner-table-list"><thead><tr><th>Garçom</th><th>Entregas</th><th>Tempo médio</th></tr></thead><tbody>' + summary.waiters.map(function (waiterRow) {
    return "<tr><td>" + escapeHtmlText(waiterRow.waiterName) + "</td><td>" + waiterRow.deliveredCount + "</td><td>" + formatOwnerTableMinutes(waiterRow.averageWaitMs) + "</td></tr>";
  }).join("") + "</tbody></table>" : "";
  return '<section class="owner-card owner-tables" id="owner-tables" aria-labelledby="owner-tables-title"><div class="owner-card-head"><h2 class="owner-card-title" id="owner-tables-title">' + (isPilot ? "Pedidos de mesa antigos" : "Pedidos de mesa") +
    (summary.lateOpenCount && !isPilot ? ' <span class="inbox-new-badge">' + summary.lateOpenCount + (summary.lateOpenCount === 1 ? " atrasado" : " atrasados") + "</span>" : "") + '</h2>' +
    (isPilot ? "</div>" : '<a class="ghost-button" href="#/garcom/' + escapeHtmlText(business.businessSlug) + '">Abrir tela do garçom</a></div>') +
    '<div class="owner-table-kpis"><div class="owner-table-kpi"><strong>' + summary.deliveredCount + "</strong><span>entregues</span></div>" +
    '<div class="owner-table-kpi"><strong>' + formatPriceCentsAsBRL(summary.totalCents) + "</strong><span>nas mesas</span></div>" +
    '<div class="owner-table-kpi"><strong>' + formatOwnerTableMinutes(summary.averageWaitMs) + "</strong><span>tempo médio</span></div>" +
    '<div class="owner-table-kpi"><strong>' + summary.openCount + "</strong><span>em aberto</span></div></div>" +
    tablesHtml + waitersHtml + (isPilot ? '<p class="owner-metric-note">Só para consulta: nesta versão não há pedido pela mesa.</p>'
      : '<p class="owner-metric-note">O pedido entra nos números do painel quando o garçom marca “Entregue”.</p>' + buildOwnerTableQrHtml(business)) + "</section>";
}

function refreshOwnerTables(business) {
  var tablesElement = document.getElementById("owner-tables");
  if (!tablesElement) { return; }
  tablesElement.outerHTML = buildOwnerTablesHtml(business);
  wireOwnerTables(business);
}

function wireOwnerTables(business) {
  var qrSelect = document.getElementById("owner-table-qr-select");
  if (!qrSelect) { return; }
  qrSelect.addEventListener("change", function () {
    OWNER_TABLE_QR_NUMBER = parseTableNumber(qrSelect.value) || 7;
    refreshOwnerTables(business);
    var newSelect = document.getElementById("owner-table-qr-select");
    if (newSelect) { newSelect.focus(); }
  });
}
