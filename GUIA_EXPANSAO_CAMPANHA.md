# Guia de Expansão da Campanha — Kazzar

Este documento serve como referência técnica e guia operacional para estender o modo **História (Campanha)** do **Kazzar** com novos mapas sequenciais (Setor 04, Setor 05, etc., seguindo o padrão já ativo nos Setores 01, 02 e 03), novas telas narrativas de lore, novos inimigos e chefes, mantendo 100% de compatibilidade com os modelos `.glb` catalogados na pasta `/assets`, o sistema de colisões, a persistência de inventário e a estética tática da engine.

---

## 1. Arquitetura da Campanha Linear

A campanha é gerenciada de forma orientada a dados e eventos no frontend, dividida em módulos desacoplados:

```
src/
├── data/
│   ├── campaignLore.ts       <-- Central de textos, artes e tempos das telas de Lore
│   ├── levels.ts             <-- Configuração dos Setores/Fases e sequenciamento (nextLevelId)
│   ├── enemies.ts            <-- Definições de inimigos (stats, HP, dano, cores, chefe)
│   └── weapons.ts            <-- Armamentos, cadência e munições
├── engine/
│   ├── game.ts               <-- Motor principal: gerencia transições, spawn de Boss e persistência
│   ├── world.ts              <-- Geração procedural de terreno, estradas, trilhos e colisores
│   ├── assetSpawner.ts       <-- Carregador dos .glb com escala proporcional e colisões
│   └── sceneBuilders.ts      <-- Montagem da cena 3D (Three.js), luzes e sincronização de rigs
└── ui/
    └── screens.ts            <-- Telas de menu, HUD (barra de chefe) e modal de narrativa
```

### 1.1 Configuração de Fases (`src/data/levels.ts`)
Cada fase é um objeto `LevelConfig`. A progressão linear é definida pelo encadeamento do campo `nextLevelId`:

```typescript
export interface LevelConfig {
  id: string;                     // Identificador único (ex: 'sector_01', 'sector_02', 'sector_03')
  sectorCode: string;             // Texto exibido na HUD (ex: 'Setor 01', 'Setor 02')
  name: string;                   // Nome da fase (ex: 'Perímetro Inicial', 'Complexo Industrial')
  subtitle: string;               // Subtítulo tático (ex: 'Zona Contaminada & Pátio Ferroviário')
  description: string;            // Descrição da missão
  seed: number;                   // Seed determinística do mapa
  worldSize: number;              // Tamanho do mapa em unidades (ex: 2400 a 3000)
  tileSize: number;               // Tamanho do grid (padrão: 80)
  spawn: Vec2;                    // Coordenadas de spawn do operador { x, y }
  extraction: Vec2;               // Ponto de extração { x, y }
  extractionRadius: number;       // Raio da zona de extração (ex: 110)
  extractionDuration: number;     // Segundos dentro da zona para extrair (padrão: 3)
  buildingCount: number;          // Quantidade de construções no setor
  treeCount: number;              // Quantidade de árvores
  rockCount: number;              // Quantidade de rochas
  enemyCount: number;             // Quantidade de inimigos comuns a eliminar
  enemyDistribution: Array<{      // Probabilidade de spawn dos tipos de inimigos
    kind: EnemyKind;
    weight: number;
  }>;
  enemyHpMult?: number;           // Multiplicador de HP dos inimigos comuns (ex: 1.0, 1.8, 2.35)
  enemySpeedMult?: number;        // Multiplicador de velocidade (ex: 1.0, 1.15, 1.24)
  enemyScaleMult?: number;        // Multiplicador de escala visual/hitbox (ex: 1.0, 1.14, 1.18)
  weather?: WeatherKind;          // Clima forçado ('normal' | 'drizzle' | 'heavy_rain' | 'snow')
  loadout: LoadoutPreset;         // Armamento e munição caso iniciado do zero
  layoutType?: 'perimeter' | 'industrial' | 'hydro_plant' | 'underground' | string; // Variação do cenário
  stageIndex: number;             // Número sequencial da fase (1, 2, 3...)
  nextLevelId?: string;           // Próximo setor da campanha ('sector_02', 'sector_03', 'sector_04'...)
  interludeLoreId?: string;       // ID da tela de lore ao concluir o setor e ir para nextLevelId
  epilogueLoreId?: string;        // ID da tela de encerramento caso não haja nextLevelId
  hasBoss?: boolean;              // Indica se a fase possui combate com Chefe
  bossSpawnKillCount?: number;    // Quantos inimigos comuns abater para invocar o Chefe (ex: 26)
  bossConfig?: {                  // Configuração orientada a dados do Chefe da fase
    kind: EnemyKind;
    name: string;
    hp: number;
    speed: number;
    meleeDamage: number;
    projectileDamage: number;
    projectileSpeed: number;
    fireCooldownRange: [number, number];
    spawnPos: Vec2;
  };
}
```

### 1.2 Sistema de Telas Narrativas de Lore (`src/data/campaignLore.ts`)
Todas as telas narrativas (introduções, interlúdios entre mapas e encerramentos) ficam centralizadas em `CAMPAIGN_LORE`.

```typescript
export interface CampaignLoreScreen {
  id: string;                                                    // ID da tela
  stage: 'before_map1' | 'between_map1_and_map2' | 'after_boss'; // Etapa da campanha
  chapterKicker: string;                                         // Tag militar superior (mono, amarelo/âmbar)
  title: string;                                                 // Título principal em Oswald
  subtitle: string;                                              // Subtítulo de contexto
  paragraphs: string[];                                          // Parágrafos de texto da história
  bulletPoints?: string[];                                       // Objetivos e avisos táticos
  imageUrl?: string;                                             // Imagem/arte opcional (ex: '/assets/arte_setor02.png')
  autoAdvanceSeconds?: number;                                   // 0 para avanço manual, ou segundos com barra de progresso
  actionButtonLabel: string;                                     // Texto do botão principal (ex: 'Adentrar o Setor')
  secondaryButtonLabel?: string;                                 // Texto do botão secundário (ex: 'Voltar ao Menu')
}
```

- **Se houver imagem:** ela é exibida em moldura cinematográfica no topo do modal.
- **Se NÃO houver imagem:** o layout se autoajusta perfeitamente, exibindo tipografia limpa, contrastante e confortável sobre o fundo preto/escuro militar.
- **Interação:** O jogador pode avançar a qualquer momento pressionando **Espaço**, **Enter** ou clicando no botão de ação.

### 1.3 Preservação do Jogador Entre Fases (`src/engine/game.ts`)
Na conclusão de uma fase (`advanceToNextSector`):
1. O jogo interrompe os loops de inputs temporariamente e emite o áudio de vitória.
2. A tela de lore correspondente é exibida (ex: `interlude_sector_01_to_02`).
3. Ao avançar na tela, a função `launchSector(nextLevelId, true)` é chamada com `preservePlayer = true`:
   - **HP:** Preservado (com bônus de recuperação de campo de +20 HP até o máximo).
   - **Armamento & Munição:** Todo o carregador atual e a munição reserva são mantidos.
   - **Kits Médicos e Granadas:** Mantidos do setor anterior.
   - **Estatísticas da Partida:** Mantidas e acumuladas para o debrief final do jogador.
   - **Cenário:** O novo mapa é instanciado em Three.js de forma transparente via `ensureWorldBuilt(world)`.

### 1.4 Lógica de Invocação de Chefe (Boss)
No Mapa 2 (e futuros mapas com chefe):
1. O jogador elimina a quantidade necessária de inimigos comuns (`bossSpawnKillCount: 20`).
2. A engine dispara `spawnBoss()`:
   - Instancia a entidade com `kind: 'boss_alfa'`, escala aumentada (ex: 1.95x), HP elevado (38 HP) e corrompida visualmente.
   - Toca áudio de rugido/alarme e tremor de câmera (`shake = 0.55`).
   - Ativa a **Barra de Vida do Chefe** no topo central da tela (`#boss-bar-wrap`), exibindo o nome "ALVO ALFA", a porcentagem de vida e uma aura pulsante de perigo.
   - Atualiza o objetivo na HUD para `⚠ Aniquile o Alvo Alfa (Chefe)!`.
3. Quando o Chefe morre:
   - Partículas maciças de explosão e sangue são emitidas.
   - A barra do Chefe se esvazia.
   - O jogo dispara `finishRun(true)`, apresentando a tela de vitória conclusiva (`epilogue_campaign_part1`) com resumo de combate (Kills, Precisão, Dano e Tempo).

---

## 2. Como Adicionar Novas Fases e Telas de Lore

> **Status Atual:** Os Setores **01 (Perímetro Inicial)**, **02 (Complexo Industrial — Alvo Alfa)** e **03 (Usina Hidrelétrica — Alvo Beta)** já estão ativos e encadeados. Para criar o **Setor 04** e encadeá-lo após o Setor 03:

### Passo 1: Adicionar a Lore em `src/data/campaignLore.ts`
Adicione duas entradas:
1. `interlude_sector_03_to_04`: tela de transição exibida ao derrotar o chefe Alvo Beta e extrair do Setor 03.
2. `epilogue_campaign_part2` (ou atualize `epilogueLoreId` na última fase).

Exemplo:
```typescript
interlude_sector_02_to_03: {
  id: 'interlude_sector_02_to_03',
  stage: 'between_map1_and_map2',
  chapterKicker: 'CONEXÃO REESTABELECIDA // CANAL DE EVACUAÇÃO',
  title: 'SETOR 03 — USINA HIDROELÉTRICA',
  subtitle: 'REPRESA SUBTERRÂNEA',
  paragraphs: [
    'O Alvo Alfa foi abatido, mas os dados recuperados de seu transmissor apontam para a velha usina na represa.',
    'Os infectados aquáticos e operadores corrompidos tomaram as comportas e os túneis da geradora.',
    'Prossiga com cautela e vasculhe munição pesada antes de enfrentar o novo ninho.',
  ],
  bulletPoints: [
    'Objetivo: Eliminar 25 mutantes anfíbios',
    'Ameaça: Alvo Beta (Comandante Hidrelétrico)',
  ],
  actionButtonLabel: 'Adentrar a Usina Hidroelétrica',
}
```

### Passo 2: Atualizar o Encadeamento em `src/data/levels.ts`
No `sector_02`, adicione `nextLevelId: 'sector_03'`, e declare o `sector_03`:
```typescript
{
  id: 'sector_03',
  sectorCode: 'Setor 03',
  name: 'Usina Hidroelétrica',
  subtitle: 'Represa & Túneis de Turbina',
  description: 'Elimine os mutantes nas comportas e neutralize o Alvo Beta.',
  seed: 88,
  worldSize: 2800,
  tileSize: 80,
  spawn: { x: 300, y: 1400 },
  extraction: { x: 2500, y: 1400 },
  extractionRadius: 110,
  extractionDuration: 3,
  buildingCount: 9,
  treeCount: 50,
  rockCount: 40,
  enemyCount: 25,
  enemyDistribution: [
    { kind: 'shambler', weight: 2 },
    { kind: 'shooter', weight: 3 },
    { kind: 'tank', weight: 2 },
  ],
  loadout: {
    startingWeapons: [{ id: 'pistola_k9', reserveAmmo: 90 }],
    startingMedkits: 1,
  },
  layoutType: 'hydro_plant',
  stageIndex: 3,
  hasBoss: true,
  bossSpawnKillCount: 25,
}
```

### Passo 3: Decorar o Cenário em `src/engine/world.ts`, `src/engine/textures.ts`, `src/engine/sceneBuilders.ts` e `src/engine/renderer.ts`
**Regra de Diversidade Radical:** Cada novo mapa (`layoutType`) **deve** ter topografia, bioma, clima, iluminação, vegetação e conjunto de modelos `.glb` completamente diferentes dos mapas anteriores (por exemplo: alternando presença/ausência e posição de estradas, rios, ferrovias, paletas de solo/neblina e marcos exclusivos como celeiros/milharais vs trens/prédios vs represa/barcos). Utilize os assets já existentes no catálogo (`bote.glb`, `barco1-2.glb`, `caixadagua.glb`, `silo1-2.glb`, `moinho.glb`, `poco.glb`, `calcada1-2.glb`, `milharal1-5.glb`, `tomateiro.glb`, `carroca1-2.glb`, `trem.glb`, `vagao1-5.glb`, etc.).

---

## 3. Catálogo Rápido de Assets 3D Disponíveis (`/assets`)

Todos os modelos abaixo possuem suporte nativo no `assetSpawner.ts` com colisão e escala calculadas automaticamente:

| Categoria | Modelos Disponíveis (.glb) | Aplicações Recomendadas |
|---|---|---|
| **Vegetação** | `arvore1-3`, `arvoremorta1-4`, `coqueiro1-2`, `milharal1-5`, `tomateiro`, `troncogrande`, `troncos` | Matas, zonas queimadas, pântanos, plantações rurais e clareiras. |
| **Construções** | `casafechada`, `celeiro`, `celeirofechado`, `prediofechado1-4`, `silo1-2`, `moinho`, `poco`, `caixadagua` | Postos militares, fazendas, galpões industriais e vilas abandonadas. |
| **Infraestrutura** | `cerca`, `calcada1-2`, `fogueira`, `semaforo`, `placaatencao`, `placapare` | Ruas, cruzamentos, barreiras perimetrais e acampamentos. |
| **Transporte** | `bike`, `jeep`, `tank`, `carroca1-2`, `locomotiva`, `trem`, `vagao1-5`, `barco1-2`, `bote` | Bloqueios militares pesados, pátios de trem, rios e estradas. |
| **Props & Carga** | `banco1-2`, `bau1-2`, `caixa1-2`, `barril` (explosivo/óleo) | Depósitos, postos de saque e obstáculos táticos. |
| **Fauna & Ameaças**| `dog1-2`, `vaca1-2`, `burro`, `cavalo`, `veado`, `lobo`, `leao`, `iena`, `raposa` | Vida selvagem neutra ou predadores hostis. |

---

## 4. Template de Prompt para Criação dos Próximos Mapas

Copie, preencha as variáveis entre `<...>` e envie ao assistente para solicitar a implementação do próximo mapa mantendo 100% de compatibilidade técnica:

```markdown
Atue como Engenheiro de Jogos Sênior e Game Designer da engine do Kazzar.
Preciso implementar o próximo mapa da Campanha linear (Mapa <NÚMERO_DA_FASE> — Setor <CÓDIGO>):

### 1. Dados Gerais da Fase
- ID da Fase: `<ex: sector_03>`
- Nome da Fase: `<ex: Usina Hidroelétrica>`
- Código do Setor: `<ex: Setor 03>`
- Subtítulo Tático: `<ex: Represa & Túneis de Turbina>`
- Número da Etapa (stageIndex): `<ex: 3>`
- Fase Anterior que conecta nesta: `<ex: sector_02>`
- Tamanho do Mundo (worldSize): `<ex: 2800>`

### 2. Cenário e Assets 3D (.glb)
Utilize exclusivamente os modelos catalogados da pasta `assets/`:
- Estruturas e Prédios: `<ex: prediofechado1-4, caixadagua, poco, moinho>`
- Veículos e Bloqueios: `<ex: tank, jeep, barco1-2, bote no rio, vagao>`
- Props e Perímetro: `<ex: caixa1-2, bau1-2, cerca, placaatencao, semaforo, barris explosivos>`
- Vegetação: `<ex: arvoremorta1-4, arvore1-3, troncos>`

### 3. Objetivos e Dificuldade
- Quantidade de Inimigos Comuns: `<ex: 25 infectados>`
- Distribuição de Inimigos: `<ex: 40% Shamblers reforçados, 35% Atiradores, 25% Brutamontes>`
- Tem Chefe? `<Sim / Não>`
  - Nome do Chefe: `<ex: Alvo Beta>`
  - Gatilho de Spawn: `<ex: Ao abater o 25º inimigo comum>`
  - Vida do Chefe: `<ex: 45 HP>`
  - Habilidades/Ataques: `<ex: Disparo tóxico à distância e investida corpo a corpo>`

### 4. Telas Narrativas de Lore
- Tela de Entrada/Interlúdio:
  - Título: `<ex: SETOR 03 — USINA HIDROELÉTRICA>`
  - Subtítulo: `<ex: A REPRESA SUBTERRÂNEA>`
  - Lore: `<Escreva 2 a 3 parágrafos curtos explicando como o jogador chegou aqui e qual a missão>`
  - Bullet Points de Alerta: `<3 itens táticos>`
  - Texto do Botão: `<ex: Adentrar o Setor 03>`
- Tela de Conclusão:
  - Título: `<ex: SETOR 03 CONCLUÍDO>`
  - Lore: `<Breve desfecho e gancho para a próxima fase>`

### 5. Regras Técnicas Obrigatórias
- Mantenha a persistência de inventário, armas e vida trazidos da fase anterior.
- Use as colisões automáticas proporcionais de cada asset.
- Mantenha a barra dedicada de vida do chefe na HUD quando ativo.
- Garanta que a compilação passe sem erros de TypeScript ou Lint.
```
