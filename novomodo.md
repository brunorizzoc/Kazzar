# KAZZAR — Planejamento do Novo Modo: Operação Base (Shoot & Loot)

> **Status Atual:** Camada 0 (Planejamento arquitetural + Destaque oficial no Menu Principal)  
> **Visão:** Transformar Kazzar de uma campanha linear em um **Extraction Shooter Tático com Base Evoluível**, onde o jogador nasce na sua própria Base Segura, monta seu equipamento, parte para **Runs** de risco/recompensa, extrai recursos/sucata/armas e evolui continuamente sua Base, Operador e Arsenal.

---

## 1. Diagnóstico Técnico do Projeto Atual

Uma auditoria completa no código atual (`src/engine/*`, `src/data/*`, `src/types/*`, `src/ui/*`) mostra que Kazzar já possui **~65% da fundação técnica necessária** para o Modo Base, além de pontos específicos que precisam ser estendidos com cuidado para manter arquitetura modular, save seguro e 60 FPS no desktop e mobile.

### 1.1 O que já existe e será reaproveitado diretamente

| Sistema / Arquivo | O que já entrega hoje | Aproveitamento no Modo Base |
| --- | --- | --- |
| **Save JSON & Stash** (`src/types/save.ts`, `src/engine/save.ts`) | Save versionado (`CAMPAIGN_SAVE_VERSION = 3`), sanitização defensiva, Export/Import JSON e campo **`stash?: SavedBackpackItem[]`** já reservado no schema. | Base pronta para persistir `baseMode` em JSON separado ou acoplado com migração segura, sem quebrar a Campanha Linear. |
| **Catálogo de Itens & Sucata** (`src/data/items.ts`) | 4 slots de equipamento (`helmet`, `vest`, `gloves`, `boots`) com Tiers 1–2 e item **`sucata`** (*"Componentes eletrônicos e ligas metálicas úteis para evoluir a Base"*). | `sucata` passa a ser o material central de evolução da Base junto de novos materiais e valores de venda/desmonte. |
| **Balanceamento Centralizado** (`src/data/balance.ts`) | `BALANCE_CONFIG` e `computePlayerDerivedStats()` calculam HP, redução de dano, velocidade, fôlego e velocidade de recarga a partir do equipamento equipado (sem salvar stats derivados). | Fórmulas de custo de módulos da Base, pesos de loot por zona de risco e penalidades de morte entrarão todos em `BALANCE_CONFIG`. |
| **Preview 3D do Operador & Armas** (`src/engine/weaponShowcase.ts`, `operatorShowcase` em `screens.ts`) | Paperdoll tático com render 3D em tempo real das 4 peças de equipamento e preview 3D rotativo das 4 armas. | Reaproveitado nas telas de **Cofre / Loadout** e **Oficina / Armeiro** dentro da Base. |
| **Motor 3D, Mapas e Assets** (`src/engine/sceneBuilders.ts`, `assetSpawner.ts`, `terrain.ts`) | Prédios com teto cutaway, caixas vasculháveis (`[F]`), fogueiras, barricadas, zonas de extração com progresso e sinalizador, clima, dia/noite e relevo. | O cenário da **Base Segura** usará o mesmo pipeline modular de construções, fogueira central e bancadas interativas `[F]`. |
| **Combate, IA & Performance** (`src/engine/game.ts`, `ai.ts`, `renderer.ts`) | Dual-camera (3ª pessoa isométrica + 1ª pessoa + sniper scope), `NavField` com atualização incremental (`refreshArea`), `prewarmSceneShaders()` e HUD touch mobile completo. | Runs de extração herdam o combate já afinado e livre de engasgos na primeira explosão/efeito. |

### 1.2 Lacunas atuais que o Novo Modo resolve

1. **Economia e Progressão Persistente Inexistentes:** Na Campanha atual, o jogador recebe as 4 armas prontas por setor e o `stash` ainda não possui tela nem transferência com a mochila. Falta moeda de troca (ex.: **Créditos / Sucata / Peças Médicas**) e valor de compra/venda/desmonte de itens.
2. **Risco & Recompensa de Extração:** Na Campanha, morrer no setor mantém metade da mochila e reinicia no mesmo setor. No **Modo Base**, o jogador precisa decidir **o que levar do Cofre para a Run**: se extrair vivo, tudo o que coletou volta para o Cofre; se cair em combate (KIA), perde o loot da Run e equipamentos não protegidos.
3. **Espaço Físico Seguro (Hub Jogável):** Ainda não existe um mapa sem inimigos onde o jogador caminha livremente, testa armas, cozinha na fogueira, acessa seu Cofre e escolhe a próxima Zona de Incursão.
4. **Módulos da Base & Desbloqueio de Arsenal:** Falta transformar o progresso em camadas de infraestrutura (Gerador, Armazém/Cofre, Oficina, Enfermaria, Rádio/Radar) que geram vantagens reais no loop de jogo.
5. **Diagnóstico de Menu (Resolvido nesta etapa):** Anteriormente o Novo Modo ficava escondido em um botão apagado no topo (`Novo Modo · Em Breve`). Agora passa a ser o **destaque principal do menu**, com painel dedicado apresentando o conceito, camadas e status de preparação do jogador.

---

## 2. Visão de Gameplay & Core Loop ("Operação Base")

> **Referências estruturais (sem copiar):** A tensão de *"preparar loadout -> arriscar na zona hostil -> decidir entre extrair seguro ou avançar por mais loot -> voltar vivo para melhorar o abrigo"* de jogos como *Escape from Tarkov* e *Deadside*, adaptada para sessões dinâmicas de 5 a 12 minutos no Kazzar.

### Core Loop em 7 passos

1. **Nascer na Base Segura:** O operador inicia no Abrigo (Safe Zone), com vida/estamina restauradas conforme o nível da Enfermaria.
2. **Gerenciar Cofre & Loadout:** No **Armário/Cofre**, o jogador escolhe arma(s), munição, granadas, consumíveis e equipamentos (capacete, colete, luvas, botas) para levar na Mochila da Run — sabendo que tudo o que levar está em risco (exceto o que ficar no Cofre ou no bolso seguro).
3. **Escolher Zona de Incursão (Run):** Na **Mesa Tática / Rádio**, seleciona um setor ativo (risco Baixo, Médio, Alto ou Noturno), vendo ameaças, tipos de loot predominantes e pontos de extração.
4. **Explorar, Combater & Lootear:** Na Run, o jogador enfrenta infectados, saqueadores armados, fauna e chefes eventuais, vasculha caixas `[F]`, coleta `sucata`, componentes, equipamentos e armas.
5. **Decisão Tática (Extrair vs Ganância):** A mochila tem slots limitados (expansíveis via upgrades). Quando estiver pesado ou ferido, o jogador deve alcançar uma **Zona de Extração** ativa e sobreviver à contagem regressiva.
6. **Retorno à Base (Extração ou Queda):**
   - **Extraiu com sucesso:** Todo o loot da mochila e equipamentos recuperados são transferidos ao **Cofre da Base**, gerando XP/reputação e recursos.
   - **Caiu em combate (KIA):** Retorna à Base ferido, perde os itens não protegidos levados/coletados na Run, mas mantém sua Base, Módulos evoluídos, Créditos guardados e o que ficou seguro no Cofre.
7. **Evoluir Base, Operador e Arsenal:** Usa `sucata`, materiais e Créditos acumulados para subir o nível dos módulos da Base, desbloquear armas melhores, ampliar o Cofre/Mochila e partir para Zonas mais lucrativas.

---

## 3. Arquitetura em Camadas (Roadmap de Evolução)

Para evitar escopo monolítico e garantir que cada entrega seja jogável, testável e segura para o save, o desenvolvimento será dividido em **5 Camadas incrementais**:

### Camada 0 — Planejamento & Destaque no Menu *(Etapa Atual)*
- Criação deste blueprint técnico (`novomodo.md`).
- Promoção do **Modo Base · Extração** como destaque principal no Menu Principal, com subview dedicada explicando o loop, exibindo o roadmap de camadas e preparando a entrada futura para a Base.
- Otimizações de estabilidade e performance em combate (pré-compilação de shaders na carga de cenário e atualização incremental do `NavField` em explosões).

### Camada 1 — Base Segura Jogável (3D) + Primeira Run de Extração
- **Mapa da Base (`base_outpost`):** Galpão fortificado seguro (zero inimigos), iluminação quente com fogueira, cerca perimetral e 3 estações interativas com `[F]`:
  1. **Armário / Cofre (`Stash`):** Transferência bidirecional simples entre `Cofre` (persistente) e `Mochila/Equipamento` de saída.
  2. **Bancada de Arsenal:** Escolher arma inicial desbloqueada (começa apenas com `Pistola K-9` na Camada 2/3, ou subset inicial).
  3. **Portão de Incursão:** Inicia a **Run 01 (Perímetro Rural - Extração)**.
- **Fluxo completo Ida e Volta:** Sair da Base -> Lootear e sobreviver na Run -> Extrair -> Voltar automaticamente para dentro da Base com os itens preservados no JSON.

### Camada 2 — Módulos da Base & Economia de Recursos
- Introdução de **Créditos (K$)**, venda/desmonte de itens repetidos em **`sucata`** e **5 Módulos da Base (Níveis 1 a 5)** construídos e evoluídos visualmente no mapa da Base:
  1. **Armazém / Cofre:** Aumenta a capacidade de slots do Cofre na Base (`20 -> 32 -> 48 -> 64 -> 84 slots`).
  2. **Oficina / Armeiro:** Reduz custo de munição, libera craft básico (bandagem, pacote de balas, granada) e melhora armas.
  3. **Enfermaria:** Cura passiva/gratuita ao retornar à Base e bônus de HP/recuperação pós-Run.
  4. **Gerador & Rádio:** Desbloqueia Zonas de Run mais avançadas, reduz tempo de extração e revela caixas/extrações no mapa.
  5. **Bancada de Carga (Mochila Tática):** Aumenta os slots da mochila levada para as Runs (`8 -> 12 -> 16 -> 20 -> 24 slots`, já previsto em `BALANCE_CONFIG.backpack.maxUpgradeableSlots = 24`).

### Camada 3 — Arsenal Progressivo, Customização & Novos Tiers de Gear
- **Desbloqueio gradual de armas:** Jogador inicia com `Pistola K-9`; desbloqueia/compra ou resgata em campo `Escopeta M-4`, `Carabina VX` e `Sniper SR-7` (e futuras SMGs/LMGs).
- **Melhoria / Calibração na Oficina (Nível +0 a +3):** Ajuste fino de cadência, controle de recuo ou velocidade de recarga consumindo `sucata` + `Créditos` (fórmulas em `BALANCE_CONFIG`).
- **Raridades e Novos Itens:** Comum, Tático, Militar, Protótipo — novos materiais (Placa Balística, Kit Eletrônico, Núcleo Mutante) e equipamentos Tier 3.
- **Estande de Tiro na Base:** Alvos reativos dentro da Base para testar armas e upgrades antes de sair para a Run.

### Camada 4 — Zonas Multi-Risco, Extrações Dinâmicas & Risco Real (Hardcore Leve)
- **Seletor de Zonas na Mesa Tática:**
  - *Zona Verde (Subúrbio):* Baixo risco, loot básico (`sucata`, bandagens, Tier 1).
  - *Zona Amarela (Complexo Industrial):* Guardas armados, barris, peças raras e Tier 2.
  - *Zona Vermelha (Represa / Porto Noturno):* Chefes patrulhando, clima severo, melhor loot e alta recompensa.
- **Mecânica de Risco Controlado:**
  - **Compartimento Seguro (2 a 4 slots):** Itens ali dentro nunca são perdidos ao morrer (inspirado no container seguro de extraction shooters).
  - **Morte em Run (KIA):** Perde itens soltos da mochila e armas/armaduras levadas sem seguro, evitando frustração extrema com sistema opcional de **Seguro por Créditos** antes da incursão.
  - **Cronômetro de Incursão + Múltiplos Pontos de Extração:** Não exige limpar 100% do mapa — extrair é uma escolha tática disponível após o tempo mínimo ou objetivo local.

### Camada 5 — Contratos, Progressão de Operador, Eventos & Cloud Save
- **Nível do Operador & Perks Passivos:** XP obtido por extração, abates e exploração desbloqueia vantagens (ex.: +velocidade de vasculhar caixas, +capacidade de carga).
- **Contratos Diários / Missões na Base:** Ex.: *"Traga 4x Sucata do Complexo Industrial"*, *"Extraia sem usar Kit Médico"*, *"Abata um Alvo Blindado e extraia"*.
- **Cloud Save JSON (Firebase Auth Google + Firestore):** Conforme diretriz do projeto, exportação/sincronização do save JSON completo em um campo único versionado com comparação por `updatedAt` (Local vs Nuvem) para o jogador escolher qual progresso manter.

---

## 4. Layout Espacial Planejado da Base Segura

A Base será um mapa compacto (~`900 × 900` unidades de mundo) cercado por muros e refletores, dividido em zonas funcionais claras:

```
+-------------------------------------------------------------------+
|  [MURO NORTE]        TORRE DE RÁDIO / GERADOR (Nível 1..5)        |
|                             [F] Painel de Zonas & Radar           |
|                                                                   |
|   ENFERMARIA (Maca + Luz)                 OFICINA / ARMEIRO       |
|   [F] Estabilizar / Craft Med             [F] Craft / Upgrades    |
|                                                                   |
|              FOGUEIRA CENTRAL (Spawn Seguro + Assar Carne)        |
|                                                                   |
|   ARMÁRIO / COFRE (Stash)                 ESTANDE DE TIRO         |
|   [F] Gerenciar Cofre & Loadout           (Alvos de calibração)   |
|                                                                   |
|  [PORTÃO SUL]  ====>  [F] INICIAR INCURSÃO (Selecionar Zona)      |
+-------------------------------------------------------------------+
```

**Regras de UX na Base:**
- Armas podem ser sacadas/testadas no Estande, mas não causam dano fora dele.
- O HUD na Base exibe Créditos (`K$`), `Sucata`, Capacidade do Cofre e Botão rápido de **Expedição / Inventário**.
- No Mobile, cada estação próxima exibe um botão de interação destacado `[F]` sem poluir a tela.

---

## 5. Arquitetura de Dados & Save JSON Versionado

Para preservar 100% a compatibilidade com saves existentes da Campanha Linear (`CAMPAIGN_SAVE_VERSION = 3` em `src/types/save.ts`), o Modo Base terá um bloco dedicado e sanitizado dentro do mesmo JSON ou em chave própria migrada automaticamente.

### Proposta de Schema (`BaseModeSaveData`)

```ts
export type BaseModuleId =
  | 'stash'       // Armazém / Cofre
  | 'workshop'    // Oficina / Armeiro
  | 'infirmary'   // Enfermaria
  | 'generator'   // Gerador & Rádio
  | 'tacticalRig';// Bancada de Mochila

export interface BaseModeSaveData {
  version: number; // inicia em 1
  updatedAt: string;
  credits: number;
  operatorXp: number;
  operatorLevel: number;
  modules: Record<BaseModuleId, number>; // nível 1..5
  unlockedWeapons: WeaponId[];
  weaponUpgradeLevels: Partial<Record<WeaponId, number>>; // +0..+3
  stash: SavedBackpackItem[];            // cofre persistente da Base
  stashEquipmentPool: BackpackItemId[];  // peças extras guardadas
  loadout: {
    activeWeapons: WeaponId[];
    equipment: SavedEquipment;
    beltItems: SavedBackpackItem[];      // itens levados para a Run
    securePocket: SavedBackpackItem[];   // protegidos contra KIA
  };
  metrics: {
    runsStarted: number;
    runsExtracted: number;
    runsFailed: number;
    totalLootValueExtracted: number;
    totalScrapCollected: number;
  };
}
```

### Regras de Integridade do Save
- **Fonte única da verdade:** nunca salvar HP final calculado, redução de dano ou velocidade final — tudo sempre recalculado via `computePlayerDerivedStats(equipment, buffs, baseModules)` em `src/data/balance.ts`.
- **Save atômico pós-evento:** gravar no `localStorage` ao entrar/sair da Base, ao evoluir módulo, ao transferir do Cofre e ao extrair/morrer na Run (evitando perda em refresh acidental).
- **Export/Import JSON único:** o arquivo `kazzar-progresso.json` continuará exportando Campanha + Modo Base juntos, com sanitização estrita na importação.

---

## 6. Fórmulas de Balanceamento (`BALANCE_CONFIG`)

Todas as curvas ficarão centralizadas em `src/data/balance.ts`:

1. **Custo de Evolução dos Módulos (Nível `L -> L+1`):**
   - `scrapCost = baseScrap * Math.round(Math.pow(1.65, L - 1))`
   - `creditCost = baseCredits * Math.round(Math.pow(1.75, L - 1))`
   - *Objetivo:* Nível 1 -> 2 acessível após 1–2 Runs bem-sucedidas; Nível 4 -> 5 exigindo incursões em zonas médias/altas.
2. **Capacidade Progressiva:**
   - **Cofre (`stash`):** `20 + (nivel - 1) * 16` slots (`20, 36, 52, 68, 84`).
   - **Mochila de Run (`tacticalRig`):** `8 + (nivel - 1) * 4` slots (`8, 12, 16, 20, 24`).
   - **Bolso Seguro (`securePocket`):** `1` slot inicial + `1` no nível 3 de `tacticalRig` + `1` no nível 5 (`máx. 3 slots`).
3. **Multiplicador de Risco por Zona:**
   - **Zona Verde:** `1.0x` HP/Dano inimigo · `1.0x` valor de loot · `0` chefes.
   - **Zona Amarela:** `1.28x` ameaça · `1.65x` chance de `sucata`/Tier 2 · extração com defesa curta.
   - **Zona Vermelha (Noturna):** `1.55x` ameaça · `2.4x` loot raro e drops exclusivos de chefes.
4. **Regra de Extração vs Queda:**
   - **Extração bem-sucedida:** 100% da mochila + bônus de XP de sobrevivência (`+25%`).
   - **Queda (KIA):** itens no `securePocket` permanecem intactos; itens não segurados na mochila são perdidos; módulos e `stash` da Base nunca regridem.

---

## 7. Diretrizes de Performance, Áudio & UI/UX

- **Zero engasgos em combate:** manter `prewarmSceneShaders()` ao carregar Base ou Zona de Run e usar `NavField.refreshArea()` para qualquer elemento destrutível, garantindo zero compile hitches em PCs modestos.
- **Instancing & Reuso:** todas as caixas, barris, projéteis e marcas da Base e das Runs compartilham geometrias/materiais em `sceneBuilders.ts`.
- **UI Limpa e Responsiva:** painéis de Cofre, Oficina e Mesa Tática seguem o padrão já consolidado da Mochila (abas separadas no Mobile, layout em colunas no Desktop, modais de confirmação para venda/desmonte/reset e tradução consistente em `pt-BR`).
- **Feedback Claro:** sons distintos para evolução de módulo, transferência de item, extração iniciada/concluída e alerta de perda de equipamento não segurado.

---

## 8. Próximos Passos Recomendados (Implementação)

1. **[FEITO NESTA ENTREGA]** Consolidar este plano em `novomodo.md` e promover o **Modo Base · Extração** como destaque visual no Menu Principal com tela de briefing/preparação.
2. **Próxima entrega (Camada 1):** Criar `src/types/baseMode.ts`, `src/data/baseConfig.ts`, o mapa seguro `base_outpost` em `worldGen.ts` e a primeira **Run de Extração** conectada ao `stash` já existente em `save.ts`.
3. **Entrega seguinte (Camada 2):** Implementar UI de **Cofre + Bancada de Módulos** e loop de economia (`Créditos` + `Sucata`).
