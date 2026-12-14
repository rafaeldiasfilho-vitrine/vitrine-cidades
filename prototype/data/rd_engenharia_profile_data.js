"use strict";
/* Content of the RD Engenharia shop (real company, test shop, 14/12/2026): texts copied from the company site
   (rdibiraengenharia.com.br: areas, FAQ, guides, steps, expiry reminder, "O que preciso?"), with no price and no fixed deadline.
   The shop gets it as business.profile. Edit the company site first, then copy here. Photo of the technical lead: none yet (photo: null). */

var RD_ENGENHARIA_PROFILE = {
  "areas": {
    "seguranca-do-trabalho": {
      "label": "Segurança do Trabalho",
      "deliverable": "Programas e laudos assinados por profissional habilitado, prontos para uma fiscalização.",
      "who": "Empresas com empregados, de qualquer porte.",
      "steps": [
        {
          "t": "Conversa no WhatsApp",
          "d": "Você conta o ramo da empresa e quantos funcionários tem."
        },
        {
          "t": "Visita ao local",
          "d": "Olhamos os ambientes, as máquinas e as tarefas de cada função."
        },
        {
          "t": "Elaboração",
          "d": "Preparamos o programa ou o laudo com base no que foi visto."
        },
        {
          "t": "Entrega e acompanhamento",
          "d": "Entregamos os documentos e avisamos antes de vencerem."
        }
      ],
      "documents": [
        "CNPJ e razão social da empresa",
        "Número de funcionários e suas funções",
        "Descrição das atividades e do local de trabalho",
        "Documentos anteriores, se existirem (PGR, PCMSO, LTCAT, laudos)",
        "Fotos do ambiente e dos equipamentos, se possível"
      ],
      "faq": [
        {
          "q": "Minha empresa pequena também precisa de PGR?",
          "a": "Em regra, sim, quando há empregados. A NR-1 prevê tratamento simplificado para microempresas e empresas de pequeno porte de menor risco, mas a análise depende da atividade. Avaliamos o seu caso e indicamos o que é necessário."
        },
        {
          "q": "O PGR substitui o PPRA?",
          "a": "Sim. Desde a atualização da NR-1, o PGR passou a ocupar o lugar do PPRA e reúne o gerenciamento dos riscos ocupacionais da empresa."
        },
        {
          "q": "Vocês fazem o exame médico dos funcionários?",
          "a": "Não. Os exames e o PCMSO ficam a cargo do médico do trabalho. Nós cuidamos da parte de engenharia de segurança e integramos as informações entre os programas."
        }
      ],
      "costDrivers": "O valor e o tempo dependem do número de funcionários, do ramo da empresa e dos riscos de cada função.",
      "items": {
        "PGR — Programa de Gerenciamento de Riscos": {
          "text": "Documento da NR-1 que identifica os perigos do ambiente de trabalho, avalia os riscos e define as medidas de prevenção. É a base dos demais programas de segurança.",
          "who": "Empresas que contratam empregados, em geral. Microempresas e empresas de pequeno porte de menor risco podem ter tratamento simplificado."
        },
        "PCMSO — integração com o programa médico": {
          "text": "O PCMSO (NR-7) é coordenado por médico do trabalho. Orientamos a empresa e integramos as informações do PGR com o programa médico, para que os documentos conversem entre si.",
          "who": "Empresas com empregados."
        },
        "LTCAT e PPP": {
          "text": "O LTCAT documenta os agentes nocivos presentes no trabalho e serve de base para o PPP, usado pela Previdência no reconhecimento de atividade especial para aposentadoria.",
          "who": "Empresas com trabalhadores expostos a agentes nocivos, como ruído, calor, poeira e produtos químicos."
        },
        "Laudo de insalubridade (NR-15) e de periculosidade (NR-16)": {
          "text": "Avaliação técnica no local de trabalho para definir se há direito a adicional de insalubridade ou de periculosidade. Também é usado em defesa da empresa em ações trabalhistas.",
          "who": "Empresas que lidam com agentes nocivos, inflamáveis, explosivos ou eletricidade, e empresas que respondem a ações trabalhistas."
        },
        "APR, Mapa de Risco e AET": {
          "text": "Análise Preliminar de Riscos para tarefas específicas, mapa de riscos do ambiente e Análise Ergonômica do Trabalho, conforme a atividade.",
          "who": "Empresas com tarefas de risco, obras e postos de trabalho com exigência ergonômica."
        },
        "Treinamentos de NRs": {
          "text": "Capacitações como NR-5 (CIPA), NR-6 (EPI), NR-10 (eletricidade), NR-12 (máquinas), NR-18 (construção), NR-33 (espaço confinado) e NR-35 (trabalho em altura), além de primeiros socorros e combate a incêndio.",
          "who": "Colaboradores e gestores de empresas cuja atividade exige a capacitação."
        }
      }
    },
    "corpo-de-bombeiros": {
      "label": "Corpo de Bombeiros",
      "deliverable": "Projeto, protocolo e licença do Corpo de Bombeiros (AVCB ou CLCB), conforme o enquadramento.",
      "who": "Comércios, indústrias, escolas, clínicas e condomínios.",
      "steps": [
        {
          "t": "Enquadramento",
          "d": "Com área, altura e uso do imóvel, definimos qual licença é exigida."
        },
        {
          "t": "Levantamento no imóvel",
          "d": "Medimos e anotamos o que já existe de proteção contra incêndio."
        },
        {
          "t": "Projeto e protocolo",
          "d": "Elaboramos o projeto e protocolamos junto ao Corpo de Bombeiros."
        },
        {
          "t": "Vistoria e licença",
          "d": "Orientamos as adequações e acompanhamos até a emissão."
        }
      ],
      "documents": [
        "Endereço e tipo de uso do imóvel (comércio, indústria, escola, etc.)",
        "Área construída e número de pavimentos",
        "Projeto arquitetônico ou planta do imóvel, se existir",
        "AVCB ou CLCB anterior, caso exista, e a data de vencimento",
        "Número de funcionários e de pessoas que circulam no local"
      ],
      "faq": [
        {
          "q": "Como sei se preciso de AVCB ou de CLCB?",
          "a": "Depende da área construída, da altura e da ocupação do imóvel, de acordo com a legislação paulista. Mande os dados do imóvel pelo WhatsApp e informamos o enquadramento correto."
        },
        {
          "q": "Meu AVCB venceu. O que faço?",
          "a": "É preciso renovar a licença antes do vencimento, sempre que possível. Se já venceu, avaliamos a situação do imóvel e conduzimos a regularização. Também é possível pedir aqui no site um lembrete de vencimento."
        },
        {
          "q": "A RD faz o projeto e acompanha a vistoria?",
          "a": "Sim. Elaboramos o projeto, protocolamos a documentação e orientamos o cliente durante o processo, inclusive sobre as adequações necessárias no imóvel."
        }
      ],
      "costDrivers": "O valor e o tempo dependem da área construída, do uso do imóvel e de já existir projeto aprovado. Uma parte do prazo depende do Corpo de Bombeiros.",
      "items": {
        "PSCIP — Projeto de Segurança Contra Incêndio e Pânico": {
          "text": "Projeto técnico que define as medidas de proteção exigidas para o seu imóvel, como extintores, sinalização, iluminação de emergência, alarme e hidrantes, conforme as Instruções Técnicas do Corpo de Bombeiros.",
          "who": "Edificações e áreas de risco que não se enquadram em processo simplificado."
        },
        "AVCB — Auto de Vistoria do Corpo de Bombeiros": {
          "text": "Documento que comprova que a edificação cumpre as medidas de segurança contra incêndio, emitido após vistoria do Corpo de Bombeiros.",
          "who": "Comércios, indústrias, escolas, clínicas, condomínios e outros imóveis cuja ocupação exija o documento."
        },
        "CLCB — Certificado de Licença do Corpo de Bombeiros": {
          "text": "Licença com processo mais simples, para edificações menores e de baixo risco. O enquadramento depende de área, altura e tipo de ocupação, e fazemos essa análise para você.",
          "who": "Estabelecimentos de pequeno porte e baixo risco, conforme a legislação paulista."
        },
        "Projetos específicos": {
          "text": "Rota de fuga, hidrantes, sprinklers (chuveiros automáticos), detecção e alarme de incêndio, com ART do responsável técnico.",
          "who": "Imóveis em que o projeto exige sistemas fixos de proteção."
        }
      }
    },
    "engenharia-civil": {
      "label": "Engenharia Civil",
      "deliverable": "Projetos, regularização, laudos e documentos prontos para a prefeitura, com ART.",
      "who": "Quem vai construir, reformar, vender ou regularizar um imóvel.",
      "steps": [
        {
          "t": "Conversa e documentos",
          "d": "Você envia matrícula, fotos e conta o que pretende fazer."
        },
        {
          "t": "Visita e levantamento",
          "d": "Medimos o imóvel e verificamos a situação real da obra."
        },
        {
          "t": "Projeto ou regularização",
          "d": "Elaboramos os projetos e protocolamos na prefeitura."
        },
        {
          "t": "Alvará ou habite-se",
          "d": "Acompanhamos o processo até a liberação dos documentos."
        }
      ],
      "documents": [
        "Endereço e matrícula ou escritura do imóvel",
        "Planta ou projeto anterior, se existir",
        "Fotos do imóvel e da situação que motivou o pedido",
        "Documentos já emitidos pela prefeitura (alvará, habite-se, certidões)",
        "Descrição do que se pretende fazer: construir, reformar, vender ou regularizar"
      ],
      "faq": [
        {
          "q": "Construí sem projeto. Ainda consigo regularizar?",
          "a": "Em muitos casos, sim. O primeiro passo é levantar o que existe no imóvel e verificar se ele atende às regras do município. A viabilidade depende do caso, e analisamos sem compromisso."
        },
        {
          "q": "Preciso de engenheiro para reformar a casa?",
          "a": "Depende do tipo de reforma. Obras que mexem na estrutura, ampliam a área ou exigem alvará pedem responsável técnico e ART. Pelo WhatsApp, informamos o que o seu caso exige."
        },
        {
          "q": "A RD faz laudo para financiamento ou venda de imóvel?",
          "a": "Sim. Fazemos laudos de vistoria e de avaliação de imóveis, com ART, conforme a finalidade que você precisa."
        }
      ],
      "costDrivers": "O valor e o tempo dependem do tamanho da obra, dos projetos e documentos que já existem e das exigências da prefeitura. Uma parte do prazo depende da prefeitura e do cartório.",
      "items": {
        "Projetos arquitetônicos, estruturais e complementares": {
          "text": "Projeto arquitetônico, fundações, projeto estrutural, drenagem, memorial descritivo e memória de cálculo, seguindo as normas da ABNT.",
          "who": "Quem vai construir, ampliar ou reformar."
        },
        "Regularização de obra e habite-se": {
          "text": "Levantamento do que foi construído (as-built), ART ou RRT, alvará, habite-se e demais documentos junto à prefeitura. As regras variam de município para município.",
          "who": "Proprietários de imóveis construídos sem projeto aprovado ou sem habite-se."
        },
        "Gerenciamento e planejamento de obras": {
          "text": "Orçamento, cronograma físico-financeiro, diário de obra, controle de qualidade e boletim de medição para acompanhar custo, prazo e qualidade da obra.",
          "who": "Construtoras, empresas e proprietários que querem controle sobre a obra."
        },
        "Inspeção predial e laudos de patologias": {
          "text": "Inspeção de fachada, estrutura, impermeabilização e instalações, com relatório técnico e orientação de manutenção preventiva.",
          "who": "Condomínios, comércios e proprietários que notam trincas, infiltração ou desgaste."
        },
        "Laudos e perícias": {
          "text": "Laudo de vistoria, de avaliação de imóvel, estrutural e perícia, para fins de financiamento, seguro, negociação ou processo judicial.",
          "who": "Quem precisa de um parecer técnico formal sobre um imóvel."
        }
      }
    },
    "meio-ambiente-topografia": {
      "label": "Meio Ambiente e Topografia",
      "deliverable": "Cadastros, levantamentos e certificações, conforme o caso.",
      "who": "Proprietários rurais, empresas e quem vai dividir ou vender um terreno.",
      "steps": [
        {
          "t": "Análise dos documentos",
          "d": "Conferimos matrícula, CCIR e a finalidade do trabalho."
        },
        {
          "t": "Trabalho de campo",
          "d": "Medimos a área com equipamento de precisão."
        },
        {
          "t": "Elaboração",
          "d": "Montamos mapas, memoriais e o cadastro ou pedido de licença."
        },
        {
          "t": "Entrega e acompanhamento",
          "d": "Conduzimos o processo no órgão responsável até a conclusão."
        }
      ],
      "documents": [
        "Matrícula ou escritura do imóvel e dados do proprietário",
        "Localização da propriedade (município, estrada, coordenadas, se tiver)",
        "CCIR e ITR, no caso de imóvel rural",
        "Mapas, plantas ou levantamentos anteriores, se existirem",
        "Finalidade: venda, divisão, financiamento, obra ou licença"
      ],
      "faq": [
        {
          "q": "O CAR é obrigatório para todo imóvel rural?",
          "a": "Sim, o CAR é obrigatório para os imóveis rurais, conforme o Código Florestal (Lei 12.651/2012). Fazemos o cadastro e analisamos a situação ambiental da propriedade."
        },
        {
          "q": "Vou vender um pedaço da fazenda. Preciso de georreferenciamento?",
          "a": "Em regra, sim. Desmembramento e transferência de imóveis rurais exigem georreferenciamento certificado pelo INCRA. Confirmamos a exigência para o seu caso."
        },
        {
          "q": "Qual a diferença entre topografia e georreferenciamento?",
          "a": "A topografia mede e representa o terreno. O georreferenciamento é um tipo de levantamento com exigências oficiais do INCRA, feito para imóveis rurais e certificado por ele."
        }
      ],
      "costDrivers": "O valor e o tempo dependem do tamanho da área, do acesso ao terreno e da documentação do imóvel. Uma parte do prazo depende dos órgãos públicos e do cartório.",
      "items": {
        "CAR — Cadastro Ambiental Rural": {
          "text": "Cadastro eletrônico obrigatório dos imóveis rurais, previsto no Código Florestal, que reúne as informações ambientais da propriedade e é base para a regularização ambiental.",
          "who": "Proprietários e possuidores de imóveis rurais."
        },
        "Georreferenciamento de imóvel rural": {
          "text": "Levantamento que define os limites do imóvel com coordenadas oficiais e é certificado junto ao INCRA, exigido em situações como desmembramento e transferência de propriedade.",
          "who": "Quem vai vender, dividir ou regularizar um imóvel rural."
        },
        "Topografia": {
          "text": "Levantamento planialtimétrico, locação de obras, divisão de glebas, planta cadastral, curvas de nível e cálculo de volume.",
          "who": "Quem vai construir, dividir um terreno ou precisa conhecer as medidas e o relevo da área."
        },
        "Licenciamento ambiental e outorga": {
          "text": "Orientação e condução de licenças (prévia, de instalação e de operação) e da outorga de uso da água, conforme a atividade e o órgão responsável.",
          "who": "Empreendimentos e atividades que impactam o meio ambiente ou usam recursos hídricos."
        },
        "Gestão de resíduos e gestão ambiental": {
          "text": "PGRS e PGRSS, inventário e manifesto de resíduos e planos de ação ambiental para empresas, clínicas, indústrias e propriedades.",
          "who": "Empresas que geram resíduos e precisam comprovar o destino correto."
        }
      }
    }
  },
  "services": {
    "regularizacao-habite-se": {
      "areaSlug": "engenharia-civil",
      "itemName": "Regularização de obra e habite-se"
    },
    "projetos": {
      "areaSlug": "engenharia-civil",
      "itemName": "Projetos arquitetônicos, estruturais e complementares"
    },
    "laudos-pericias": {
      "areaSlug": "engenharia-civil",
      "itemName": "Laudos e perícias"
    },
    "avcb-clcb": {
      "areaSlug": "corpo-de-bombeiros",
      "itemName": "AVCB — Auto de Vistoria do Corpo de Bombeiros"
    },
    "pscip": {
      "areaSlug": "corpo-de-bombeiros",
      "itemName": "PSCIP — Projeto de Segurança Contra Incêndio e Pânico"
    },
    "pgr": {
      "areaSlug": "seguranca-do-trabalho",
      "itemName": "PGR — Programa de Gerenciamento de Riscos"
    },
    "ltcat-laudos": {
      "areaSlug": "seguranca-do-trabalho",
      "itemName": "LTCAT e PPP"
    },
    "treinamentos-nr": {
      "areaSlug": "seguranca-do-trabalho",
      "itemName": "Treinamentos de NRs"
    },
    "car": {
      "areaSlug": "meio-ambiente-topografia",
      "itemName": "CAR — Cadastro Ambiental Rural"
    },
    "georreferenciamento": {
      "areaSlug": "meio-ambiente-topografia",
      "itemName": "Georreferenciamento de imóvel rural"
    },
    "licenciamento-ambiental": {
      "areaSlug": "meio-ambiente-topografia",
      "itemName": "Licenciamento ambiental e outorga"
    }
  },
  "howItWorks": [
    {
      "title": "Você chama no WhatsApp",
      "text": "Conte o que precisa. Respondemos no horário de atendimento."
    },
    {
      "title": "Entendemos o seu caso",
      "text": "Analisamos a situação e os documentos que você já tem."
    },
    {
      "title": "Você recebe o orçamento",
      "text": "Valor e condições claros, por escrito e sem compromisso."
    },
    {
      "title": "Executamos e entregamos",
      "text": "Trabalho feito por responsável técnico habilitado, com ART."
    }
  ],
  "lead": {
    "name": "Rafael Antonio Dias",
    "role": "Engenheiro responsável técnico",
    "crea": "CREA-SP 5071022821",
    "education": [
      "Engenharia Civil e Engenharia Ambiental (bacharelados)",
      "Pós-graduação em Engenharia de Segurança do Trabalho",
      "Pós-graduação em Georreferenciamento de Imóveis Rurais",
      "Pós-graduação em Topografia e Sensoriamento Remoto",
      "Pós-graduação em Gestão Ambiental e em Higiene Ocupacional",
      "Técnico em Segurança do Trabalho"
    ],
    "photo": null
  },
  "company": {
    "cnpj": "27.839.324/0001-74",
    "openSince": "29/05/2017",
    "address": "Rua José Alves de Mello, 770, Centro, Ibirá/SP"
  },
  "faq": [
    {
      "q": "O que é o PGR e minha empresa precisa ter?",
      "a": "O PGR (Programa de Gerenciamento de Riscos) é o documento previsto na NR-1 que identifica os perigos do ambiente de trabalho e define as medidas de prevenção. Em regra, é exigido de empregadores que contratam trabalhadores; microempresas e empresas de pequeno porte de grau de risco 1 e 2 podem ter tratamento simplificado.",
      "guideSlug": "guias/quando-minha-empresa-precisa-de-pgr"
    },
    {
      "q": "Qual a diferença entre laudo de insalubridade e de periculosidade?",
      "a": "O de insalubridade avalia a exposição a agentes nocivos à saúde, com base na NR-15. O de periculosidade avalia atividades de risco acentuado, como inflamáveis, explosivos e eletricidade, com base na NR-16.",
      "guideSlug": "guias/laudo-de-insalubridade-como-funciona"
    },
    {
      "q": "Para que serve o LTCAT?",
      "a": "O LTCAT (Laudo Técnico das Condições do Ambiente de Trabalho) documenta os agentes nocivos presentes na empresa e serve de base para o PPP e para o reconhecimento de atividade especial na aposentadoria.",
      "guideSlug": "guias/ltcat-e-ppp-para-que-servem"
    },
    {
      "q": "O PCMSO também é feito pela RD Engenharia?",
      "a": "O PCMSO (NR-7) é o programa de controle médico de saúde ocupacional e deve ser elaborado e coordenado por médico do trabalho. Podemos orientar a empresa e integrar as informações do PGR com o programa médico, para que os documentos conversem entre si.",
      "guideSlug": ""
    },
    {
      "q": "O que é o AVCB e quando posso ter o CLCB?",
      "a": "O AVCB (Auto de Vistoria do Corpo de Bombeiros) comprova que a edificação cumpre as medidas de segurança contra incêndio. Em São Paulo, edificações menores e de baixo risco podem se enquadrar no CLCB, um processo mais simples; o enquadramento depende da área, da altura e do tipo de ocupação.",
      "guideSlug": "guias/avcb-ou-clcb-qual-a-diferenca"
    },
    {
      "q": "O que é o georreferenciamento de imóvel rural?",
      "a": "É o levantamento que define com precisão os limites de um imóvel rural, com coordenadas oficiais, certificado junto ao INCRA. É exigido em situações como desmembramento, venda e outras alterações de matrícula.",
      "guideSlug": "guias/georreferenciamento-quando-e-obrigatorio"
    },
    {
      "q": "O que é o CAR e todo imóvel rural precisa dele?",
      "a": "O CAR (Cadastro Ambiental Rural) é um registro eletrônico e obrigatório para os imóveis rurais, previsto no Código Florestal (Lei 12.651/2012), e é a base para a regularização ambiental.",
      "guideSlug": "guias/car-cadastro-ambiental-rural"
    },
    {
      "q": "Preciso de licenciamento ambiental para minha atividade?",
      "a": "Depende da atividade, do porte e do local. Em São Paulo, o licenciamento de muitas atividades é conduzido pela CETESB, e outras dependem do município. Avaliamos a sua atividade, informamos qual licença ou dispensa se aplica e conduzimos o processo.",
      "guideSlug": ""
    },
    {
      "q": "Como regularizar uma obra ou construção já existente?",
      "a": "Em geral, é preciso levantar o que foi construído (projeto 'como construído', ou as-built), emitir a ART do responsável técnico e seguir os procedimentos da prefeitura e da Receita Federal. As regras variam de município para município, então começamos verificando a documentação que você já possui.",
      "guideSlug": "guias/habite-se-o-que-e-e-como-conseguir"
    },
    {
      "q": "O que é a ART e por que ela é necessária?",
      "a": "A ART (Anotação de Responsabilidade Técnica) registra, junto ao CREA, o profissional responsável por um serviço de engenharia. Ela protege o cliente e o profissional.",
      "guideSlug": "guias/o-que-e-art-anotacao-de-responsabilidade-tecnica"
    },
    {
      "q": "Quanto custa e quanto tempo leva?",
      "a": "O valor e o prazo dependem do tipo de serviço, do tamanho do imóvel ou da empresa e dos documentos necessários. Por isso, o orçamento é feito caso a caso, sem compromisso, direto pelo WhatsApp.",
      "guideSlug": ""
    }
  ],
  "guides": [
    {
      "slug": "guias/quando-minha-empresa-precisa-de-pgr",
      "title": "Quando minha empresa precisa de PGR?",
      "intro": "O PGR, ou Programa de Gerenciamento de Riscos, é o documento previsto na NR-1 que reúne a identificação dos perigos do ambiente de trabalho, a avaliação dos riscos e as medidas para controlá-los. Ele substituiu o antigo PPRA e é a base para os demais documentos de segurança da empresa."
    },
    {
      "slug": "guias/avcb-ou-clcb-qual-a-diferenca",
      "title": "AVCB ou CLCB: qual a diferença?",
      "intro": "No Estado de São Paulo, todo imóvel que exige segurança contra incêndio precisa de uma licença do Corpo de Bombeiros. As duas mais comuns são o AVCB e o CLCB."
    },
    {
      "slug": "guias/georreferenciamento-quando-e-obrigatorio",
      "title": "Georreferenciamento de imóvel rural: quando é obrigatório?",
      "intro": "O georreferenciamento é o levantamento que descreve os limites de um imóvel rural com coordenadas oficiais. Ele é previsto na Lei 10.267/2001 e certificado pelo INCRA, que confere se a área não se sobrepõe à de nenhum vizinho."
    },
    {
      "slug": "guias/laudo-de-insalubridade-como-funciona",
      "title": "Laudo de insalubridade: como funciona?",
      "intro": "A insalubridade é a exposição do trabalhador a agentes nocivos à saúde acima dos limites previstos na NR-15, como ruído, calor, agentes químicos, poeira e agentes biológicos. Quando ela existe e não é neutralizada, o trabalhador tem direito a um adicional sobre o salário."
    },
    {
      "slug": "guias/o-que-e-art-anotacao-de-responsabilidade-tecnica",
      "title": "O que é ART e quando ela é obrigatória?",
      "intro": "A ART, ou Anotação de Responsabilidade Técnica, é o documento que registra no CREA qual profissional é responsável por um serviço de engenharia. Ela está prevista na Lei 6.496/1977."
    },
    {
      "slug": "guias/habite-se-o-que-e-e-como-conseguir",
      "title": "Habite-se: o que é e como conseguir",
      "intro": "O habite-se é o documento da prefeitura que atesta que a obra foi concluída de acordo com o projeto aprovado e pode ser usada. Ele é pedido para ligar serviços em definitivo, para averbar a construção na matrícula do imóvel e para vender ou financiar."
    },
    {
      "slug": "guias/car-cadastro-ambiental-rural",
      "title": "CAR: o que é e por que o produtor rural precisa dele",
      "intro": "O CAR, ou Cadastro Ambiental Rural, é um registro eletrônico e obrigatório para os imóveis rurais, criado pelo Código Florestal (Lei 12.651/2012). Ele reúne, em um mapa, os limites da propriedade, as áreas de vegetação nativa, as áreas de preservação permanente e a reserva legal."
    },
    {
      "slug": "guias/ltcat-e-ppp-para-que-servem",
      "title": "LTCAT e PPP: para que servem e como se relacionam",
      "intro": "O LTCAT (Laudo Técnico das Condições do Ambiente de Trabalho) é o documento que identifica os agentes nocivos presentes no trabalho, como ruído, calor, poeira e produtos químicos, e avalia a exposição dos trabalhadores a eles."
    }
  ],
  "reminderDocuments": [
    {
      "key": "avcb",
      "label": "AVCB ou CLCB (Corpo de Bombeiros)",
      "tip": "A validade varia conforme o risco da edificação e está impressa no certificado. A renovação leva tempo, por isso vale começar com antecedência."
    },
    {
      "key": "pgr",
      "label": "PGR (gerenciamento de riscos)",
      "tip": "A NR-1 pede que a avaliação de riscos seja revista, no máximo, a cada 2 anos, e antes disso quando algo muda no trabalho."
    },
    {
      "key": "ltcat",
      "label": "LTCAT / PPP",
      "tip": "Não tem prazo fixo de validade. O LTCAT é atualizado quando muda o ambiente, as máquinas ou as atividades."
    },
    {
      "key": "insalubridade",
      "label": "Laudo de insalubridade ou periculosidade",
      "tip": "Não tem prazo fixo. Vale revisar quando mudam o ambiente, os processos ou os equipamentos."
    },
    {
      "key": "treinamento",
      "label": "Treinamento de NR (CIPA, NR-35, NR-10 etc.)",
      "tip": "NR-35 e NR-10 pedem reciclagem a cada 2 anos. O treinamento da CIPA é renovado a cada mandato. Confira a data no certificado."
    },
    {
      "key": "alvara",
      "label": "Alvará ou licença",
      "tip": "A validade e a renovação dependem da prefeitura. Informe a data que consta no documento."
    },
    {
      "key": "car",
      "label": "CAR, licença ambiental ou outorga",
      "tip": "O prazo depende do órgão que emitiu. Informe a data que consta no documento."
    },
    {
      "key": "outro",
      "label": "Outro documento",
      "tip": null
    }
  ],
  "wizard": {
    "profiles": [
      {
        "id": "business",
        "name": "Tenho uma empresa ou comércio",
        "situations": [
          {
            "text": "Tenho funcionários registrados",
            "results": [
              "pgr"
            ]
          },
          {
            "text": "Meus funcionários lidam com ruído, calor, poeira ou produtos químicos",
            "results": [
              "ltcat",
              "unhealthinessReport"
            ]
          },
          {
            "text": "Trabalham com inflamáveis, eletricidade ou explosivos",
            "results": [
              "hazardReport"
            ]
          },
          {
            "text": "Meu estabelecimento não tem AVCB/CLCB ou a licença está vencida",
            "results": [
              "fireLicense"
            ]
          },
          {
            "text": "Vou abrir ou regularizar a empresa e preciso de alvará",
            "results": [
              "municipalPermit",
              "fireLicense"
            ]
          },
          {
            "text": "Minha equipe trabalha em altura, com eletricidade ou em espaço confinado",
            "results": [
              "nrTrainings"
            ]
          },
          {
            "text": "Gero resíduos (clínica, indústria, oficina, obra)",
            "results": [
              "wastePlan"
            ]
          }
        ]
      },
      {
        "id": "rural",
        "name": "Tenho um imóvel rural",
        "situations": [
          {
            "text": "Vou vender, dividir ou desmembrar a propriedade",
            "results": [
              "georeferencing"
            ]
          },
          {
            "text": "Nunca fiz o CAR (Cadastro Ambiental Rural)",
            "results": [
              "car"
            ]
          },
          {
            "text": "Uso água de poço, represa ou rio na propriedade",
            "results": [
              "waterUseGrant"
            ]
          },
          {
            "text": "Preciso de planta, medição ou divisão de áreas",
            "results": [
              "topographicSurvey"
            ]
          },
          {
            "text": "Minha atividade pode exigir licença ambiental",
            "results": [
              "environmentalLicense"
            ]
          }
        ]
      },
      {
        "id": "urbanProperty",
        "name": "Tenho obra ou imóvel urbano",
        "situations": [
          {
            "text": "Vou construir, ampliar ou reformar",
            "results": [
              "buildingDesign",
              "municipalPermit"
            ]
          },
          {
            "text": "Construí sem projeto aprovado ou sem habite-se",
            "results": [
              "buildingRegularization"
            ]
          },
          {
            "text": "Preciso de laudo para vender, financiar ou fazer seguro do imóvel",
            "results": [
              "technicalReports"
            ]
          },
          {
            "text": "Vejo trincas, infiltração ou problemas na estrutura",
            "results": [
              "buildingInspection"
            ]
          },
          {
            "text": "Preciso de levantamento ou medidas do terreno",
            "results": [
              "topographicSurvey"
            ]
          },
          {
            "text": "Meu imóvel comercial precisa de licença do Corpo de Bombeiros",
            "results": [
              "fireLicense"
            ]
          }
        ]
      }
    ],
    "results": {
      "pgr": {
        "name": "PGR (Programa de Gerenciamento de Riscos)",
        "text": "Exigido, em regra, de empresas com empregados.",
        "serviceSlug": "pgr"
      },
      "ltcat": {
        "name": "LTCAT e PPP",
        "text": "Documenta os agentes nocivos e serve de base para a aposentadoria especial.",
        "serviceSlug": "ltcat-laudos"
      },
      "unhealthinessReport": {
        "name": "Laudo de insalubridade",
        "text": "Avalia se há direito ao adicional por exposição a agentes nocivos.",
        "serviceSlug": "ltcat-laudos"
      },
      "hazardReport": {
        "name": "Laudo de periculosidade",
        "text": "Avalia atividades de risco acentuado, como inflamáveis e eletricidade.",
        "serviceSlug": "ltcat-laudos"
      },
      "nrTrainings": {
        "name": "Treinamentos de NRs",
        "text": "Capacitações como NR-35, NR-10 e NR-33, conforme a atividade.",
        "serviceSlug": "treinamentos-nr"
      },
      "fireLicense": {
        "name": "AVCB ou CLCB (Corpo de Bombeiros)",
        "text": "Verificamos qual licença se aplica ao seu imóvel.",
        "serviceSlug": "avcb-clcb"
      },
      "municipalPermit": {
        "name": "Alvará e documentação na prefeitura",
        "text": "Alvará de construção ou de funcionamento, conforme o caso.",
        "serviceSlug": "regularizacao-habite-se"
      },
      "wastePlan": {
        "name": "Plano de gerenciamento de resíduos (PGRS/PGRSS)",
        "text": "Comprova o destino correto dos resíduos gerados.",
        "serviceSlug": "licenciamento-ambiental"
      },
      "georeferencing": {
        "name": "Georreferenciamento do imóvel rural",
        "text": "Em regra, exigido para desmembrar ou transferir imóvel rural.",
        "serviceSlug": "georreferenciamento"
      },
      "car": {
        "name": "CAR (Cadastro Ambiental Rural)",
        "text": "Cadastro obrigatório dos imóveis rurais.",
        "serviceSlug": "car"
      },
      "waterUseGrant": {
        "name": "Outorga de uso da água",
        "text": "Pode ser necessária para captar água de poço, represa ou rio.",
        "serviceSlug": "licenciamento-ambiental"
      },
      "topographicSurvey": {
        "name": "Levantamento topográfico",
        "text": "Medidas, relevo e divisão do terreno.",
        "serviceSlug": "georreferenciamento"
      },
      "environmentalLicense": {
        "name": "Licenciamento ambiental",
        "text": "Indicamos qual licença ou dispensa se aplica à atividade.",
        "serviceSlug": "licenciamento-ambiental"
      },
      "buildingDesign": {
        "name": "Projetos e ART",
        "text": "Projeto arquitetônico, estrutural e acompanhamento da obra.",
        "serviceSlug": "projetos"
      },
      "buildingRegularization": {
        "name": "Regularização de obra (as-built e habite-se)",
        "text": "Levantamento do construído e documentação na prefeitura.",
        "serviceSlug": "regularizacao-habite-se"
      },
      "technicalReports": {
        "name": "Laudo de vistoria ou avaliação de imóvel",
        "text": "Parecer técnico formal para venda, financiamento ou seguro.",
        "serviceSlug": "laudos-pericias"
      },
      "buildingInspection": {
        "name": "Inspeção predial e laudo de patologias",
        "text": "Diagnóstico de trincas, infiltrações e problemas estruturais.",
        "serviceSlug": "laudos-pericias"
      }
    }
  },
  "sampleDocuments": [
    {
      "title": "Exemplo de PGR",
      "caption": "Exemplo ilustrativo: empresa, nomes e números inventados. Não é um documento real e não tem valor legal.",
      "src": "assets/samples/rd-pgr-exemplo.svg",
      "coverSrc": "assets/samples/rd-pgr-capa-exemplo.svg",
      "serviceSlug": "pgr",
      "isExample": true
    },
    {
      "title": "Exemplo de regularização e habite-se",
      "caption": "Exemplo ilustrativo: empresa, nomes e números inventados. Não é um documento real e não tem valor legal.",
      "src": "assets/samples/rd-habite-se-exemplo.svg",
      "coverSrc": "assets/samples/rd-habite-se-capa-exemplo.svg",
      "serviceSlug": "regularizacao-habite-se",
      "isExample": true
    },
    {
      "title": "Exemplo de projeto arquitetônico",
      "caption": "Exemplo ilustrativo: empresa, nomes e números inventados. Não é um documento real e não tem valor legal.",
      "src": "assets/samples/rd-projeto-exemplo.svg",
      "coverSrc": "assets/samples/rd-projeto-capa-exemplo.svg",
      "serviceSlug": "projetos",
      "isExample": true
    },
    {
      "title": "Exemplo de laudo técnico",
      "caption": "Exemplo ilustrativo: empresa, nomes e números inventados. Não é um documento real e não tem valor legal.",
      "src": "assets/samples/rd-laudo-exemplo.svg",
      "coverSrc": "assets/samples/rd-laudo-capa-exemplo.svg",
      "serviceSlug": "laudos-pericias",
      "isExample": true
    },
    {
      "title": "Exemplo de AVCB / CLCB",
      "caption": "Exemplo ilustrativo: empresa, nomes e números inventados. Não é um documento real e não tem valor legal.",
      "src": "assets/samples/rd-avcb-exemplo.svg",
      "coverSrc": "assets/samples/rd-avcb-capa-exemplo.svg",
      "serviceSlug": "avcb-clcb",
      "isExample": true
    },
    {
      "title": "Exemplo de PSCIP",
      "caption": "Exemplo ilustrativo: empresa, nomes e números inventados. Não é um documento real e não tem valor legal.",
      "src": "assets/samples/rd-pscip-exemplo.svg",
      "coverSrc": "assets/samples/rd-pscip-capa-exemplo.svg",
      "serviceSlug": "pscip",
      "isExample": true
    },
    {
      "title": "Exemplo de LTCAT e PPP",
      "caption": "Exemplo ilustrativo: empresa, nomes e números inventados. Não é um documento real e não tem valor legal.",
      "src": "assets/samples/rd-ltcat-exemplo.svg",
      "coverSrc": "assets/samples/rd-ltcat-capa-exemplo.svg",
      "serviceSlug": "ltcat-laudos",
      "isExample": true
    },
    {
      "title": "Exemplo de certificado de treinamento",
      "caption": "Exemplo ilustrativo: empresa, nomes e números inventados. Não é um documento real e não tem valor legal.",
      "src": "assets/samples/rd-treinamento-exemplo.svg",
      "coverSrc": "assets/samples/rd-treinamento-capa-exemplo.svg",
      "serviceSlug": "treinamentos-nr",
      "isExample": true
    },
    {
      "title": "Exemplo de CAR",
      "caption": "Exemplo ilustrativo: empresa, nomes e números inventados. Não é um documento real e não tem valor legal.",
      "src": "assets/samples/rd-car-exemplo.svg",
      "coverSrc": "assets/samples/rd-car-capa-exemplo.svg",
      "serviceSlug": "car",
      "isExample": true
    },
    {
      "title": "Exemplo de georreferenciamento",
      "caption": "Exemplo ilustrativo: empresa, nomes e números inventados. Não é um documento real e não tem valor legal.",
      "src": "assets/samples/rd-georreferenciamento-exemplo.svg",
      "coverSrc": "assets/samples/rd-georreferenciamento-capa-exemplo.svg",
      "serviceSlug": "georreferenciamento",
      "isExample": true
    },
    {
      "title": "Exemplo de licenciamento ambiental",
      "caption": "Exemplo ilustrativo: empresa, nomes e números inventados. Não é um documento real e não tem valor legal.",
      "src": "assets/samples/rd-licenciamento-exemplo.svg",
      "coverSrc": "assets/samples/rd-licenciamento-capa-exemplo.svg",
      "serviceSlug": "licenciamento-ambiental",
      "isExample": true
    }
  ],
  "siteBaseUrl": "https://rdibiraengenharia.com.br",
  "mapLinks": {
    "placeUrl": "https://www.google.com/maps/place/RD+Engenharia+Seguran%C3%A7a+e+Meio+Ambiente/@-21.0824485,-49.2433844,1046m/data=!3m2!1e3!4b1!4m6!3m5!1s0x94bc3184084c66fb:0x9998e55c89839066!8m2!3d-21.0824485!4d-49.2433844!16s%2Fg%2F11fky31jy7",
    "directionsUrl": "https://www.google.com/maps/dir/?api=1&destination=-21.0824485,-49.2433844"
  }
};

(function attachRdEngenhariaProfile() {
  var serviceShops = typeof DEMO_SERVICE_BUSINESSES !== "undefined" ? DEMO_SERVICE_BUSINESSES : require("./demo_service_businesses_data.js").DEMO_SERVICE_BUSINESSES;
  serviceShops.forEach(function (shop) { if (shop.businessSlug === "rd-engenharia") { shop.profile = RD_ENGENHARIA_PROFILE; } });
})();

if (typeof module !== "undefined" && module.exports) { module.exports = { RD_ENGENHARIA_PROFILE: RD_ENGENHARIA_PROFILE }; }
