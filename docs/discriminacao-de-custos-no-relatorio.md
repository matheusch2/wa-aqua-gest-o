# Divergência de R$ 610,87 no relatório de ciclo — diagnóstico e conserto

Viveiro 2 — Ciclo 2, de 25/08/2026 a 30/11/2026. A folha impressa discriminava
seis categorias que somavam R$ 15.706,44 e, na linha de baixo, dizia
**Custo total R$ 16.317,31**. R$ 610,87 sem explicação na folha.

**Nenhum valor estava errado, nenhum lançamento estava duplicado e nenhum custo
de outro viveiro entrou.** O custo total sempre foi o certo. O que estava
errado era a prestação de contas: o relatório mostrava só as seis maiores
categorias e somava as nove.

Nada de fórmula financeira, de registro no banco ou de cálculo foi alterado.

---

## 1. Causa raiz

Uma linha, em `gerarRelatorioImpressao`:

```js
const _itensCusto = distLista.slice(0, 6);
```

Essa mesma lista cortada alimentava **as duas coisas**: o gráfico de colunas e
a discriminação dos custos embaixo dele.

O custo total nunca saiu dessa lista. Ele vem de outro lugar, trinta linhas
antes, e soma tudo:

```js
const custoTotal = custos.reduce((s, c) => s + Number(c.valor), 0) + custoFixoRateado;
```

Por isso o total estava certo enquanto a lista estava incompleta — e por isso a
diferença aparecia só na folha impressa, e só em quem tem mais de seis
categorias.

### Não é caso de borda

Levantamento na base de produção (somente leitura), em 01/12/2026, sobre os 133
ciclos que têm custo lançado:

| categorias no ciclo | ciclos |
|---|---|
| 1 a 6 | 115 |
| 7 | 5 |
| 8 | 6 |
| 9 | 5 |
| 10 | 1 |
| 19 | 1 |

**18 ciclos — 14% — tinham a discriminação cortada.** O maior tem dezenove
categorias; nesse, a folha mostrava seis.

### Reprodução antes do conserto

Gerando o relatório pela própria função, com as categorias crescendo:

| categorias | linhas impressas | soma impressa | total impresso | diferença |
|---|---|---|---|---|
| 6 | 6 | 5.443,05 | 5.443,05 | 0 |
| 7 | **6** | 5.443,05 | 6.831,14 | **1.388,09** |
| 9 | **6** | 5.443,05 | 8.274,19 | **2.831,14** |
| 19 | **6** | 5.443,05 | 13.261,64 | **7.818,59** |

---

## 2. O que NÃO está afetado

Verificado um a um, no código e por leitura presa em teste:

| módulo | situação |
|---|---|
| Custo total, custo por kg, lucro líquido, margem | **corretos sempre** — saem de `custoTotal`, nunca da lista cortada |
| Painel financeiro | **correto** — `_finGruposCategoria` não corta; a rosca resume a cauda em "Demais custos" e o ranking embaixo lista todas |
| Relatório financeiro impresso | **correto** — uma linha por categoria, sem corte |
| Impressão "Custos do viveiro" | **correto** — `lista.map`, sem corte |
| Relatório de ciclo na tela | **não lista categorias** — nada a cortar |
| Relatório geral, custo acumulado, histórico de ciclos encerrados | **não exibem discriminação por categoria** |

O corte existia **em um único lugar**. Uma guarda nova lê o arquivo e recusa a
volta de um corte em qualquer um desses relatórios.

---

## 3. O conserto

### 3.1 A discriminação lista todas as categorias

Gráfico e lista tinham a mesma fonte e passaram a ter obrigações diferentes:

- a **discriminação** lista **todas** as categorias — é ela que presta contas
  do custo total;
- o **gráfico** aguenta umas oito colunas antes de virar grade de palitos. O
  que passa disso entra somado numa coluna cinza, "Demais custos" — mesmo nome
  e mesmo motivo da rosca do painel financeiro, onde "Outros" não serve porque
  muita gente tem uma categoria chamada exatamente assim.

A coluna cinza é nomeada numa linha sob o gráfico: *"Coluna cinza: demais
custos — as N categorias menores, discriminadas abaixo uma a uma."* Sem isso o
leitor via uma coluna de 26% sem correspondência em nenhuma linha da lista.

As categorias somadas nessa coluna recebem, na lista, a cor dela. A legenda
continua sendo a chave do gráfico em vez de um arco-íris que não corresponde a
nada.

### 3.2 Dois defeitos encontrados ao consertar

**A coluna cinza estourava o topo do desenho.** O máximo da escala era lido
como `_itensCusto[0].total`, o que pressupõe lista ordenada. "Demais custos"
entra no fim e, somando três ou quatro categorias, passa da maior individual: a
coluna era desenhada acima da área do gráfico, cortada, e sem o rótulo de
percentual. Passou a ser `Math.max(...)`.

**A soma das linhas podia fechar centavos abaixo do total.** Cada linha é
impressa com duas casas e o total também. Nem todo custo chega com duas: o
rateio do custo fixo é dividido por dias do mês e por viveiros ativos, e a
ração derivada dos lançamentos é quantidade × preço. Arredondando linha a
linha, a conta do produtor podia não fechar — medido: sete lançamentos de
R$ 1,004 imprimiam R$ 7,00 contra um total de R$ 7,03.

Num relatório que está sendo consertado justamente por não fechar, três
centavos reabrem a ferida. A sobra passou a ser distribuída entre as categorias
de maior resto. **Não é mudança de fórmula:** `custoTotal` continua exatamente
o que era, e é ele que vai para custo por kg e lucro líquido. O que se ajusta é
o último centavo de cada **linha impressa**, no máximo um centavo em cada.

O preço disso: uma categoria pode aparecer um centavo diferente do painel
financeiro, que arredonda cada uma isoladamente. É escolha consciente — ou a
lista fecha com o total, como foi pedido, ou cada linha bate com o painel. Não
dá para ter as duas quando o número tem casas abaixo do centavo.

### 3.3 Uma folha A4

A lista cresceu, então ela encolhe em dois níveis, como a torre de peso do
mesmo relatório já faz com o tamanho da fonte. Medido em **PDF A4 de verdade**,
contando páginas — altura em pixel não responde a essa pergunta:

| categorias | 6 biometrias | 10 biometrias | 14 biometrias |
|---|---|---|---|
| 6 | 1 folha | 1 folha | 1 folha |
| 9 | 1 folha | 1 folha | 1 folha |
| 14 | 1 folha | 1 folha | 1 folha |
| **19** | 1 folha | 1 folha | **1 folha** |
| 26 | 1 folha | 1 folha | 2 folhas |
| 28 | 1 folha | 2 folhas | 2 folhas |

19 categorias com 14 biometrias — o ciclo mais carregado da base, com pesagem
semanal num cultivo longo — cabe em uma folha, com 23 px de folga. Sem os dois
níveis, dava 1.144 px contra os 1.123 px da folha: duas páginas.

**Acima de ~26 categorias o relatório passa para duas folhas.** Fica assim, e
está dito: imprimir em duas folhas é honesto; esconder R$ 610,87 de custo não
era.

O relatório de quem tem seis categorias ou menos sai **idêntico ao de antes** —
mesmas cores, mesmo tamanho de fonte, mesma altura de documento (901 px antes e
depois, conferido). Na primeira tentativa eu havia declarado um `line-height`
também no nível normal, o que engordava a folha comum em 16 px; foi desfeito.

---

## 4. Testes

`test/relatorio-custos-categorias.test.js` — 12 casos, 10 gerando o relatório
pela função de verdade em Chromium e lendo **o que sai na folha**, não as
variáveis internas.

| pedido | caso |
|---|---|
| ciclos com mais de seis categorias | 7, 8, 9, 12, 19 e 26 categorias |
| o caso relatado | os nove valores do Viveiro 2 — Ciclo 2, fechando em R$ 16.317,31 |
| despesas compartilhadas | rateio do custo fixo como categoria própria |
| múltiplos viveiros e ciclos | custo de outro ciclo não entra na lista nem no total |
| lançamentos excluídos | ausentes do array, logo ausentes da lista e do total |
| valores fracionários e arredondamentos | três conjuntos adversariais de centavos |
| ausência de despesas | "Nenhum custo lançado", total zero |
| consistência entre relatórios | leitura do arquivo recusa corte em qualquer relatório de custo |
| uma folha A4 | contagem de páginas em PDF A4 real |

**Sete defeitos plantados, todos pegos:** devolver o corte nas seis maiores,
fazer o gráfico desenhar todas as colunas, devolver o máximo lido como primeiro
item, tirar a distribuição do centavo, tirar a legenda da coluna cinza, tirar
os níveis compactos (que estoura o A4) e deixar custo de outro ciclo entrar.

Uma observação do processo: a guarda que lê o arquivo falhou na primeira
tentativa porque encontrou **o próprio comentário** que documenta o conserto, e
que cita o código antigo. Foi reancorada na atribuição. Guarda que lê código
tem de olhar para código.

Suíte completa: **263 testes, nenhuma falha** (eram 251), em três rodadas.

---

## 5. Limites respeitados

Nenhuma fórmula financeira alterada. Nenhum registro do banco modificado.
Produção **somente lida**, para contar categorias por ciclo. Nenhum merge,
nenhuma publicação.
