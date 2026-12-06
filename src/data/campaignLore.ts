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
      'Objetivo: Eliminar 15 infectados',
      'Avanço: Acionar a zona de extração após a limpeza',
      'Ameaças: Infectados comuns, atiradores e brutamontes dispersos',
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
      'Etapa 1: Eliminar 20 infectados mutantes reforçados',
      'Etapa 2: Aniquilar o Alvo Alfa (Chefe) para liberar o túnel norte',
      'Aviso: Armamento, munição e kits médicos preservados',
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
      'Uma nevasca intensa atingiu o vale da represa. Sob baixa visibilidade e frio extremo, 26 mutantes de alta letalidade — com forte presença de atiradores e brutamontes blindados — cercam as torres de água e as pontes das turbinas.',
      'PERIGO MÁXIMO: O organismo comandante da barragem, codinome ALVO BETA, é ainda mais resistente e agressivo que o Alfa. Use explosivos, troque entre suas três armas com agilidade e limpe a usina.',
    ],
    bulletPoints: [
      'Etapa 1: Eliminar 26 mutantes avançados sob nevasca',
      'Etapa 2: Derrotar o Chefe Alvo Beta no canal das turbinas',
      'Reforço: +20 HP de campo restaurados · Arsenal completo mantido',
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
};

export function getCampaignLore(id: string): CampaignLoreScreen | undefined {
  return CAMPAIGN_LORE[id];
}
