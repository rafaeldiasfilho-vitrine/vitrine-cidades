"use strict";
/* A presentation boundary for a local lab. Never grants a role. */
function localProfileMode(onApp) {
  try {
    /* A simulação local é parte da demonstração: fora dos hosts de apresentação ela não abre. */
    if (typeof isPresentationEnvironment !== "function" || typeof VITRINE_ENVIRONMENT === "undefined" ||
        !isPresentationEnvironment(location, VITRINE_ENVIRONMENT)) { return "blocked"; }
    const params = new URLSearchParams(location.search);
    const mode = localStorage.getItem("vitrine-server-mode");
    if ((mode !== null && mode !== "0") || location.hash.includes("?") || (!onApp && location.hash)) return "blocked";
    for (const store of [sessionStorage,localStorage]) {
      for (const name of ["vitrine-demo-login-v1","vitrine-server-lojista","vitrine-server-cliente","vitrine-perfil","vitrine-profile"]) {
        if (store.getItem(name) !== null) return "blocked";
      }
    }
    if (!location.search && !location.href.split("#")[0].includes("?")) return "demo";
    if (onApp || params.getAll("visitante").length !== 1 || !["","1"].includes(params.get("visitante"))) return "blocked";
    if (params.getAll("ref").length > 1 || Array.from(params.keys()).some(k=>k!=="visitante" && k!=="ref")) return "blocked";
    return "visitor";
  } catch (_) { return "blocked"; }
}
const localProfileInitialMode = localProfileMode(true);
function canShowLocalProfile() {
  return localProfileInitialMode === "demo" && localProfileMode(true) === "demo";
}
function hideLocalLabLinks() {
  if (!canShowLocalProfile()) document.querySelectorAll("#universal,#local-public").forEach(link=>link.remove());
}
for (const event of ["storage","pageshow","focus","hashchange","popstate"]) window.addEventListener(event, hideLocalLabLinks);
document.addEventListener("click",function(event){
  if (event.target.closest("#universal,#local-public") && !canShowLocalProfile()) {
    event.preventDefault();
    hideLocalLabLinks();
  }
},true);
