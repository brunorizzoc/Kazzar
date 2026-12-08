export interface CampaignCreditsBlock {
  heading: string;
  lines: string[];
}

export interface CampaignLoreScreen {
  id: string;
  stage: 'before_map1' | 'between_map1_and_map2' | 'interlude' | 'after_boss';
  chapterKicker: string;
  title: string;
  subtitle: string;
  paragraphs: string[];
  bulletPoints?: string[];
  imageUrl?: string;
  autoAdvanceSeconds?: number;
  actionButtonLabel: string;
  secondaryButtonLabel?: string;
  isCredits?: boolean;
  futureNote?: string;
  creditsBlocks?: CampaignCreditsBlock[];
}

export const CAMPAIGN_LORE: Record<string, CampaignLoreScreen> = {
  prologue_sector_01: {
    id: 'prologue_sector_01',
    stage: 'before_map1',
    chapterKicker: 'DIÁRIO DE OPERAÇÕES // PROTOCOLO KAZZAR',
    title: 'SETOR 01 — PERÍMETRO INICIAL',
    subtitle: 'A QUARENTENA ROMPIDA',
    paragraphs: [
      'A quarentena externa caiu há menos de 48 horas. O posto avançado de fronteira foi completamente esmagado pela primeira onda da infecção, deixando estradas desertas, cercas violadas e abrigos abandonados.',
      'Sua missão é adentrar o posto, vasculhar munição e suprimentos entre as construções e eliminar os 15 infectados que patrulham a área para liberar a rota de extração.',
      'Mantenha a mira alinhada, use as coberturas ao redor da estrada e lance granadas nos grupos densos. Após a limpeza completa, acione a extração para penetrar no complexo industrial.',
    ],
    bulletPoints: [
      'Objetivo Tático: Ativar o Transmissor do Celeiro [F] e eliminar 15 infectados',
      'Furtividade: Agache [C] nos milharais para reduzir a detecção inimiga',
      'Ameaças: Infectados, Corredores velozes, Atiradores e Brutamontes',
    ],
    actionButtonLabel: 'Adentrar o Setor 01',
  },
  interlude_sector_01_to_02: {
    id: 'interlude_sector_01_to_02',
    stage: 'between_map1_and_map2',
    chapterKicker: 'RELATÓRIO TÁTICO DE CAMPO // TRANSMISSÃO CRIPTOGRAFADA',
    title: 'SETOR 02 — COMPLEXO INDUSTRIAL',
    subtitle: 'ZONA CONTAMINADA & PÁTIO FERROVIÁRIO',
    paragraphs: [
      'Perímetro Inicial desimpedido com sucesso! Você alcançou a zona de extração e transpôs os bloqueios fronteiriços, seguindo a linha férrea em direção ao coração do Complexo Industrial.',
      'Aqui, os vazamentos químicos e a densidade viral aceleraram severamente a mutação biológica. Os sensores acusam 20 infectados mutantes nos galpões e pátios de carga — mais resistentes, ágeis e perigosos.',
      'ALERTA DA INTELIGÊNCIA: Um organismo maciço e dominante — codinome ALVO ALFA — comanda a horda no pátio ferroviário. Elimine os 20 mutantes para quebrar sua escolta e forçar o Chefe a surgir.',
    ],
    bulletPoints: [
      'Objetivo Tático: Destruir os 3 Ninhos Químicos no pátio ferroviário',
      'Combate: Eliminar 20 mutantes (cuidado com Inchados que explodem ao morrer)',
      'Chefe: Aniquilar Alvo Alfa e desviar de suas investidas blindadas',
    ],
    actionButtonLabel: 'Avançar para o Setor 02',
  },
  interlude_sector_02_to_03: {
    id: 'interlude_sector_02_to_03',
    stage: 'interlude',
    chapterKicker: 'CONEXÃO RESTABELECIDA // SETOR DE ENERGIA',
    title: 'SETOR 03 — USINA HIDRELÉTRICA',
    subtitle: 'REPRESA CONGELADA & CANAL DAS TURBINAS',
    paragraphs: [
      'O Alvo Alfa caiu sobre os trilhos do pátio industrial, mas o transmissor preso à sua couraça revelou uma segunda linha de contenção rompida rio acima: a Usina Hidrelétrica que alimenta toda a rede de quarentena.',
      'Uma nevasca intensa atingiu o vale da represa. Sob baixa visibilidade e frio extremo, 24 mutantes de alta letalidade — com forte presença de atiradores e brutamontes blindados — cercam as torres de água e as pontes das turbinas.',
      'PERIGO MÁXIMO: O organismo comandante da barragem, codinome ALVO BETA, é ainda mais resistente e agressivo que o Alfa. Use explosivos, troque entre suas três armas com agilidade e limpe a usina.',
    ],
    bulletPoints: [
      'Objetivo Tático: Reativar os 3 Painéis das Turbinas [F] sob nevasca',
      'Ambiente: Frio perto do canal atrasa fôlego — aqueça-se junto às fogueiras',
      'Chefe: Derrotar o Alvo Beta e suas rajadas criogênicas que desaceleram',
    ],
    actionButtonLabel: 'Invadir o Setor 03',
  },
  epilogue_campaign_part1: {
    id: 'epilogue_campaign_part1',
    stage: 'after_boss',
    chapterKicker: 'OPERAÇÃO CONCLUÍDA // PROTOCOLO KAZZAR',
    title: 'CAMPANHA CONCLUÍDA — ATO 1 FINALIZADO',
    subtitle: 'ALVO BETA ANIQUILADO · USINA RETOMADA',
    paragraphs: [
      'Entre estilhaços de gelo e aço retorcido, o colosso Alvo Beta desaba às margens do canal das turbinas. Os geradores auxiliares da usina voltam a pulsar, devolvendo energia parcial às luzes de emergência da represa.',
      'Você atravessou o Perímetro Inicial, rompeu o cerco no Complexo Industrial eliminando o Alvo Alfa e sobreviveu à nevasca brutal da Usina Hidrelétrica com precisão tática exemplar.',
      'Nos registros de telemetria da barragem, um último sinal pulsa vindo dos laboratórios subterrâneos abaixo do reservatório... A caçada ainda está longe de terminar.',
    ],
    bulletPoints: [
      'Setor 01 (Perímetro Inicial): Limpo',
      'Setor 02 (Complexo Industrial): Alvo Alfa Eliminado',
      'Setor 03 (Usina Hidrelétrica): Alvo Beta Eliminado',
    ],
    actionButtonLabel: 'Voltar ao Menu Principal',
    secondaryButtonLabel: 'Reiniciar Campanha',
  },
  interlude_sector_03_to_04: {
    id: 'interlude_sector_03_to_04',
    stage: 'interlude',
    chapterKicker: 'RASTREAMENTO DE SINAL // DESFILADEIRO SUL-NORTE',
    title: 'SETOR 04 — SERRA DO CÂNION',
    subtitle: 'DESFILADEIRO ESCARLATE & OÁSIS COSTEIRO',
    paragraphs: [
      'A queda do Alvo Beta liberou as comportas da usina hidrelétrica, revelando a origem exata da transmissão de telemetria: uma fortaleza avançada cravada no alto das mesas rochosas da Serra do Cânion, além do vertedouro.',
      'Diferente dos terrenos planos da fronteira, este setor se ergue em desníveis íngremes, platôs fortificados e um canal de oásis profundo cortando o desfiladeiro. 28 mutantes de elite patrulham as elevações, protegidos por atiradores posicionados nos morros.',
      'ÚLTIMA DIRETRIZ: Suba as encostas, use os relevos como cobertura tática contra o fogo inimigo e enfrente o espécime ápice — codinome ALVO ÔMEGA — no platô central antes de alcançar a extração no cume nordeste.',
    ],
    bulletPoints: [
      'Objetivo Tático: Sabotar os 3 Repetidores da Serra [F] em meio aos desníveis',
      'Ameaças: Franco-Atiradores com mira a laser e Escudeiros com bloqueio frontal',
      'Chefe: Destruir o Alvo Ômega e escapar dos seus bombardeios de morteiro',
    ],
    actionButtonLabel: 'Escalar o Setor 04',
  },
  epilogue_campaign_part2: {
    id: 'epilogue_campaign_part2',
    stage: 'after_boss',
    chapterKicker: 'OPERAÇÃO CONCLUÍDA // PROTOCOLO KAZZAR',
    title: 'CAMPANHA CONCLUÍDA — SERRA LIBERADA',
    subtitle: 'ALVO ÔMEGA DESTRUÍDO · EXTRAÇÃO DO CUME ASSEGURADA',
    paragraphs: [
      'Sob o sol poente da Serra do Cânion, o colosso Alvo Ômega tomba diante do fogo concentrado no platô central. O último foco de comando biológico da região está silenciado.',
      'Da fronteira rural ao pátio ferroviário sob tempestade, da usina congelada às cristas escarpadas do desfiladeiro, você rompeu quatro linhas inteiras de contenção com domínio absoluto de terreno e arsenal.',
      'O helicóptero de resgate sobrevoa o cume nordeste pronto para o embarque. Todos os setores da Operação Kazzar foram purgados com sucesso.',
    ],
    bulletPoints: [
      'Setor 01 (Perímetro Inicial): Limpo',
      'Setor 02 (Complexo Industrial): Alvo Alfa Eliminado',
      'Setor 03 (Usina Hidrelétrica): Alvo Beta Eliminado',
      'Setor 04 (Serra do Cânion): Alvo Ômega Eliminado',
    ],
    actionButtonLabel: 'Voltar ao Menu Principal',
    secondaryButtonLabel: 'Reiniciar Campanha',
  },
  interlude_sector_04_to_05: {
    id: 'interlude_sector_04_to_05',
    stage: 'interlude',
    chapterKicker: 'DECIFRAÇÃO DE CARGA // LITORAL ATLÂNTICO',
    title: 'SETOR 05 — DISTRITO PORTUÁRIO',
    subtitle: 'BULEVAR COSTEIRO & DOCAS DO ATLÂNTICO',
    paragraphs: [
      'Antes que o helicóptero deixasse o cume da Serra do Cânion, o decodificador resgatado dos destroços do Alvo Ômega interceptou uma transmissão prioritária vinda da costa: o epicentro logístico da linhagem está ativo no Distrito Portuário.',
      'Sob garoa noturna e névoa salina, a metrópole litorânea foi isolada. Seus quarteirões densos, semáforos apagados, calçadas partidas e um canal portuário ao norte abrigam 32 mutantes de combate altamente blindados.',
      'DIRETIVA DE ATAQUE: Rompa o bloqueio do Bulevar Costeiro, avance até a praça central das docas para enfrentar o espécime comandante — codinome ALVO NÊMESIS — e alcance o cais nordeste para a extração definitiva.',
    ],
    bulletPoints: [
      'Operação Noturna: Lanterna tática ativa [L] · Destrave as 2 Comportas do cais [F]',
      'Chefe em 2 Fases: Derrotar o Alvo Nêmesis e evitar poças ácidas',
      'Cerco Final: Resista por 22s às ondas de extração no píer nordeste',
    ],
    actionButtonLabel: 'Invadir o Setor 05',
  },
  epilogue_campaign_part3: {
    id: 'epilogue_campaign_part3',
    stage: 'after_boss',
    isCredits: true,
    chapterKicker: 'KAZZAR · CAMPANHA INICIAL CONCLUÍDA',
    title: 'FIM DE JOGO',
    subtitle: 'PORTO LIBERADO · OPERAÇÃO KAZZAR CONCLUÍDA',
    paragraphs: [
      'Entre os contêineres encharcados e os refletores das docas, o Alvo Nêmesis caiu em definitivo. Do Perímetro Inicial ao Distrito Portuário sob garoa noturna, você rompeu todas as cinco linhas de contenção sem recuar.',
      'A aeronave de resgate decola do píer nordeste com a extração confirmada.',
    ],
    futureNote:
      'Esta foi a Campanha Inicial de KAZZAR (Setores 01 a 05). Novos capítulos, novos modos de jogo, armas e mais conteúdo inédito já estão a caminho!',
    creditsBlocks: [
      {
        heading: 'SETORES CONCLUÍDOS',
        lines: [
          'Setor 01 — Perímetro Inicial (Limpo)',
          'Setor 02 — Complexo Industrial · Alvo Alfa (Eliminado)',
          'Setor 03 — Usina Hidrelétrica · Alvo Beta (Eliminado)',
          'Setor 04 — Serra do Cânion · Alvo Ômega (Eliminado)',
          'Setor 05 — Distrito Portuário · Alvo Nêmesis (Eliminado)',
        ],
      },
      {
        heading: 'CRÉDITOS FINAIS',
        lines: [
          'Direção, Game Design & Arquitetura — Projeto KAZZAR',
          'Mundo 3D, Sistemas de Combate & Áudio Procedural — KAZZAR Engine',
          'Arsenal Tático — Pistola K-9 · Escopeta M-4 · Rifle AR-15 · Sniper SR-7',
          'Obrigado por jogar a Campanha Inicial!',
        ],
      },
    ],
    actionButtonLabel: 'Voltar ao Menu Principal',
    secondaryButtonLabel: 'Jogar Campanha Novamente',
  },
};

export function getCampaignLore(id: string): CampaignLoreScreen | undefined {
  return CAMPAIGN_LORE[id];
}
