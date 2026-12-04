# TABELA DE TAMANHOS E MULTIPLICADORES 3D (BASE: ALTURA DO PLAYER = 1.0)

Regra geral: `escalaFinal = (playerHeight * heightMultiplier) / rawHeight`
Com jitter de ±10% em assets orgânicos (vegetação, animais).

## 1. PEQUENOS PROPS E OBJETOS BAIXOS
- fogueira: 0.30
- bau: 0.42
- caixa: 0.45
- tomateiro: 0.55
- bike: 0.62
- troncogrande: 0.55
- troncos: 0.50

## 2. MOBILIÁRIO URBANO, CERCAS E SINALIZAÇÃO
- banco: 0.52
- cerca: 0.75
- poco: 0.85
- placapare: 1.25
- placaatencao: 1.25
- calcada: 0.12 (sem colisão sólida)

## 3. ANIMAIS E PLANTAÇÕES
- dog: 0.45
- raposa: 0.42
- iena: 0.55
- lobo: 0.60
- leao: 0.72
- veado: 0.88
- burro: 0.85
- vaca: 0.92
- cavalo: 1.05
- milharal: 1.25 (sem colisão sólida)

## 4. VEÍCULOS, EMBARCAÇÕES E FERROVIÁRIO
- barco: 0.85
- bote: 0.65
- carroca: 1.15
- jeep: 1.25
- tank: 1.55
- semaforo: 2.35
- vagao: 2.25
- trem: 2.40
- locomotiva: 2.55

## 5. CONSTRUÇÕES E ESTRUTURAS ALTAS
- casafechada: 2.60
- celeiro: 3.10
- celeirofechado: 3.10
- prediofechado: 3.60
- caixadagua: 3.80
- silo: 4.40
- moinho: 4.80

## 6. ÁRVORES
- coqueiro: 3.40
- arvoremorta: 3.20
- arvore: 3.50 (colisão apenas na base do tronco)
