"use strict";
/* O banco só existe nos hosts listados em data/environment_config.js. Fora deles, a configuração do servidor é
   retirada antes de qualquer tela: "?servidor=1" e a marca guardada no aparelho não ligam nada. Carregado logo
   depois de data/server_config.js, sem mexer nos arquivos de envio. Não é segurança do banco: isso é o RLS. */
function isServerAllowedOn(pageLocation, environment) {
  if (!pageLocation || !environment || !Array.isArray(environment.serverHosts)) { return false; }
  var host = pageLocation.protocol === "file:" ? "file:" : String(pageLocation.hostname || "").toLowerCase();
  return host !== "" && environment.serverHosts.indexOf(host) !== -1;
}

if (typeof window !== "undefined" &&
    !isServerAllowedOn(window.location, typeof VITRINE_ENVIRONMENT !== "undefined" ? VITRINE_ENVIRONMENT : null)) {
  VITRINE_SERVER_CONFIG = undefined;
}

if (typeof module !== "undefined" && module.exports) { module.exports = { isServerAllowedOn: isServerAllowedOn }; }
