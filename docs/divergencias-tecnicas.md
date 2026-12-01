# Divergências técnicas registradas — fases 3.4.1 a 3.4.7

Tudo que a modularização zootécnica encontrou e **não corrigiu**, por fase.
Nada aqui é especulação: cada linha foi medida no código, no navegador ou no
banco de produção, e cada uma tem teste de caracterização que fixa o
comportamento de hoje.

**Este documento não é lista de bugs.** Boa parte é contrato que funciona e
parece descuido. O que ele serve é para a etapa de correções técnicas decidir,
com o custo à vista, o que vale mexer.

Cada item traz: **o que é**, **o efeito hoje**, **por que não foi corrigido** e
**o que quebraria ao corrigir**.

---

## 1. Preço e limites escritos em mais de um lugar

### 1.1 Limite de viveiros, em quatro lugares

| lugar | conteúdo |
|---|---|
| `public.planos.limite_viveiros` | a fonte |
| `app/script.js` `_LIMITES_PLANO` | cópia |
| `supabase/functions/admin-clientes` `LIMITES` | cópia, mais a chave `gratis1` |
| `cobrancas_pix.limite_viveiros` | cópia histórica — aqui faz sentido |

**Hoje os três primeiros coincidem** (conferido). O risco é o mesmo que o
preço teve em 24/11/2026, quando três tabelas discordavam e um cliente veria
R$ 300 na tela e seria cobrado R$ 160.

**Corrigir:** `_LIMITES_PLANO` pode sair de `_planosCatalogo`, que já traz
`limite`. Barato. **Quebraria:** nada conhecido — é o item de melhor relação
entre risco e ganho deste documento.

### 1.2 Chaves `gratis` e `gratis1` convivem

Assinaturas antigas usam `gratis`; o catálogo chama o mesmo plano de
`gratis1`. `_LIMITES_PLANO` só conhece a primeira; `cotar_troca_plano` recusa
`gratis` explicitamente. **Funciona por acidente de cobertura**, não por
desenho. Registrado em `docs/modulos-criticos.md`.

### 1.3 Número de povoados lido de quatro formas

```
Number(String(x || "").replace(/\./g, ""))        →  "" vira 0
x ? Number(String(x).replace(/\./g, "")) : null   →  vazio vira null
x ? Number(String(x).replace(/\./g, "")) : 0      →  vazio vira 0   (_seriesCiclo)
parseFloat(String(x).replace(/\./g, ""))          →  aceita decimal
```

E `_resumoFazenda` passa `Number(v.totalPovoado)` **sem tirar os pontos**.

**Consultado o banco em 30/11/2026: dos 181 viveiros, nenhum tem ponto** —
123 só dígitos, 58 vazios. O `replace` defende um formato que não existe mais.
**Latente, não ativa.**

**Corrigir quebraria:** três chamadores recebem coisas diferentes com o campo
vazio (`0`, `null`, `0`). Unificar muda o comportamento de pelo menos um.

---

## 2. Comparações de data que não recortam a hora

### 2.1 Consumo acumulado compara data como texto

`_consumoAcumuladoCicloAte` faz `r.data <= ate` direto. Um registro gravado
como `"2026-03-05T18:00"` é **maior** que `"2026-03-05"`: não entra no
acumulado daquele dia, e entra no do dia seguinte.

**Efeito:** desloca o FCA acumulado do relatório de ciclo em um dia, nos casos
em que há lançamento com hora. **Corrigir quebraria:** o número que o cliente
já viu no relatório muda.

### 2.2 A mesma função soma sem converter

`reduce((s, r) => s + r.racao, 0)`, sem `Number()`. Ração gravada como texto
**concatena** em vez de somar: `"10"` + `5` vira `"0105"`.

**Efeito hoje:** nenhum — o app grava número. **Corrigir quebraria:** nada
conhecido, mas o par 2.1/2.2 deve ser decidido junto, porque os dois vivem na
mesma linha de contrato.

### 2.3 `_maParse` e `_parseDataLocal` divergem fora do caso bem formado

`_maParse("2026-03-05T18:30")` devolve data inválida; `_maParse(new Date())`
levanta erro. `_parseDataLocal` aceita os dois.

**Não unificadas** porque cada uma tem seus chamadores e juntar muda o
comportamento de um dos lados. Caracterizado em `test/datas-locais.test.js`.

---

## 3. Guardas que devolvem coisas diferentes para a mesma ausência

### 3.1 `_calcularBiomassa` não protege a população

`0` e `null` dão `Infinity`; `undefined` dá `NaN`; negativa dá negativo. Os
cinco chamadores filtram antes, então não aparece.

**Corrigir quebraria:** acrescentar o guarda muda o que cada chamador recebe —
hoje eles decidem o que mostrar, e três fazem isso de formas diferentes.

### 3.2 A mesma função devolve objeto com `NaN`, não `null`, para consumo em texto

`bio(100000, "abc", 6)` **não** devolve `null`: devolve `{biomassa: NaN,
quantidade: NaN, sobrevivencia: NaN}`. Um `if (res)` sozinho não protege.

**Efeito hoje:** nenhum — os cinco chamadores testam `res.biomassa > 0`, que é
falso para `NaN`. **É o item deste documento com maior distância entre o que
parece e o que é.**

### 3.3 Quantidade arredondada, sobrevivência não

`quantidade: Math.round(q)`, mas `sobrevivencia` divide a quantidade **não**
arredondada. Diferença pequena e permanente entre os dois números na tela.

### 3.4 `_contaBloqueada` quase nunca bloqueia

Começa com `if (_planoEfetivo) return false`, e `meu_plano_efetivo()` nunca
devolve nulo quando responde. Como `_planoEfetivo` é preenchido em toda carga,
a trava global se desliga inclusive para cliente cancelado.

**O que ainda protege:** o limite por viveiro e as políticas do banco.
**O que deixou de proteger:** o portão de catálogos, boletos, custos fixos e
produtos. Detalhado em `docs/seguranca-limites.md`.

---

## 4. Nomes que dizem o contrário do que fazem

### 4.1 `_simFutSemanasOferta(viveiro, dataAlvo, domingo)`

O terceiro parâmetro **liga** o domingo como dia de oferta: `true` dá semanas
de sete dias, `false` dá seis. O nome sugere "folga de domingo" a quem lê de
fora — **eu mesmo entendi ao contrário ao escrever o teste**, e só caiu quando
medi.

**Corrigir quebraria:** os chamadores. É renomeação, não mudança de lógica.

### 4.2 `assinarNoCartao(chave, botao, metodo, troca)` atende Pix também

O nome ficou do tempo em que só havia cartão. Hoje o parâmetro `metodo`
escolhe entre `assinar-pix` e `assinar-cartao`.

### 4.3 O slug `admin-clientes-` tem um hífen no fim

Erro de digitação antigo, publicado. O painel tenta os dois nomes por causa
disso. Registrado no topo de `supabase/functions/admin-clientes/index.ts`.

---

## 5. Arredondamentos aplicados em lugares diferentes

`_seriesCiclo` arredonda **dentro do array** (`toFixed` em `fca`, `biomassa`,
`racaoAcum`, `cresc`); `abrirViveiro` formata só na saída.

**Efeito:** quem consome a série recebe o número já arredondado, não o cru.
**Corrigir quebraria:** o gráfico e o relatório ao mesmo tempo, porque os dois
leem a mesma série.

---

## 6. Oito divisões de FCA que não devem virar uma

| onde | divide por |
|---|---|
| `abrirViveiro` | biomassa produzida (em pé + despescada) |
| `abrirViveiro` (travado) | numerador e denominador da **mesma data** |
| `_seriesCiclo` `fca[]` | biomassa **em pé** na data |
| `_seriesCiclo` `fcaAcum[]` | produção, com parciais |
| `_semanaCenario` `anterior` | biomassa anterior |
| `_semanaCenario` `atual` | biomassa atual |
| `_semanaCenario` `semanal` | **ganho** de biomassa |
| `_simularDadosViveiro` | produção simulada |

**Não são versões uma da outra.** Duas diferenças de contrato a preservar:

- **Ração zero com ganho positivo:** o `semanal` de `_semanaCenario` devolve
  **zero**; `_seriesCiclo` representa o mesmo intervalo como **lacuna**
  (`null`).
- **O FCA travado** existe porque, entre pesagens, a ração sobe e a biomassa
  fica parada no peso medido — o índice subia sozinho. Extrair a divisão sem
  a trava reintroduz o defeito.

---

## 7. Três maneiras de estimar biomassa

| origem | fórmula |
|---|---|
| inferida do consumo | `consumoKg / (taxa/100)` |
| em pé, por população | `restante * gramatura / 1000` |
| por cenário | `sobreviventes * peso / 1000` |

A primeira parte do que o animal comeu; as outras, de quantos animais se supõe
existir. **Não é evidência de erro.**

---

## 8. Limitações do simulador de testes, não do aplicativo

Três coisas não atravessam o `vm` e já pareceram defeito quando não eram:

- `deepStrictEqual` compara protótipo: arrays do módulo precisam passar por
  `JSON.parse(JSON.stringify(...))`;
- `assert.throws(fn, TypeError)` compara construtor: comparar a **mensagem**;
- `x instanceof Date` é falso para um `Date` criado no processo de teste — por
  isso o ramo `Date` de `_parseDataLocal` é conferido no ensaio em Chromium.

---

## 9. Pendências de cobertura, não de código

### 9.1 `salvarEncerramentoCiclo` sem teste funcional

209 linhas que leem o formulário, validam, calculam e gravam por RPC atômica.
É a operação mais consequente do aplicativo e a única sem rede de proteção.

A guarda criada na fase 3.4.7 lê o código-fonte e confere que os quatro
indicadores vêm de `_indicadoresEncerramento` — protege **a fiação da
extração**, não a operação. Validações, payload e a chamada à RPC seguem sem
teste.

Cobrir exigiria um dublê do `supabaseClient` que registre a chamada e o
payload, no molde de `test/helpers/webhook-banco-falso.mts`.

### 9.2 Estado global prende o que falta extrair

Duas cadeias ainda no `app/script.js` leem variáveis de estado, não funções:

| cadeia | lê | pontos de chamada |
|---|---|---|
| rateio do custo fixo | `custosFixos`, `viveiros` | 8 + 4 + 5 + 6 |
| `_precoKgRacao` | `tiposRacao` | — |

É o limite atual da modularização: **o que falta não está preso a funções,
está preso a estado.** Resolver exige passar o estado por parâmetro, que é
mudança de assinatura ampla — decisão de fase própria, não de extração.

---

## Ordem sugerida para a etapa de correções

1. **1.1** — limite de viveiros numa fonte só. Barato, sem quebra conhecida.
2. **4.1** — renomear o parâmetro `domingo`. Mecânico.
3. **3.4** — decidir se a trava global do cliente volta a olhar o conteúdo da
   resposta do servidor, ou se o caminho local (hoje morto) sai. É a única
   deste documento que muda o que o cliente pode fazer.
4. **2.1 + 2.2** — juntas, com aviso: muda número já visto em relatório.
5. **1.3**, **3.1**, **3.2**, **3.3**, **5** — só com motivo específico. São
   contratos estáveis, e mexer neles move números de tela sem ganho visível.
