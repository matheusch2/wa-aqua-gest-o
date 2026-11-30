# Insumo abaixo de R$ 1,00 por quilo — diagnóstico e conserto

Um produtor relatou que não conseguia cadastrar nem lançar insumo com preço
abaixo de R$ 1,00 por quilo. Caso concreto: sal, embalagem de 1 kg, R$ 0,13.

A análise inicial estava certa no que afirmou e incompleta no que faltava:
`salvarProduto` **aceita** valores positivos abaixo de R$ 1,00, e o banco
**tem** a precisão necessária. O problema é anterior às duas coisas — está no
caminho entre a tecla e o valor.

Tudo abaixo foi medido em Chromium de verdade, dirigindo o formulário do
aplicativo com digitação tecla por tecla e com cola pelo Ctrl+V. Os números
são os medidos, não os supostos.

---

## 1. O que acontecia

| o que a pessoa digitava | o que ia para o banco | erro |
|---|---|---|
| valor `0,13` (vírgula) | R$ 0,13 | — funcionava |
| valor **`0.13`** (ponto) | **R$ 13,00** | **100x** |
| peso **`0.5`** (ponto) | **5 kg** | **10x** |
| peso `0,125` (vírgula) | **0,13 kg** | 4% |
| valor `250.75` colado | **R$ 25.075,00** | 100x |
| editar produto de 0,5 kg e tocar no campo de peso | **5 kg** | 10x |

Nenhum desses casos mostrava erro na tela. O cadastro de 1 kg a R$ 13,00 não
dispara a conferência de cadastro, porque **R$ 13,00 por quilo é preço
plausível** — a conferência existe para pegar grama digitada em campo de quilo,
não para desconfiar de preço.

Só o caso colado (R$ 25.075,00) acendeu o aviso, e acendeu porque o número
ficou absurdo, não porque o sistema soubesse o que havia acontecido.

### O que o banco de produção confirma

Consulta de leitura em 30/11/2026, nos 250 produtos cadastrados:

| medida | resultado |
|---|---|
| produtos abaixo de R$ 1,00 por quilo | **41** (16%) |
| produtos com valor de embalagem abaixo de R$ 1,00 | **0** |
| produtos com peso em 3 casas decimais (ex.: 0,125 kg) | **0** |

Preço baixo por quilo é comum — é um sexto do catálogo, e chega lá por saco
grande (25 kg a R$ 3,25). O que **nunca** entrou foi embalagem pequena barata e
peso com três casas. As duas ausências são exatamente o que as duas falhas
impediam.

---

## 2. A causa

A máscara de dinheiro, `_formatarMoedaInput`, apagava o ponto junto com o resto
dos caracteres:

```js
let v = input.value.replace(/[^\d,]/g, "");   // o ponto sai aqui
```

Quem digita ponto não é exceção: o teclado numérico do computador manda ponto,
e o teclado de celular em inglês também. `"0.13"` virava `"013"`, e o blur
formatava `R$ 13,00`.

O detalhe que fecha o diagnóstico: `_numeroMoedaBR` **já tinha a regra certa**,
escrita contra este mesmo erro de 100x —

```
// exceto quando é o único ponto seguido de 1 ou 2 dígitos ("250.75", "1,5"):
// aí o usuário claramente quis decimal, porque o teclado ofereceu ponto.
// Sem essa exceção, "250.75" era lido como R$ 25.075,00 — erro de 100x
```

— mas a máscara apagava o ponto **antes** de ele chegar lá. A regra estava
morta em todos os campos mascarados desde que a máscara foi pendurada neles.

A segunda causa é do mesmo tipo: o par máscara + blur de dinheiro era pendurado
pelo `MutationObserver` em **todo** `input[type=text][inputmode=decimal]`, sem
distinguir dinheiro de peso. Peso não é dinheiro: o blur de dinheiro força duas
casas, e `0,125 kg` (125 g) virava `0,13 kg`, apesar de a coluna `peso_kg` ser
`numeric(10,3)` e guardar as três.

O mecanismo para ficar de fora da máscara já existia — a classe `sem-mascara`,
criada para o campo de tamanho do viveiro, com este comentário no código:

```
// Campos com .sem-mascara ficam de FORA da máscara de dinheiro: são decimais
// pequenos (ex.: tamanho em ha) onde o ponto é decimal, não separador de
// milhar. Sem isto, "0.1" perdia o ponto e virava 1.
```

É o mesmo defeito, já diagnosticado e já resolvido um ano antes, para um campo
só. Os campos de peso e de quantidade de insumo nunca foram incluídos.

---

## 3. O que foi corrigido

### 3.1 A máscara deixou de apagar o ponto digitado

`_formatarMoedaInput` passou a receber o evento de entrada e a distinguir três
situações:

- **ponto digitado pela pessoa** (`inputType: "insertText"`, `data: "."`): o
  ponto fica no campo e a máscara **para de agrupar milhar** enquanto ele
  estiver lá. Quem decide se aquele ponto é decimal ou milhar é o blur, pela
  regra de 1 ou 2 casas que já existia;
- **texto colado** (`inputType: "insertFromPaste"`): a pessoa não escolheu
  separador nenhum, então o valor passa por `_numeroMoedaBR` e volta já em
  pt-BR — `250.75` vira `250,75` e `1.000` continua mil;
- **o resto**: caminho antigo, intacto.

Não decidir no meio da digitação é o que preserva o contrapeso: **`1.000`
digitado à mão continua sendo mil**, porque o blur vê três casas depois do
ponto. Se a máscara convertesse o ponto em vírgula na hora, mil reais virariam
um real.

Esta mudança é em função compartilhada, então vale para **todos os campos de
dinheiro do aplicativo**, não só os de insumo: valor do saco de ração, preço de
despesca, custo fixo, energia, boleto, preço de venda do ciclo. Em todos eles o
ponto digitado era apagado em silêncio.

### 3.2 Peso e quantidade saíram da máscara de dinheiro

Quatro campos receberam `class="sem-mascara"` e um blur próprio,
`_formatarDecimalBlur`, que reescreve em pt-BR **sem forçar casas**:

| campo | onde |
|---|---|
| `pesoKgProduto` | cadastrar produto |
| `editPesoKgProduto` | editar produto |
| `qtdCustoProduto` | lançar produto no viveiro |
| `editCustoQtd` | editar custo lançado |

### 3.3 O que o sistema preenche sai com vírgula

`editPesoKgProduto` imprimia `value="${p.pesoKg}"` cru: um peso de 0,5 kg vinha
escrito `0.5`, com ponto, e bastava a pessoa **tocar** no campo para a máscara
comer o ponto e gravar 5 kg — editando o nome, sem nunca pretender mexer no
peso. `editCustoQtd` tinha o mesmo problema com a quantidade (2.500 g aparecem
como `2.5` kg e viravam 25 kg).

Os dois passaram a usar `_fmtDecimalBR`, que devolve `0,5`, `0,125`, `25`,
`1.000` — sempre no formato que `parseDecimalBR` lê de volta sem ambiguidade.

### Resultado medido

| caso | antes | depois |
|---|---|---|
| valor `0.13` digitado | R$ 13,00 | **R$ 0,13** |
| peso `0.5` digitado | 5 kg | **0,5 kg** |
| peso `0,125` | 0,13 kg | **0,125 kg** |
| valor `250.75` digitado | R$ 25.075,00 | **R$ 250,75** |
| valor `250.75` colado | R$ 25.075,00 | **R$ 250,75** |
| editar produto de 0,5 kg tocando no peso | 5 kg | **0,5 kg** |
| valor `1.000` digitado à mão | R$ 1.000,00 | R$ 1.000,00 |
| valor `1000` digitado | R$ 1.000,00 | R$ 1.000,00 |
| **lançar 1.000 kg de sal a R$ 0,13/kg** | R$ 130,00 | **R$ 130,00** |

O lançamento de 1.000 kg já estava certo antes e continua certo: o defeito era
só na entrada do preço, não na conta.

---

## 4. O que NÃO foi corrigido, e por quê

### 4.1 Ponto com três casas continua sendo milhar

`0.125` digitado num campo de peso dá **125**, não 0,125 — `_numeroMoedaBR`
trata ponto único com três dígitos como separador de milhar. Era assim antes do
conserto e continua assim.

Não foi mexido porque a regra é a mesma que faz `1.000` significar mil, nos 50
campos mascarados que dependem dela. Trocá-la para "ponto é sempre decimal" conserta
`0.125` e quebra `1.000` — um erro de 4% em troca de um de 1000x.

Com vírgula, `0,125` funciona. E com o conserto 3.2 o campo agora **mostra**
`125` depois do blur, o que faz a conferência de cadastro acender ("125 kg é
mais de 5 sacos de ração juntos") — antes o campo mostrava `125,00` e o aviso
também acendia, então aqui nada piorou.

### 4.2 Lançamento muito pequeno arredonda para zero

`custos.valor` é `numeric(10,2)`. Lançar 10 g de sal a R$ 0,13/kg dá R$ 0,0013,
que o banco grava como **R$ 0,00**:

| lançamento de sal a R$ 0,13/kg | valor | gravado |
|---|---|---|
| 1 kg | R$ 0,13 | R$ 0,13 |
| 100 g | R$ 0,013 | R$ 0,01 |
| 10 g | R$ 0,0013 | **R$ 0,00** |

É limite de coluna, não de formatação. Corrigir exige migração em produção
(`numeric(10,4)`), que está fora do que foi autorizado aqui, e o ganho é
duvidoso: insumo lançado em dezenas de gramas por viveiro não move custo de
ciclo. Fica registrado.

### 4.3 Outros campos que não são dinheiro seguem com o blur de dinheiro

A varredura encontrou **56** campos `inputmode="decimal"`. Além dos quatro
consertados e dos dois de tamanho de viveiro, estes **não** são dinheiro e
continuam recebendo o par de dinheiro:

| campo | o que é |
|---|---|
| `pesoSacoRacao`, `editPesoSacoRacao` | peso do saco de ração (kg) |
| `consumoRacao`, `consumoRacao2`, `qtdEdicaoRacao`, `edDiaQtd*` | ração ofertada (kg) |
| `amostraBiometria`, `gramaturaBiometria`, `qtdEdicaoBio` | amostra e gramatura (g) |
| `quantidadeDespesca`, `pesoMedioDespesca`, `qtdEdicaoDesp`, `pesoEdicaoDesp` | despesca (kg e g) |
| `producaoFinal`, `pesoFinal` | encerramento de ciclo |
| `protDosePorKg`, `protDosePct`, `protQtd` | protocolos |
| `proj-*`, `simFut-*`, `simVenda-biomassa`, `simVenda-futuros` | projeções e simulações |

Nestes, **o conserto 3.1 já ajuda**: o ponto digitado deixou de ser apagado e
passa a ser decidido no blur pela regra de 1 ou 2 casas. Gramatura digitada
`10.5` ia como 105 g e agora vai como 10,5 g.

O que **permanece** neles é o blur forçando duas casas — cosmético na quase
totalidade (`10,5` aparece `10,50`, mesmo valor), e só erra em valor de três
casas decimais, que nenhum desses campos usa na prática.

Não foram tocados porque nada neles foi medido como falha relatada, e mexer em
17 campos de biometria, despesca e encerramento sem queixa e sem medição é
exatamente o tipo de mudança que a correção pontual não deve carregar. O mapa
acima existe para a decisão ser do dono, com o custo à vista.

---

## 5. Avaliação: informar o preço por quilo direto no cadastro

Pedida como avaliação, e é o que segue — **não está no PR**.

### Vale a pena

O método atual pede peso da embalagem e valor pago, e deriva o preço por quilo.
Para um saco de ração isso é natural: é o que está na nota. Para sal a
R$ 0,13/kg comprado a granel, o produtor **sabe o preço por quilo** e tem de
fazer a conta ao contrário para preencher dois campos que ele não tem.

Pior: dos três números em jogo, o derivado é o que o sistema usa. O produtor
digita dois números para controlar um terceiro que nunca vê confirmado além da
prévia.

### Como caberia sem quebrar nada

O banco **não precisa mudar**. `custo_por_grama` já é derivado e, desde um
conserto anterior, é **recalculado no carregamento** a partir de `peso_kg` e
`valor_pago` justamente para não depender do valor arredondado da coluna:

```js
const custoPorGrama = pesoKg > 0 ? valorPago / (pesoKg * 1000) : (Number(p.custo_por_grama) || 0);
```

Então o caminho mais barato é um seletor no formulário com dois modos:

- **por embalagem** (o atual, padrão): peso + valor pago → preço por quilo;
- **por quilo**: preço por quilo + peso da embalagem → valor pago, gravado
  derivado.

Os dois gravam as mesmas três colunas. Nada no resto do aplicativo muda, porque
tudo lê `pesoKg`, `valorPago` e `custoPorGrama` como hoje.

### O que exigiria atenção

1. **O peso continua obrigatório.** A unidade "saco" do lançamento e a
   conversão de kg para gramas dependem de `peso_kg`; sem ele o lançamento em
   saco desaparece da tela. Então o modo "por quilo" pede preço/kg **e** peso,
   não só o preço.
2. **A conferência de cadastro precisa do modo.** `_conferirCadastroProduto`
   recebe peso e valor da embalagem e avisa sobre vírgula no lugar errado
   (`valorPago >= 5000`). No modo por quilo, o valor da embalagem é derivado, e
   o aviso tem de olhar o preço por quilo digitado.
3. **A edição tem de abrir no modo em que foi cadastrado**, ou o produtor que
   cadastrou por quilo reabre o produto num formulário que não reconhece.
4. **Precisão.** Preço por quilo de R$ 0,13 com embalagem de 25 kg dá valor
   pago R$ 3,25 — exato. Mas R$ 0,137/kg daria R$ 3,425, e `valor_pago` é
   `numeric(10,2)`: grava R$ 3,43 e o preço por quilo volta R$ 0,1372. Uma
   migração para `numeric(10,4)` resolveria; sem ela, o modo por quilo deve
   mostrar o valor derivado antes de salvar, para a pessoa ver o arredondamento.

### Recomendação

Vale fazer, em tarefa própria, **depois** de este conserto estar publicado e o
produtor confirmar que o cadastro voltou a funcionar. São dois assuntos: um é
defeito que mente sobre o número digitado, o outro é comodidade que muda a
tela. Juntar os dois num PR tiraria da correção a propriedade de poder ser
publicada e revertida sozinha.

---

## 6. Como foi provado

- `test/preco-insumo.test.js` — 30 casos, dos quais 7 dirigem o aplicativo em
  Chromium de verdade: digitam tecla por tecla no formulário real, salvam, e
  leem o que foi entregue ao banco. O dublê do Supabase imita as escalas
  `numeric()` da produção (`peso_kg(10,3)`, `valor_pago(10,2)`,
  `custo_por_grama(14,6)`, `custos.valor(10,2)`), senão o teste mediria a
  precisão do JavaScript e não a do banco.
- Digitação é `keyboard.type`, nunca `fill()`: só a tecla de verdade produz o
  `inputType` que o conserto lê. Cola é Ctrl+C/Ctrl+V de verdade, pelo
  clipboard do sistema — a primeira versão da sonda "colava" com
  `execCommand("insertText")`, que o navegador reporta como digitação, e o ramo
  de cola nunca era exercido. O erro apareceu porque o conserto continuou
  falhando no caso colado depois de pronto.
- **Dez defeitos plantados**, um a um, para conferir que o teste cai: tirar o
  ramo do ponto digitado, tirar o ramo da cola, devolver a máscara ao campo de
  peso, devolver o blur de dinheiro ao campo de peso, voltar a imprimir o peso
  cru na edição, devolver a máscara à quantidade, `_fmtDecimalBR` com duas
  casas, nunca apagar a marca do ponto, voltar a imprimir a quantidade crua,
  devolver a máscara ao campo de quantidade do custo.
  Nove foram pegos de primeira. O décimo **passou limpo**: o teste da edição de
  custo conferia a vírgula, mas nunca digitava um ponto naquele campo. Foi
  acrescentado o caso que faltava, e aí o defeito foi pego.
- Suíte completa: **281 testes, nenhuma falha** (eram 251).
- Produção: somente leitura, para contar os 250 produtos. Nada foi escrito,
  nenhuma migração foi aplicada, nenhuma função foi publicada.
