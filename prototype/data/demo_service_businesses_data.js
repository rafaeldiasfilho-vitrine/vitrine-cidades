"use strict";
/* Fictional service shops for the demo (Especificação Mestra v1.1, seção 4.5: "Serviços e beleza"). No menu, no bag: the page
   lists services with a starting price or "sob orçamento", and the resident asks for a time by WhatsApp.
   serviceSections marks a business as a service shop. Phone and WhatsApp numbers are fake.
   serviceRequestKind says what the resident asks for: "appointment" (salão: pedir horário, the default) or "quote"
   (oficina: pedir orçamento, with what the vehicle has; never a promised price or deadline). workPhotos are the shop's
   photos of finished jobs, shown only when the owner authorized them (spec v1.1, 4.5: "Fotos de trabalhos, quando
   autorizadas"); in the demo they are drawings, not photos of real cars. */

var DEMO_SERVICE_BUSINESSES = [
  {
    businessSlug: "studio-da-bia-demo",
    verificationStatus: "not_claimed",
    merchantPlan: "free",
    businessName: "Studio da Bia",
    categorySlug: "beleza",
    shortDescription: "Corte, cor e unhas, com hora marcada",
    coverEmoji: "💇",
    coverGradient: ["#EADFF2", "#CDB6E2"],
    facadePaint: "bandeira",
    storeBrand: { theme: "simples", kicker: "Salão de beleza", wordmark: "Studio da Bia", tagline: "Corte, cor e unhas" },
    whatsappNumber: "5517990000021",
    storeFacts: { sinceYear: 2019, ownerConsented: true, ownerName: "Bia", ownerRole: "cabeleireira e manicure", hasGoogleReviews: false },
    addressLine: "Rua Rui Barbosa, 128 (fictício)",
    phoneLine: "(17) 3500-0021 (fictício)",
    serviceArea: "Atende no salão. Unhas também em domicílio na cidade, a combinar.",
    paymentMethods: ["Pix", "Dinheiro", "Cartão na loja"],
    deliveryAvailable: false,
    pickupAvailable: false,
    deliveryFeeCents: 0,
    avgPrepMinutes: 0,
    isHighlighted: true,
    weeklyHours: {
      sun: [], mon: [], tue: [["09:00", "18:00"]], wed: [["09:00", "18:00"]],
      thu: [["09:00", "19:00"]], fri: [["09:00", "19:00"]], sat: [["08:00", "16:00"]]
    },
    serviceSections: [
      { sectionName: "Cabelo", services: [
        { serviceSlug: "corte-feminino", serviceName: "Corte feminino", serviceDescription: "Lavagem, corte e secagem", startingPriceCents: 6000, durationMinutes: 60 },
        { serviceSlug: "corte-masculino", serviceName: "Corte masculino", serviceDescription: "Máquina e tesoura, com acabamento", startingPriceCents: 3500, durationMinutes: 40 },
        { serviceSlug: "coloracao", serviceName: "Coloração", serviceDescription: "O valor depende do comprimento e da cor; a Bia avalia antes", startingPriceCents: null, durationMinutes: 150 }
      ] },
      { sectionName: "Unhas", services: [
        { serviceSlug: "manicure", serviceName: "Manicure", serviceDescription: "Mãos, com esmaltação", startingPriceCents: 3000, durationMinutes: 45 },
        { serviceSlug: "pedicure", serviceName: "Pedicure", serviceDescription: "Pés, com esmaltação", startingPriceCents: 3500, durationMinutes: 50 },
        { serviceSlug: "unha-em-gel", serviceName: "Unha em gel", serviceDescription: "Aplicação ou manutenção, em domicílio também", startingPriceCents: null }
      ] }
    ]
  },
  {
    businessSlug: "mecanica-do-toninho-demo",
    verificationStatus: "not_claimed",
    merchantPlan: "free",
    businessName: "Mecânica do Toninho",
    categorySlug: "oficinas",
    shortDescription: "Carro e moto: freio, suspensão, óleo e elétrica",
    coverEmoji: "🔧",
    coverGradient: ["#E3E8EE", "#B9C4D0"],
    facadePaint: "bandeira",
    storeBrand: { theme: "simples", kicker: "Oficina mecânica", wordmark: "Mecânica do Toninho", tagline: "Carro e moto, com orçamento antes" },
    whatsappNumber: "5517990000031",
    storeFacts: { sinceYear: 2008, ownerConsented: true, ownerName: "Toninho", ownerRole: "mecânico", hasGoogleReviews: false },
    addressLine: "Av. Fernando Costa, 455 (fictício)",
    phoneLine: "(17) 3500-0031 (fictício)",
    serviceArea: "Atende na oficina. Socorro dentro da cidade, a combinar.",
    paymentMethods: ["Pix", "Dinheiro", "Cartão na loja"],
    deliveryAvailable: false,
    pickupAvailable: false,
    deliveryFeeCents: 0,
    avgPrepMinutes: 0,
    isHighlighted: false,
    serviceRequestKind: "quote",
    specialties: ["Freios", "Suspensão", "Troca de óleo", "Elétrica", "Injeção eletrônica", "Motos"],
    quoteItemLabel: "Veículo",
    quoteItemPlaceholder: "Ex.: Gol 2012, CG 160",
    quoteInstructions: "Diga o modelo e o ano, e o que está acontecendo. Se puder, mande depois uma foto ou um vídeo do barulho pelo WhatsApp.",
    weeklyHours: {
      sun: [], mon: [["07:30", "11:30"], ["13:00", "18:00"]], tue: [["07:30", "11:30"], ["13:00", "18:00"]],
      wed: [["07:30", "11:30"], ["13:00", "18:00"]], thu: [["07:30", "11:30"], ["13:00", "18:00"]],
      fri: [["07:30", "11:30"], ["13:00", "18:00"]], sat: [["07:30", "12:00"]]
    },
    serviceSections: [
      { sectionName: "Mais pedidos", services: [
        { serviceSlug: "avaliacao", serviceName: "Avaliação", serviceDescription: "Não sabe o que é? Conte o que está acontecendo e o Toninho diz se precisa trazer o carro", startingPriceCents: null },
        { serviceSlug: "troca-de-oleo", serviceName: "Troca de óleo e filtro", serviceDescription: "O valor muda com o óleo indicado para o seu motor", startingPriceCents: 15000 },
        { serviceSlug: "pastilhas-de-freio", serviceName: "Pastilhas de freio", serviceDescription: "Par dianteiro; discos só se precisar, com aviso antes", startingPriceCents: 12000 }
      ] },
      { sectionName: "Reparos", services: [
        { serviceSlug: "suspensao", serviceName: "Suspensão", serviceDescription: "Amortecedor, bandeja, barulho em lombada", startingPriceCents: null },
        { serviceSlug: "eletrica", serviceName: "Parte elétrica", serviceDescription: "Bateria, alternador, luz no painel", startingPriceCents: null },
        { serviceSlug: "revisao-moto", serviceName: "Revisão de moto", serviceDescription: "Óleo, relação, freios e regulagem", startingPriceCents: 9000 }
      ] }
    ],
    workPhotos: [
      { photoSlug: "freio", src: "assets/work-photos/freio.svg", caption: "Troca de pastilhas e discos de freio", ownerAuthorized: true },
      { photoSlug: "suspensao", src: "assets/work-photos/suspensao.svg", caption: "Amortecedores novos na dianteira", ownerAuthorized: true },
      { photoSlug: "oleo", src: "assets/work-photos/oleo.svg", caption: "Troca de óleo e filtro", ownerAuthorized: true },
      { photoSlug: "moto", src: "assets/work-photos/moto.svg", caption: "Relação nova em moto 160", ownerAuthorized: true },
      { photoSlug: "cliente-sem-ok", src: "assets/work-photos/eletrica.svg", caption: "Luz da injeção no painel", ownerAuthorized: false }
    ]
  },
  {
    /* Real business, added as a test at the owner's request (Rafael, 14/12/2026). Data taken from the company site
       (rdibiraengenharia.com.br) and its Instagram; work photos are the anonymized project covers already published
       there. No prices and no fixed deadlines, as on the company site: every service is "sob orçamento". */
    businessSlug: "rd-engenharia",
    verificationStatus: "claimed",
    merchantPlan: "free",
    businessName: "RD Engenharia",
    categorySlug: "engenharia",
    shortDescription: "Regularização de imóvel, AVCB e CLCB, laudos de segurança do trabalho, CAR e topografia",
    coverEmoji: "📐",
    coverGradient: ["#18692F", "#0C2E1C"],
    facadePaint: "bandeira",
    storeBrand: { theme: "engenharia", logoImage: "assets/brand/rd-engenharia-logo.webp", kicker: "Engenharia, segurança e meio ambiente", wordmark: "RD Engenharia", tagline: "Regularize seu imóvel em Ibirá e região", mark: "RD" },
    whatsappNumber: "5517997211208",
    storeFacts: { sinceYear: 2017, ownerConsented: true, ownerName: "Rafael Antonio Dias", ownerRole: "engenheiro, CREA-SP 5071022821", hasGoogleReviews: true },
    addressLine: "Rua José Alves de Mello, 770, Centro",
    phoneLine: "(17) 99721-1208 (WhatsApp)",
    serviceArea: "Atende em Ibirá e região. A visita ao local é combinada pelo WhatsApp.",
    socialLinks: {
      facebook: "https://www.facebook.com/people/RD-Engenharia/61596747748334/",
      instagram: "https://www.instagram.com/rd_engenhariaibira/",
      site: "https://rdibiraengenharia.com.br"
    },
    realWhatsappAuthorized: true, /* real shop: the request opens its own WhatsApp (owner's OK, 14/12) */
    googleReviews: {
      ratingText: "5,0 no Google · 9 avaliações",
      checkedOn: "09/11/2026",
      linkUrl: "https://www.google.com/maps/place/RD+Engenharia+Seguran%C3%A7a+e+Meio+Ambiente/@-21.0824485,-49.2433844,1046m/data=!3m2!1e3!4b1!4m6!3m5!1s0x94bc3184084c66fb:0x9998e55c89839066!8m2!3d-21.0824485!4d-49.2433844!16s%2Fg%2F11fky31jy7",
      /* Texts exactly as on Google, first name only, customers only (same rule as the company site; reviews written by the team stay out). */
      reviews: [
        { name: "Rafael", text: "Excelente engenheiro. Experiência em várias áreas. Sempre me auxilia em questões de segurança do trabalho.", isFromCustomer: true, stars: 5 },
        { name: "Loara", text: "Ótima empresa!", isFromCustomer: true, stars: 5 },
        { name: "Manoel", text: "Super indico,profissional, ótimo atendimento...", isFromCustomer: true, stars: 5 }
      ]
    },
    paymentMethods: ["A combinar no orçamento"],
    deliveryAvailable: false,
    pickupAvailable: false,
    deliveryFeeCents: 0,
    avgPrepMinutes: 0,
    isHighlighted: false,
    serviceRequestKind: "quote",
    specialties: ["Regularização de obra", "Habite-se", "AVCB e CLCB", "PGR e laudos", "CAR", "Georreferenciamento", "Topografia"],
    quoteItemLabel: "Imóvel ou empresa",
    quoteItemPlaceholder: "Ex.: casa de 120 m², comércio, sítio",
    quoteWording: {
      specialtiesHeading: "O que a RD Engenharia faz",
      problemLabel: "O que você precisa",
      problemPlaceholder: "Ex.: construí uma varanda e preciso regularizar",
      whenLabel: "Melhor dia para a visita",
      whenPlaceholder: "Ex.: terça de manhã",
      whenMessageLabel: "Melhor dia para a visita"
    },
    quoteInstructions: "Conte o que você precisa e em que cidade fica. Se tiver, mande depois a matrícula ou fotos pelo WhatsApp. A equipe confirma cada caso antes do orçamento.",
    weeklyHours: {
      sun: [], mon: [["07:00", "17:00"]], tue: [["07:00", "17:00"]], wed: [["07:00", "17:00"]],
      thu: [["07:00", "17:00"]], fri: [["07:00", "17:00"]], sat: []
    },
    serviceSections: [
      { sectionName: "Engenharia civil e regularização", services: [
        { serviceSlug: "regularizacao-habite-se", serviceName: "Regularização de obra e habite-se", serviceDescription: "Para quem construiu sem projeto aprovado ou vai vender ou financiar o imóvel", startingPriceCents: null },
        { serviceSlug: "projetos", serviceName: "Projetos arquitetônicos, estruturais e complementares", serviceDescription: "Para construir ou reformar, com ART", startingPriceCents: null },
        { serviceSlug: "laudos-pericias", serviceName: "Laudos, perícias e inspeção predial", serviceDescription: "Trincas, infiltrações e a situação do imóvel por escrito", startingPriceCents: null }
      ] },
      { sectionName: "Corpo de Bombeiros", services: [
        { serviceSlug: "avcb-clcb", serviceName: "AVCB ou CLCB", serviceDescription: "Com área, altura e uso do imóvel, a equipe diz qual licença é exigida", startingPriceCents: null },
        { serviceSlug: "pscip", serviceName: "Projeto de incêndio (PSCIP)", serviceDescription: "Projeto, protocolo e acompanhamento até a vistoria", startingPriceCents: null }
      ] },
      { sectionName: "Segurança do trabalho", services: [
        { serviceSlug: "pgr", serviceName: "PGR e integração com o PCMSO", serviceDescription: "Para empresas com empregados, de qualquer porte", startingPriceCents: null },
        { serviceSlug: "ltcat-laudos", serviceName: "LTCAT, PPP e laudos de insalubridade e periculosidade", serviceDescription: "Laudos assinados por profissional habilitado", startingPriceCents: null },
        { serviceSlug: "treinamentos-nr", serviceName: "Treinamentos de NRs", serviceDescription: "Para a equipe da sua empresa", startingPriceCents: null }
      ] },
      { sectionName: "Meio ambiente e imóvel rural", services: [
        { serviceSlug: "car", serviceName: "CAR (Cadastro Ambiental Rural)", serviceDescription: "Cadastro ou retificação do imóvel rural", startingPriceCents: null },
        { serviceSlug: "georreferenciamento", serviceName: "Georreferenciamento e topografia", serviceDescription: "Medição da área com equipamento de precisão", startingPriceCents: null },
        { serviceSlug: "licenciamento-ambiental", serviceName: "Licenciamento ambiental e outorga", serviceDescription: "Conforme o caso, no órgão responsável", startingPriceCents: null }
      ] }
    ],
    workPhotos: [
      { photoSlug: "residencia-terrea", src: "assets/work-photos/rd-engenharia/residencia-terrea.jpg", caption: "Projeto de residência térrea, 105 m²", ownerAuthorized: true, isDemoDrawing: false },
      { photoSlug: "residencia-compacta", src: "assets/work-photos/rd-engenharia/residencia-compacta.jpg", caption: "Projeto de casa térrea compacta", ownerAuthorized: true, isDemoDrawing: false },
      { photoSlug: "regularizacao-residencial", src: "assets/work-photos/rd-engenharia/regularizacao-residencial.jpg", caption: "Regularização de casa com varandas", ownerAuthorized: true, isDemoDrawing: false },
      { photoSlug: "regularizacao-salao", src: "assets/work-photos/rd-engenharia/regularizacao-salao-comercial.jpg", caption: "Regularização de salão comercial", ownerAuthorized: true, isDemoDrawing: false }
    ]
  }
];

if (typeof module !== "undefined" && module.exports) { module.exports = { DEMO_SERVICE_BUSINESSES: DEMO_SERVICE_BUSINESSES }; }
