/* Generates the fictional sample documents of the RD Engenharia shop (cover + one sample page per service) into assets/samples/.
   Every file is an SVG with invented data, a "DOCUMENTO DE EXEMPLO / sem valor legal" stamp and the watermark "RD Engenharia – exemplo".
   The PGR files are hand-made and not touched here. Run: node tools/generate_rd_sample_documents.js */
const fs = require("fs");
const path = require("path");

const OUTPUT_DIRECTORY = path.join(__dirname, "..", "assets", "samples");
const FONT = 'font-family="Arial, Helvetica, sans-serif"';
const GREEN_DARK = "#0C2E1C";
const GREEN = "#18692F";
const LIME = "#9BE15D";

function escapeXmlText(text) {
  return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

const SAMPLE_DOCUMENTS = [
  {
    slug: "habite-se", serviceSlug: "regularizacao-habite-se", title: "Exemplo de regularização e habite-se",
    kicker: "ENGENHARIA CIVIL", big: "HABITE-SE", bigSize: 96, sub: ["Regularização de obra", "(projeto e documentos)"],
    blocks: [
      { type: "box", title: "IDENTIFICAÇÃO DO IMÓVEL", rows: [["Proprietário", "Pessoa Exemplo (nome inventado)"], ["Imóvel", "Rua Exemplo, 000 – Cidade Exemplo/SP"], ["Área do terreno", "250,00 m² (exemplo)"], ["Área construída", "120,00 m² (exemplo)"], ["Situação", "obra concluída, sem habite-se (exemplo)"]] },
      { type: "list", title: "DOCUMENTOS REUNIDOS (EXEMPLO)", mark: "☐", items: ["Escritura ou matrícula do imóvel", "Projeto da obra como foi construída", "Documento de responsabilidade técnica", "Certidões da prefeitura", "Fotos do imóvel"] },
      { type: "list", title: "ETAPAS (EXEMPLO)", mark: "•", items: ["1. Vistoria no imóvel", "2. Levantamento e projeto da situação real", "3. Protocolo na prefeitura", "4. Acompanhamento até a liberação"] },
    ],
  },
  {
    slug: "projeto", serviceSlug: "projetos", title: "Exemplo de projeto arquitetônico",
    kicker: "ENGENHARIA CIVIL", big: "PROJETO", bigSize: 120, sub: ["Arquitetônico, estrutural", "e complementares"],
    blocks: [
      { type: "box", title: "IDENTIFICAÇÃO", rows: [["Obra", "Casa residencial térrea (exemplo)"], ["Local", "Rua Exemplo, 000 – Cidade Exemplo/SP"], ["Terreno", "250,00 m² (exemplo)"], ["Cliente", "Pessoa Exemplo (nome inventado)"]] },
      { type: "plan", title: "PLANTA BAIXA ESQUEMÁTICA (EXEMPLO)", rooms: [["Sala", 0, 0, 3, 2], ["Cozinha", 3, 0, 2, 2], ["Quarto 1", 0, 2, 2, 2], ["Quarto 2", 2, 2, 2, 2], ["Banho", 4, 2, 1, 2]] },
      { type: "table", title: "PRANCHAS (EXEMPLO)", head: ["Prancha", "Conteúdo", "Escala"], rows: [["01", "Planta baixa", "1:50 (exemplo)"], ["02", "Cortes e fachadas", "1:50 (exemplo)"], ["03", "Cobertura e situação", "1:100 (exemplo)"]] },
    ],
  },
  {
    slug: "laudo", serviceSlug: "laudos-pericias", title: "Exemplo de laudo técnico",
    kicker: "ENGENHARIA CIVIL", big: "LAUDO", bigSize: 170, sub: ["Laudo técnico de vistoria", "e perícia"],
    blocks: [
      { type: "box", title: "IDENTIFICAÇÃO", rows: [["Solicitante", "Pessoa Exemplo (nome inventado)"], ["Imóvel", "Rua Exemplo, 000 – Cidade Exemplo/SP"], ["Objetivo", "avaliar fissuras na parede (exemplo)"], ["Vistoria", "00/00/0000 (exemplo)"]] },
      { type: "table", title: "CONSTATAÇÕES (EXEMPLO)", head: ["Item", "Situação", "Observação"], rows: [["Fissura na parede", "Estabilizada", "Sem avanço (exemplo)"], ["Umidade no teto", "Pontual", "Revisar calha (exemplo)"], ["Estrutura aparente", "Sem danos", "Sem indício (exemplo)"]] },
      { type: "list", title: "CONCLUSÃO (EXEMPLO)", mark: "•", items: ["Texto de exemplo: a conclusão real depende da vistoria.", "Fotos e medições ficam anexadas ao laudo.", "Recomendações separadas por prioridade."] },
    ],
  },
  {
    slug: "avcb", serviceSlug: "avcb-clcb", title: "Exemplo de AVCB / CLCB",
    kicker: "CORPO DE BOMBEIROS", big: "AVCB", bigSize: 190, sub: ["Auto de Vistoria do", "Corpo de Bombeiros"],
    blocks: [
      { type: "box", title: "IDENTIFICAÇÃO DO IMÓVEL", rows: [["Empresa", "Empresa Exemplo Ltda. (nome inventado)"], ["CNPJ", "00.000.000/0000-00 (fictício)"], ["Local", "Rua Exemplo, 000 – Cidade Exemplo/SP"], ["Uso", "comércio (exemplo)"], ["Área e pavimentos", "180 m², 1 pavimento (exemplo)"]] },
      { type: "table", title: "MEDIDAS DE SEGURANÇA (EXEMPLO)", head: ["Medida", "Situação", "Observação"], rows: [["Extintores", "Instalados", "2 unidades (exemplo)"], ["Saída de emergência", "Livre", "Sinalizada (exemplo)"], ["Iluminação de emergência", "Instalada", "Teste feito (exemplo)"]] },
      { type: "list", title: "ANTES DA VISTORIA (EXEMPLO)", mark: "☐", items: ["Conferir validade dos extintores", "Desobstruir saídas e corredores", "Reunir documentos do imóvel"] },
    ],
  },
  {
    slug: "pscip", serviceSlug: "pscip", title: "Exemplo de PSCIP",
    kicker: "CORPO DE BOMBEIROS", big: "PSCIP", bigSize: 170, sub: ["Projeto de Segurança Contra", "Incêndio e Pânico"],
    blocks: [
      { type: "box", title: "IDENTIFICAÇÃO", rows: [["Empresa", "Empresa Exemplo Ltda. (nome inventado)"], ["Local", "Rua Exemplo, 000 – Cidade Exemplo/SP"], ["Uso", "comércio (exemplo)"], ["Área", "180 m² (exemplo)"]] },
      { type: "plan", title: "PLANTA COM SÍMBOLOS (EXEMPLO)", rooms: [["Loja", 0, 0, 4, 3], ["Depósito", 4, 0, 1, 3]], marks: [["E", 1, 1], ["E", 4, 1], ["S", 0, 3], ["L", 2, 1]], legend: "E extintor · S saída · L luz de emergência" },
      { type: "table", title: "MEDIDAS PREVISTAS (EXEMPLO)", head: ["Medida", "Quantidade", "Local"], rows: [["Extintor", "2 (exemplo)", "Loja e depósito"], ["Saída sinalizada", "1 (exemplo)", "Frente"], ["Luz de emergência", "2 (exemplo)", "Corredor"]] },
    ],
  },
  {
    slug: "ltcat", serviceSlug: "ltcat-laudos", title: "Exemplo de LTCAT e PPP",
    kicker: "SEGURANÇA DO TRABALHO", big: "LTCAT", bigSize: 170, sub: ["Laudo das condições ambientais", "e PPP"],
    blocks: [
      { type: "box", title: "IDENTIFICAÇÃO", rows: [["Empresa", "Empresa Exemplo Ltda. (nome inventado)"], ["CNPJ", "00.000.000/0000-00 (fictício)"], ["Setor avaliado", "produção (exemplo)"], ["Avaliação", "00/00/0000 (exemplo)"]] },
      { type: "table", title: "AGENTES AVALIADOS (EXEMPLO)", head: ["Função", "Agente", "Resultado"], rows: [["Operador", "Ruído", "00 dB (exemplo)"], ["Auxiliar", "Poeira", "0,0 mg/m³ (exemplo)"], ["Limpeza", "Produto químico", "Sem exposição (exemplo)"]] },
      { type: "list", title: "O QUE O LAUDO ALIMENTA (EXEMPLO)", mark: "•", items: ["Dados para o PPP de cada trabalhador", "Histórico das condições do ambiente", "Base para as revisões do programa"] },
    ],
  },
  {
    slug: "treinamento", serviceSlug: "treinamentos-nr", title: "Exemplo de certificado de treinamento",
    kicker: "SEGURANÇA DO TRABALHO", big: "NR", bigSize: 190, sub: ["Certificado de treinamento", "(norma regulamentadora)"],
    blocks: [
      { type: "box", title: "CERTIFICADO DE TREINAMENTO", rows: [["Participante", "Pessoa Exemplo (nome inventado)"], ["Empresa", "Empresa Exemplo Ltda. (nome inventado)"], ["Treinamento", "norma e conteúdo (exemplo)"], ["Carga horária", "00 horas (exemplo)"], ["Data", "00/00/0000 (exemplo)"]] },
      { type: "list", title: "CONTEÚDO (EXEMPLO)", mark: "•", items: ["Parte teórica com a equipe", "Parte prática no local de trabalho", "Avaliação ao final", "Lista de presença anexada"] },
      { type: "list", title: "QUEM ASSINA (EXEMPLO)", mark: "•", items: ["Instrutor: Nome do instrutor (exemplo, sem assinatura)", "Responsável técnico: registro 000000/SP (fictício)"] },
    ],
  },
  {
    slug: "car", serviceSlug: "car", title: "Exemplo de CAR",
    kicker: "MEIO AMBIENTE", big: "CAR", bigSize: 190, sub: ["Cadastro Ambiental Rural"],
    blocks: [
      { type: "box", title: "IDENTIFICAÇÃO DO IMÓVEL", rows: [["Imóvel", "Sítio Exemplo (nome inventado)"], ["Município", "Cidade Exemplo/SP"], ["Proprietário", "Pessoa Exemplo (nome inventado)"], ["Área total", "00,0 ha (exemplo)"], ["Recibo", "000-EXEMPLO (fictício)"]] },
      { type: "table", title: "USO DO SOLO (EXEMPLO)", head: ["Classe", "Área", "Observação"], rows: [["Área consolidada", "00,0 ha", "Lavoura (exemplo)"], ["Reserva legal", "00,0 ha", "Proposta (exemplo)"], ["Preservação permanente", "00,0 ha", "Córrego (exemplo)"]] },
      { type: "polygon", title: "CONTORNO DO IMÓVEL (ESQUEMA DE EXEMPLO)" },
    ],
  },
  {
    slug: "georreferenciamento", serviceSlug: "georreferenciamento", title: "Exemplo de georreferenciamento",
    kicker: "TOPOGRAFIA", big: "GEO", bigSize: 190, sub: ["Georreferenciamento", "de imóvel rural"],
    blocks: [
      { type: "box", title: "IDENTIFICAÇÃO DO IMÓVEL", rows: [["Imóvel", "Sítio Exemplo (nome inventado)"], ["Município", "Cidade Exemplo/SP"], ["Área", "00,0 ha (exemplo)"], ["Finalidade", "venda ou divisão (exemplo)"]] },
      { type: "polygon", title: "PERÍMETRO COM VÉRTICES (ESQUEMA DE EXEMPLO)", labels: true },
      { type: "table", title: "MEMORIAL DESCRITIVO (TRECHO DE EXEMPLO)", head: ["Vértice", "Leste", "Norte"], rows: [["V1", "000000,00 (exemplo)", "0000000,00 (exemplo)"], ["V2", "000000,00 (exemplo)", "0000000,00 (exemplo)"], ["V3", "000000,00 (exemplo)", "0000000,00 (exemplo)"]] },
    ],
  },
  {
    slug: "licenciamento", serviceSlug: "licenciamento-ambiental", title: "Exemplo de licenciamento ambiental",
    kicker: "MEIO AMBIENTE", big: "LICENÇA", bigSize: 120, sub: ["Licenciamento ambiental", "e outorga"],
    blocks: [
      { type: "box", title: "IDENTIFICAÇÃO DA ATIVIDADE", rows: [["Empresa", "Empresa Exemplo Ltda. (nome inventado)"], ["Atividade", "descrição da atividade (exemplo)"], ["Local", "Rua Exemplo, 000 – Cidade Exemplo/SP"], ["Pedido", "licença de operação (exemplo)"]] },
      { type: "list", title: "DOCUMENTOS DO PEDIDO (EXEMPLO)", mark: "☐", items: ["Documentos da empresa e do imóvel", "Descrição do processo e dos resíduos", "Plantas e croquis do local", "Estudos exigidos para o caso"] },
      { type: "list", title: "ACOMPANHAMENTO (EXEMPLO)", mark: "•", items: ["Protocolo no órgão ambiental", "Resposta a pedidos de complemento", "Condicionantes explicadas ao cliente"] },
    ],
  },
];

function buildWatermarkSvg(centerY, bigSize, smallSize, fill, opacity) {
  return '  <g transform="rotate(-32 397 ' + centerY + ')" ' + FONT + ' font-weight="800" text-anchor="middle" fill="' + fill + '" opacity="' + opacity + '">\n' +
    '    <text x="397" y="' + (centerY - 20) + '" font-size="' + bigSize + '">EXEMPLO</text>\n' +
    '    <text x="397" y="' + (centerY + 70) + '" font-size="' + smallSize + '">RD Engenharia – exemplo</text>\n  </g>\n';
}

function buildCoverSvg(document) {
  const grid = [];
  for (let line = 40; line <= 720; line += 40) { grid.push("M0 " + line + "H794"); }
  const verticalGrid = [];
  for (let line = 40; line <= 760; line += 40) { verticalGrid.push("M" + line + " 0V760"); }
  const subLines = document.sub.map(function (line, lineIndex) {
    return '  <text x="64" y="' + (396 + lineIndex * 44) + '" ' + FONT + ' font-size="32" fill="#E7F1E3">' + escapeXmlText(line) + "</text>\n";
  }).join("");
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 794 1123" width="794" height="1123" role="img" aria-labelledby="t d">\n' +
    '  <title id="t">Exemplo ilustrativo da capa: ' + escapeXmlText(document.title.replace(/^Exemplo de /, "")) + '</title>\n' +
    '  <desc id="d">Capa de exemplo com dados inventados, sem valor legal. Marca d\'água: RD Engenharia – exemplo.</desc>\n' +
    '  <rect width="794" height="1123" fill="#FFFFFF"/>\n  <rect width="794" height="760" fill="' + GREEN_DARK + '"/>\n' +
    '  <g stroke="' + LIME + '" stroke-opacity="0.10" stroke-width="1">\n    <path d="' + grid.join("") + '"/>\n    <path d="' + verticalGrid.join("") + '"/>\n  </g>\n' +
    '  <rect x="0" y="760" width="794" height="14" fill="' + LIME + '"/>\n' +
    '  <text x="64" y="120" ' + FONT + ' font-size="20" font-weight="700" fill="' + LIME + '" letter-spacing="5">' + escapeXmlText(document.kicker) + "</text>\n" +
    '  <text x="64" y="330" ' + FONT + ' font-size="' + document.bigSize + '" font-weight="800" fill="#FFFFFF">' + escapeXmlText(document.big) + "</text>\n" +
    subLines +
    '  <rect x="64" y="500" width="140" height="6" fill="' + LIME + '"/>\n' +
    '  <text x="64" y="572" ' + FONT + ' font-size="30" font-weight="700" fill="#FFFFFF">Empresa Exemplo Ltda.</text>\n' +
    '  <text x="64" y="612" ' + FONT + ' font-size="22" fill="#E7F1E3">Rua Exemplo, 000 – Cidade Exemplo/SP</text>\n' +
    '  <rect x="470" y="640" width="260" height="84" rx="10" fill="none" stroke="' + LIME + '" stroke-width="3"/>\n' +
    '  <text x="600" y="676" ' + FONT + ' font-size="17" font-weight="800" fill="#FFFFFF" text-anchor="middle">DOCUMENTO DE EXEMPLO</text>\n' +
    '  <text x="600" y="706" ' + FONT + ' font-size="17" fill="#E7F1E3" text-anchor="middle">sem valor legal</text>\n' +
    '  <g ' + FONT + ' fill="#151515">\n    <text x="64" y="840" font-size="18" fill="#55585B">Data de elaboração</text>\n    <text x="64" y="874" font-size="24" font-weight="700">00/00/0000 (exemplo)</text>\n' +
    '    <text x="64" y="940" font-size="18" fill="#55585B">Responsável técnico</text>\n    <text x="64" y="974" font-size="24" font-weight="700">Nome do profissional (exemplo)</text>\n' +
    '    <text x="64" y="1008" font-size="18" fill="#55585B">Registro profissional: 000000/SP (fictício)</text>\n  </g>\n' +
    '  <text x="730" y="1076" ' + FONT + ' font-size="16" fill="#55585B" text-anchor="end">Todos os dados desta capa foram inventados.</text>\n' +
    buildWatermarkSvg(560, 120, 54, "#FFFFFF", "0.14") + "</svg>\n";
}

function buildBlockSvg(block, startY) {
  const sectionTitle = '  <text x="48" y="' + startY + '" ' + FONT + ' font-size="13" font-weight="700" fill="' + GREEN + '" letter-spacing="2">' + escapeXmlText(block.title) + "</text>\n";
  if (block.type === "box") {
    const height = 24 + block.rows.length * 26;
    const rows = block.rows.map(function (row, rowIndex) {
      return '    <text x="68" y="' + (startY + 34 + rowIndex * 26) + '"><tspan font-weight="700">' + escapeXmlText(row[0]) + ":</tspan> " + escapeXmlText(row[1]) + "</text>\n";
    }).join("");
    return { svg: sectionTitle + '  <rect x="48" y="' + (startY + 12) + '" width="698" height="' + height + '" rx="8" fill="#F6F6F4" stroke="#E2E2DE"/>\n  <g ' + FONT + ' font-size="15" fill="#151515">\n' + rows + "  </g>\n", height: height + 56 };
  }
  if (block.type === "list") {
    const lines = block.items.map(function (item, itemIndex) {
      return '    <text x="48" y="' + (startY + 34 + itemIndex * 28) + '">' + block.mark + " " + escapeXmlText(item) + "</text>\n";
    }).join("");
    return { svg: sectionTitle + "  <g " + FONT + ' font-size="15" fill="#151515">\n' + lines + "  </g>\n", height: block.items.length * 28 + 56 };
  }
  if (block.type === "table") {
    const columnX = [64, 260, 470];
    const head = block.head.map(function (cell, cellIndex) { return '<text x="' + columnX[cellIndex] + '" y="' + (startY + 36) + '">' + escapeXmlText(cell) + "</text>"; }).join("");
    const body = block.rows.map(function (row, rowIndex) {
      const rowTop = startY + 48 + rowIndex * 40;
      return (rowIndex % 2 === 0 ? '    <rect x="48" y="' + rowTop + '" width="698" height="40" fill="#F6F6F4"/>\n' : "") +
        row.map(function (cell, cellIndex) { return '    <text x="' + columnX[cellIndex] + '" y="' + (rowTop + 26) + '">' + escapeXmlText(cell) + "</text>\n"; }).join("");
    }).join("");
    const bodyHeight = block.rows.length * 40;
    return { svg: sectionTitle + '  <rect x="48" y="' + (startY + 12) + '" width="698" height="36" fill="' + GREEN + '"/>\n  <g ' + FONT + ' font-size="14" font-weight="700" fill="#FFFFFF">' + head + "</g>\n" +
      "  <g " + FONT + ' font-size="14" fill="#151515">\n' + body + "  </g>\n" + '  <rect x="48" y="' + (startY + 48) + '" width="698" height="' + bodyHeight + '" fill="none" stroke="#E2E2DE"/>\n', height: bodyHeight + 48 + 44 };
  }
  if (block.type === "plan") {
    const unit = 56;
    const originX = 90;
    const originY = startY + 34;
    const rooms = block.rooms.map(function (room) {
      return '    <rect x="' + (originX + room[1] * unit * 1.6) + '" y="' + (originY + room[2] * unit) + '" width="' + room[3] * unit * 1.6 + '" height="' + room[4] * unit + '"/>\n' +
        '    <text x="' + (originX + room[1] * unit * 1.6 + 8) + '" y="' + (originY + room[2] * unit + 20) + '" stroke="none" font-size="12" fill="#55585B">' + escapeXmlText(room[0]) + "</text>\n";
    }).join("");
    const marks = (block.marks || []).map(function (mark) {
      const markX = originX + mark[1] * unit * 1.6 + 40;
      const markY = originY + mark[2] * unit + 36;
      return '    <circle cx="' + markX + '" cy="' + markY + '" r="11" fill="#B3261E" stroke="none"/><text x="' + markX + '" y="' + (markY + 4) + '" stroke="none" font-size="12" font-weight="700" fill="#FFFFFF" text-anchor="middle">' + mark[0] + "</text>\n";
    }).join("");
    const planHeight = 4 * unit + 24;
    return { svg: sectionTitle + '  <rect x="48" y="' + (startY + 12) + '" width="698" height="' + planHeight + '" rx="8" fill="#FFFFFF" stroke="#E2E2DE"/>\n  <g ' + FONT + ' fill="none" stroke="#151515" stroke-width="2">\n' + rooms + marks + "  </g>\n" +
      (block.legend ? '  <text x="740" y="' + (startY + planHeight) + '" ' + FONT + ' font-size="12" fill="#55585B" text-anchor="end">' + escapeXmlText(block.legend) + "</text>\n" : ""), height: planHeight + 44 };
  }
  const points = [[120, 40], [330, 24], [440, 90], [360, 190], [150, 200]];
  const polygonPoints = points.map(function (point) { return point[0] + "," + (startY + 14 + point[1] + 12); }).join(" ");
  const vertexLabels = block.labels ? points.map(function (point, pointIndex) {
    return '    <circle cx="' + point[0] + '" cy="' + (startY + 26 + point[1]) + '" r="5" fill="' + GREEN + '"/><text x="' + (point[0] + 10) + '" y="' + (startY + 22 + point[1]) + '" font-size="13" font-weight="700">V' + (pointIndex + 1) + "</text>\n";
  }).join("") : "";
  return { svg: sectionTitle + '  <rect x="48" y="' + (startY + 12) + '" width="698" height="236" rx="8" fill="#FFFFFF" stroke="#E2E2DE"/>\n  <polygon points="' + polygonPoints + '" fill="#E7F1E3" stroke="' + GREEN + '" stroke-width="2"/>\n' +
    "  <g " + FONT + ' fill="#151515">\n' + vertexLabels + '    <text x="520" y="' + (startY + 60) + '" font-size="13" fill="#55585B">Desenho sem escala.</text>\n    <text x="520" y="' + (startY + 82) + '" font-size="13" fill="#55585B">Formato inventado.</text>\n  </g>\n', height: 236 + 44 };
}

function buildPageSvg(document) {
  let cursorY = 212;
  const blocks = document.blocks.map(function (block) {
    const built = buildBlockSvg(block, cursorY);
    cursorY += built.height;
    return built.svg;
  }).join("\n");
  if (cursorY > 1000) { throw new Error("Sample page overflows: " + document.slug + " ends at " + cursorY); }
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 794 1123" width="794" height="1123" role="img" aria-labelledby="t d">\n' +
    '  <title id="t">' + escapeXmlText(document.title) + " (exemplo ilustrativo)</title>\n" +
    '  <desc id="d">Folha de exemplo com dados inventados, sem valor legal. Marca d\'água: RD Engenharia – exemplo.</desc>\n' +
    '  <rect width="794" height="1123" fill="#FFFFFF"/>\n  <rect x="0" y="0" width="794" height="150" fill="' + GREEN_DARK + '"/>\n  <rect x="0" y="150" width="794" height="8" fill="' + LIME + '"/>\n' +
    '  <text x="48" y="64" ' + FONT + ' font-size="15" font-weight="700" fill="' + LIME + '" letter-spacing="3">' + escapeXmlText(document.kicker) + "</text>\n" +
    '  <text x="48" y="104" ' + FONT + ' font-size="34" font-weight="800" fill="#FFFFFF">' + escapeXmlText(document.big === "HABITE-SE" ? "HABITE-SE" : document.big) + "</text>\n" +
    '  <text x="48" y="132" ' + FONT + ' font-size="17" fill="#E7F1E3">' + escapeXmlText(document.sub.join(" ")) + "</text>\n" +
    '  <rect x="560" y="40" width="190" height="70" rx="8" fill="none" stroke="' + LIME + '" stroke-width="2"/>\n' +
    '  <text x="655" y="68" ' + FONT + ' font-size="13" font-weight="700" fill="#FFFFFF" text-anchor="middle">DOCUMENTO DE EXEMPLO</text>\n' +
    '  <text x="655" y="90" ' + FONT + ' font-size="12" fill="#E7F1E3" text-anchor="middle">sem valor legal</text>\n\n' +
    blocks + "\n" +
    '  <line x1="48" y1="1012" x2="360" y2="1012" stroke="#151515"/>\n' +
    '  <text x="48" y="1034" ' + FONT + ' font-size="13" fill="#55585B">Responsável técnico (exemplo, sem assinatura)</text>\n' +
    '  <text x="48" y="1054" ' + FONT + ' font-size="13" fill="#55585B">Registro profissional: 000000/SP (fictício)</text>\n' +
    '  <text x="746" y="1054" ' + FONT + ' font-size="12" fill="#55585B" text-anchor="end">Todos os dados desta folha foram inventados.</text>\n\n' +
    buildWatermarkSvg(580, 82, 46, "#B3261E", "0.16") + "</svg>\n";
}

function buildSampleDocumentEntries() {
  return SAMPLE_DOCUMENTS.map(function (document) {
    return { title: document.title, caption: "Exemplo ilustrativo: empresa, nomes e números inventados. Não é um documento real e não tem valor legal.",
      src: "assets/samples/rd-" + document.slug + "-exemplo.svg", coverSrc: "assets/samples/rd-" + document.slug + "-capa-exemplo.svg", serviceSlug: document.serviceSlug, isExample: true };
  });
}

if (require.main === module) {
  SAMPLE_DOCUMENTS.forEach(function (document) {
    fs.writeFileSync(path.join(OUTPUT_DIRECTORY, "rd-" + document.slug + "-capa-exemplo.svg"), buildCoverSvg(document));
    fs.writeFileSync(path.join(OUTPUT_DIRECTORY, "rd-" + document.slug + "-exemplo.svg"), buildPageSvg(document));
  });
  console.log(JSON.stringify(buildSampleDocumentEntries(), null, 2));
}

module.exports = { SAMPLE_DOCUMENTS: SAMPLE_DOCUMENTS, buildCoverSvg: buildCoverSvg, buildPageSvg: buildPageSvg, buildSampleDocumentEntries: buildSampleDocumentEntries };
