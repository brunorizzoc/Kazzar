export interface CampaignLoreScreen {
  id: string;
  stage: 'before_map1' | 'between_map1_and_map2' | 'after_boss';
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
      'Mantenha a mira alinhada, use as coberturas ao redor da estrada e não hesite em lançar granadas quando encurralado. Após a limpeza completa, acione a extração para penetrar no complexo industrial.',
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
      'ALERTA DA INTELIGÊNCIA: Um organismo maciço e dominante — codinome ALVO ALFA — foi identificado comandando a horda a partir do pátio ferroviário. Elimine os 20 mutantes para quebrar sua escolta e force o Chefe a se revelar.',
    ],
    bulletPoints: [
      'Etapa 1: Eliminar 20 infectados mutantes reforçados',
      'Etapa 2: Confrontar e aniquilar o Alvo Alfa (Chefe)',
      'Aviso: Armamento e suprimentos preservados do setor anterior',
    ],
    actionButtonLabel: 'Avançar para o Setor 02',
  },
  epilogue_campaign_part1: {
    id: 'epilogue_campaign_part1',
    stage: 'after_boss',
    chapterKicker: 'OPERAÇÃO CONCLUÍDA // PROTOCOLO KAZZAR',
    title: 'CAMPANHA CONCLUÍDA — PARTE 1 FINALIZADA',
    subtitle: 'O ALVO ALFA FOI ELIMINADO',
    paragraphs: [
      'Com um estrondo ensurdecedor, a carcaça mutante do Alvo Alfa desaba inerte sobre os dormentes do pátio ferroviário. As sirenes de contaminação começam a cessar e a névoa tóxica aos poucos se dispersa.',
      'Você sobreviveu às duas primeiras zonas de perigo extremo, limpou o Perímetro Inicial e extirpou a ameaça dominante do Complexo Industrial com precisão tática exemplar.',
      'Entretanto, os registros decodificados nos terminais de carga apontam que a infecção tem raízes ainda mais profundas, conectadas aos túneis de trânsito e setores subterrâneos à frente...',
      'A Parte 1 da Campanha foi concluída com sucesso militar.',
    ],
    bulletPoints: [
      'Setor 01 (Perímetro Inicial): Limpo',
      'Setor 02 (Complexo Industrial): Neutralizado',
      'Alvo Alfa (Chefe): Eliminado',
    ],
    actionButtonLabel: 'Voltar ao Menu Principal',
    secondaryButtonLabel: 'Jogar Novamente',
  },
};

export function getCampaignLore(id: string): CampaignLoreScreen | undefined {
  return CAMPAIGN_LORE[id];
}
