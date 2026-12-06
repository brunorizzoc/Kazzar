# Manual de Arquitetura da Engine · Kazzar Core Engine

Este documento documenta a tecnologia, padrões arquiteturais e funcionamento interno da engine desenvolvida neste projeto, servindo como guia prático para criar novos jogos (jogos de ação isométrica, shooters em primeira pessoa, RPGs, roguelikes, tower defense, survivor, etc.).

---

## 1. Visão Geral e Filosofia

A engine foi construída sobre princípios de **alto desempenho web, zero alocações por frame (garbage-free loop) e independência de assets pesados**:

- **Linguagem**: TypeScript (tipagem estrita em todas as entidades, snapshots e eventos).
- **Renderização 3D**: [Three.js](https://threejs.org/) com shaders customizados, PBR (Physically Based Rendering), `ACESFilmicToneMapping` e pipeline pós-processamento (`UnrealBloomPass`).
- **Áudio**: Web Audio API com **síntese procedural pura** (sons de tiros, passos, impactos e explosões sintetizados por osciladores, ruído branco e curvas de ganho exponenciais — sem carregar arquivos MP3/WAV pesados).
- **Texturização**: Geração procedural em canvas de ruído simplex/perlin (mapas de terreno, canais de bump e roughness criados em tempo de execução).
- **Interface e HUD**: DOM desacoplado com design reativo orientado a **Snapshots de Estado** unidirecionais.
- **Entrada**: Sistema híbrido completo (Teclado + Mouse com Delta/Pointer Lock + Touch Dual-Stick flutuante para mobile).

---

## 2. Arquitetura em Camadas

A separação de responsabilidades segue o padrão clássico de game engines desacopladas:

```
┌─────────────────────────────────────────────────────────────┐
│                       src/main.ts                           │
│       (Bootstrap, orquestração e wiring dos eventos)        │
└───────────────┬─────────────────────────────┬───────────────┘
                │                             │
                ▼                             ▼
┌───────────────────────────────┐   ┌─────────────────────────┐
│     src/engine/game.ts        │   │   src/ui/screens.ts     │
│  (Loop central, simulação,    ├──►│  (HUD reativo via       │
│   regras, colisão e IA)       │   │   HudSnapshot unidirec.)│
└───────┬───────┬───────┬───────┘   └─────────────────────────┘
        │       │       │
        ▼       │       ▼
┌───────────┐   │   ┌───────────────────────────┐
│src/engine/│   │   │   src/engine/input.ts     │
│ audio.ts  │   │   │(Mouse, Teclado, Touch-Pad)│
└───────────┘   │   └───────────────────────────┘
                ▼
┌───────────────────────────────────────────────┐
│           src/engine/renderer.ts              │
│ (Three.js, Câmera Isométrica/FPS, Instancing) │
└───────┬───────────────────────┬───────────────┘
        │                       │
        ▼                       ▼
┌───────────────┐       ┌───────────────┐
│ sceneBuilders │       │   textures    │
│ (Meshes/Rigs) │       │ (Procedural)  │
└───────────────┘       └───────────────┘
```

---

## 3. Os Sistemas Centrais

### 3.1. Game Loop e Temporização (`src/engine/game.ts`)
- **Loop via `requestAnimationFrame`**: Calcula `dt` (delta time) em segundos com limites de segurança (`min: 0.001s`, `max: 0.05s`) para evitar descontinuidade física ("spiral of death") caso a aba perca foco.
- **Cap de Taxa de Quadros**: Suporta limitação configurável de FPS (30, 60, 120 ou desbloqueado) calculando o intervalo mínimo entre frames.
- **Sub-stepping de Projéteis**: Balas e granadas executam sub-passos fracionados de física (`dt / 4`) para evitar *tunneling* (quando um projétil atravessa um obstáculo ou inimigo sem colidir).

### 3.2. Câmera Dupla: Isométrica vs 1ª Pessoa (`src/engine/renderer.ts`)
A engine possui capacidade nativa de alternar dinamicamente entre duas perspectivas sem reconstruir a cena:

| Perspectiva | FOV | Near Plane | Posicionamento | Controle de Mira |
| :--- | :--- | :--- | :--- | :--- |
| **Isométrica (3ª Pessoa)** | 26° (teleobjetiva) | 6.0 m | Offset orbital `(tx + camOffX, 37, tz + camOffZ)` | Projeção raycast no plano XZ (`screenToWorldAim`) |
| **Primeira Pessoa (1ª Pessoa)** | 75° (grande angular) | 0.08 m | Na altura dos olhos do personagem (`1.62m` / `0.95m`) | Giro direto de yaw e pitch via delta do mouse (`movementX/Y`) |

- **Atualização Dinâmica de Matriz**: Ao alternar via tecla `0` ou botão da interface, `camera.updateProjectionMatrix()` é chamado instantaneamente.
- **Oclusão de Personagem**: Em primeira pessoa, `playerRig.root.visible` é desativado para que a geometria da cabeça/torso não bloqueie a lente da câmera.

### 3.3. Pooling e Instanced Meshes (`MAX_BULLETS`, `MAX_PARTICLES`, `MAX_BLOOD`)
Em vez de instanciar e destruir `THREE.Mesh` a cada tiro (o que causa picos de coleta de lixo e travamentos), a engine usa **InstancedMesh** com buffers estáticos pré-alocados:
- As balas, sangue e partículas usam um único `InstancedMesh`.
- A cada frame, as matrizes de transformação dos objetos ativos são atualizadas via `dummy.position.set(...)`, `dummy.updateMatrix()` e `setMatrixAt(index, dummy.matrix)`.
- `instanceMatrix.needsUpdate = true` é acionado apenas uma vez por lote.

### 3.4. Física e Espaço 2.5D (`WORLD_SCALE = 0.05`)
- **Espaço Lógico (Game Units)**: A lógica do jogo (posições de jogadores, alcance de armas, velocidade de monstros) ocorre em unidades 2D inteiras/reais (ex: mundo de `1400 x 1400`).
- **Conversão Gráfica**: `WORLD_SCALE = 0.05` converte 20 unidades lógicas em 1 metro no espaço do Three.js.
  - `3D X = 2D X * WORLD_SCALE`
  - `3D Z = 2D Y * WORLD_SCALE`
  - `3D Y = Altura (pulo, terreno ou elevação)`
- **Colisão OBB/AABB Rápida**: Construções, caixas, postes, rios e pontes possuem checagens retangulares ou circulares simplificadas em 2D (`src/engine/math.ts`), economizando CPU para que centenas de inimigos possam rodar a 60 FPS até em celulares.

### 3.5. Sistema de Áudio Procedural (`src/engine/audio.ts`)
- Utiliza a API nativa `AudioContext`.
- Sons de disparo combinam osciladores de onda dente-de-serra (`sawtooth`), ruído branco filtrado por passa-faixa (`BiquadFilterNode`) e envelopes exponenciais de ganho (`exponentialRampToValueAtTime`).
- Inclui atenuação espacial por distância: fontes sonoras distantes são atenuadas em relação à posição do jogador na cena.

### 3.6. Sistema Modular de Fases e Campanhas (`src/data/maps/`)
Cada mapa é um arquivo isolado exportando a interface `LevelData`:
- `sector_01.ts`: Quarentena industrial de entrada.
- `sector_02.ts`: Distrito com ponte e rio.
- `sector_03.ts`: Usina com clima de neve e chefe Alfa.
- Adicionar uma nova fase é tão simples quanto criar `src/data/maps/sector_04.ts` e registrá-la no array em `src/data/levels.ts`.

---

## 4. Como Usar esta Engine para Criar Qualquer Jogo

Aqui está o passo a passo para reaproveitar esta engine em um novo projeto (ex: jogo de zumbi, survival, roguelike com masmorras, jogo de naves, etc.):

### Passo 1: Configurar a Câmera e Perspectiva Desejada
Em `src/engine/renderer.ts`:
- Se você quer um jogo **exclusivamente em 1ª Pessoa**: defina `this.firstPerson = true` como padrão e configure a sensibilidade do mouse no `InputManager`.
- Se você quer um jogo **Top-Down (vista de cima)**: mude `camOffX` e `camOffZ` para `0` e aponte a câmera verticalmente com `lookAt(tx, 0, tz)`.
- Se você quer manter a **alternância isométrica/FPS**: a engine já está 100% pronta com as duas perspectivas integradas.

### Passo 2: Criar Novos Mapas
1. Crie um novo arquivo em `src/data/maps/meu_mapa.ts`:
```typescript
import type { LevelData } from '../../types/game';

export const MEU_MAPA: LevelData = {
  id: 'meu_mapa',
  stageIndex: 4,
  sectorCode: 'SETOR 04',
  name: 'Complexo Subterrâneo',
  worldSize: 1500,
  weather: 'normal',
  layoutType: 'industrial',
  spawn: { x: 300, y: 300 },
  extraction: { x: 1200, y: 1200 },
  extractionRadius: 95,
  extractionDuration: 3.5,
  bossId: 'chefe_beta',
  enemyCount: 40,
  enemyWeights: { walker: 18, runner: 14, tank: 5, spitter: 3 },
  // Defina construções, árvores, caixas e obstáculos
  buildings: [],
  crates: [],
  barrels: [],
  trees: [],
  poles: [],
  fences: [],
  vehicles: [],
  fires: [],
};
```
2. Registre seu mapa no array `LEVELS` em `src/data/levels.ts`.

### Passo 3: Criar ou Modificar Armas
No arquivo `src/data/weapons.ts`, declare novos equipamentos com seus atributos:
```typescript
export const WEAPONS: Record<WeaponId, WeaponDef> = {
  minha_arma: {
    id: 'minha_arma',
    name: 'Canhão de Plasma',
    shortName: 'Plasma',
    damage: 85,
    fireInterval: 0.45,
    bulletSpeed: 750,
    bulletLife: 1.2,
    magSize: 12,
    defaultReserve: 48,
    reloadDuration: 2.1,
    bulletColor: '#4eeddb',
    ammoType: 'energia',
    ammoPickupGain: 24,
    // ...
  }
};
```

### Passo 4: Criar Inimigos e Chefes
No arquivo `src/data/enemies.ts`, você pode definir novos arquétipos com parâmetros de velocidade, vida, dano, raio de ataque e comportamento (corpo a corpo, atirador à distância, emboscador ou tanque).

### Passo 5: Customizar Visual e Meshes
Em `src/engine/sceneBuilders.ts`:
- Função `buildCharacterRig`: Permite alterar a malha do personagem, cores das roupas, adicionar armaduras, asas ou acessórios.
- Suporta tanto primitivas procedurais Three.js (esferas, cilindros, caixas) quanto modelos externos `.glb` via `GLTFLoader`.

### Passo 6: Expandir a Interface do Usuário
A UI (`src/ui/screens.ts`) **não contém lógica de jogo**. Ela simplesmente escuta o método `update(snapshot: HudSnapshot)`:
1. Se precisar de uma nova mecânica (ex: Barra de Mana, Tempo Restante, Ouro):
   - Adicione o campo em `HudSnapshot` (`src/types/game.ts`).
   - Preencha o valor em `KazzarGame.emitSnapshot()`.
   - Atualize o elemento DOM em `screens.ts`.

---

## 5. Checklist para Novas Funcionalidades

1. **Adicionar Itens / Coletáveis**: Adicione o tipo em `PickupKind` (`src/types/game.ts`), a malha visual em `renderer.syncPickups` e o efeito da coleta em `game.tryCollectPickup`.
2. **Salvar Progresso**: A persistência já está desacoplada em `src/data/campaignSave.ts` via LocalStorage com suporte a Exportar/Importar JSON.
3. **Multiplayer / Rede**: Como o estado de jogo em `game.ts` é desacoplado do Three.js, os inputs e snapshots podem ser facilmente transmitidos via WebSockets ou WebRTC.

---

## 6. Comandos e Execução

- **Ambiente de Desenvolvimento**: `npm run dev` (inicia Vite na porta 3000 com HMR).
- **Compilação e Verificação**: `npm run build` (validação TypeScript + bundler otimizado para produção).
- **Checagem de Tipos**: `npm run lint` ou `npx tsc --noEmit`.
