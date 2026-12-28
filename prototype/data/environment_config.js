"use strict";
/* Configuração do ambiente onde o app está publicado. É parte do deploy, nunca do endereço que a pessoa digita.
   presentationHosts: nomes de host (exatos, sem curinga) em que a demonstração completa pode abrir.
   Fechado por padrão: com a lista vazia, nenhum endereço abre a demonstração, nem pré-visualização genérica.
   Para ver a demonstração no computador, sem publicar nada: node tools/presentation_copy.js
   serverHosts: hosts em que o app pode falar com o banco (o "?servidor=1" de teste só vale neles). Também fechado.
   Para o teste com servidor num endereço, ele precisa entrar aqui, por uma mudança revisada no repositório. */
var VITRINE_ENVIRONMENT = { presentationHosts: [], serverHosts: [] };

if (typeof module !== "undefined" && module.exports) { module.exports = { VITRINE_ENVIRONMENT: VITRINE_ENVIRONMENT }; }
