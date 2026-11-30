# Mapa do repositório

| Caminho | Responsabilidade |
|---|---|
| Raiz | Entradas públicas, redirecionamentos, estilos e ícones do site; sw.js mantém o escopo do PWA. |
| app/ | Aplicação do produtor, impressão, estilos e recursos da interface. |
| ch2/ | Administração e restauração. |
| blog/ | Artigos públicos com endereços próprios. |
| assets/ | Imagens e recursos públicos compartilhados. |
| .well-known/ | Associação do domínio ao aplicativo. |
| ferramentas/ | Utilitários de desenvolvimento e geração de recursos. |
| test/ | Testes Node e auxiliares locais em helpers/. |
| supabase/functions/ | Código das Edge Functions; publicação separada do site estático. |
| banco/migracoes/ | Scripts de criação e evolução do banco. A pasta não é uma sequência de execução. |
| banco/diagnosticos/ | Consultas de diagnóstico, separadas das alterações. |
| banco/historico/ | Versões superadas para consulta. Não executar. |
| docs/ | Documentação técnica e registros de verificação. |

O navegador carrega arquivos pelos caminhos publicados. Mover páginas, manifesto, folhas de estilo ou service worker requer revisar URLs, escopo e precache. Os SQLs são arquivos operacionais; não são carregados pelo aplicativo.

## JavaScript do produtor

A entrada é `app/index.html`. Ela carrega `app/js/numeros-br.js` antes de `app/script.js`, como scripts clássicos. Isso preserva o acesso às funções pelos eventos HTML e evita introduzir empacotamento. O auxiliar interpreta separadores decimais e de milhar e formata números, gramas e hectares; não acessa DOM, sessão ou banco. O service worker guarda ambos os arquivos para uso offline.

O [inventário anterior à extração](javascript-inventario.tsv) registra as funções, inclusive callbacks, com a linha na base aa81899 e os nomes globais referenciados. A [lista global](javascript-globais.txt) inclui funções e variáveis de topo. As referências são estáticas por nome: podem incluir variáveis locais homônimas ou referências em closures, e não resolvem chamadas feitas por strings de HTML. Não use ausência nessa lista para apagar código.

Dependências externas a preservar: DOM e eventos HTML, armazenamento local, APIs de rede e navegação, cliente Supabase e Chart. Autenticação, assinatura, consultas e cálculos de cultivo continuam no script principal. Nenhuma declaração de função nomeada repetida ou corpo idêntico entre funções nomeadas foi encontrado na análise da base. Candidatos para revisão: _finOrdenacao, _linkWhatsAppRenovar e _linkWhatsAppPlano não têm segunda ocorrência nominal no script. toggleSenha aparece também em app/login.html, que tem sua própria implementação e seus próprios eventos. Nenhum deles foi removido.

## Verificação da primeira extração

A comparação usou Node 24.22.3. Antes dos ajustes no ambiente de testes: 181 aprovações e 11 falhas. Depois de atualizar os simuladores, antes e depois de extrair o bloco: 191 aprovações e uma falha de inicialização do navegador, sem testes pulados. O teste de navegador continua obrigatório quando Playwright está instalado. Instale o Chromium correspondente ao Playwright ou indique um executável real com CHROMIUM_PATH antes de rodar npm test. A execução offline em navegador real ainda precisa ser confirmada antes de integrar.

Os testes do painel agora simulam o seletor do plano e a área de revisão. O banco simulado do webhook isola as tabelas, registra as solicitações de revisão e o período confirmado; o aviso de atraso é encaminhado à função de conciliação. O teste verifica esse encaminhamento, não o SQL em produção. As funções do Supabase não foram alteradas.

## Para onde vai o JavaScript: módulos ES

O destino é módulo ES. A transição é gradual porque uma conversão de uma vez
quebraria o app em silêncio, e o motivo é concreto.

### O que impede converter o `script.js` hoje

Dentro de `<script type="module">` as funções **não viram globais**. Centenas de
botões do app chamam funções por atributo HTML (`onclick="abrirAssinatura()"`),
inclusive em telas montadas por template string dentro do próprio script.
Contagem feita em 26/11/2026 nas funções críticas: `abrirAssinatura` tem 5
`onclick`, `toggleSenha` tem 5, e `sairUsuario`, `abrirMinhaConta`,
`excluirMinhaConta`, `salvarNovaSenha`, `confirmarSairConta`,
`confirmarExcluirConta` e `carregarPlanos` têm 1 cada.

Transformar `app/script.js` em módulo apaga todos esses nomes do escopo global
de uma vez. O botão não dá erro de carregamento: o clique simplesmente não faz
nada. Nenhum teste atual pega isso.

### O que JÁ pode ser módulo

Verificado no arquivo: fora dos comentários, a única linha que **executa** no
topo do `script.js` é `const supabaseClient = supabase.createClient(...)`
(linha 37). Todo o resto são declarações, e a inicialização acontece depois, no
evento de carga. Nenhuma função de `app/js/numeros-br.js` é chamada em tempo de
análise.

Isso importa porque um `<script type="module">` é adiado: ele roda **depois** do
script clássico e **antes** do `DOMContentLoaded`. Como o `script.js` só chama
os auxiliares de dentro de funções, um auxiliar carregado como módulo chega a
tempo. A ordem só seria problema se alguém passasse a chamá-lo no topo.

### O padrão enquanto a transição não termina

Um arquivo extraído nasce assim:

1. **Escrito como módulo**: funções nomeadas, sem tocar em DOM, sessão ou
   `supabaseClient` — o que precisar deles recebe por parâmetro.
2. **Carregado como script clássico** (`<script src="js/nome.js">`) antes do
   `script.js`, como já faz o `numeros-br.js`. É o passo que preserva os
   eventos inline.
3. **Publicando o que o `script.js` usa** num bloco único e explícito no fim do
   arquivo, nunca espalhado:

   ```js
   // Ponte para o script clássico. Sai quando os eventos inline saírem.
   Object.assign(globalThis, { _parseVenc, _planoVencido, _dentroDaCarencia });
   ```

4. **Entrando em `ESSENCIAIS` no `sw.js`**, com `?v=` novo no HTML e `CACHE`
   novo no service worker. Há teste para isso desde 26/11/2026
   (`service worker: nenhum script próprio fica de fora do precache`): script
   fora do precache não deixa a tela abrir offline.

A virada para `export`/`import` de verdade acontece por arquivo, e só depois
que nenhum nome daquele arquivo for chamado por atributo HTML. O caminho para
chegar lá é trocar `onclick="x()"` por delegação de eventos — tarefa separada,
que não deve andar junto com a extração.

### Ordem e pré-requisito

A ordem recomendada e o risco de cada bloco estão em
[modulos-criticos.md](modulos-criticos.md). O pré-requisito registrado lá vale
repetir: as funções de permissão ganharam cobertura em
`test/permissoes.test.js` (37 casos) **antes** de qualquer extração, porque são
testes de caracterização — eles provam que a extração não mudou o
comportamento, e só servem para isso se existirem antes dela.

## Base após os PRs #7 e #8

O aplicativo continua com scripts clássicos. O [plano da fase 2](fase-2.md) registra a ordem proposta, as dependências e os critérios para validar o cache antes de outra extração.

### Formatadores globais (fase 3.1)

O script clássico `app/js/numeros-br.js` reúne os parsers e os formatadores
`formatarNumeroBR`, `fmtG` e `_fmtHa`. As declarações de função no topo
publicam os mesmos nomes em `window` antes de carregar `app/script.js`.
Não importar o arquivo como ES module. Os formatadores têm contratos distintos:
para null, respectivamente lançam TypeError, exibem “0” ou exibem “--”.
O teste de caracterização fixa esses contratos; o teste em Chromium substitui
o worker anterior e verifica o carregamento da versão nova sem rede.

### Datas do produtor (fase 3.2)

Ordem dos scripts clássicos: `numeros-br.js`, `datas-locais.js`, `script.js`.
O módulo de datas expõe quatro nomes em globalThis. `formatarData` só reorganiza
o texto; não valida o calendário. `_maParse` cria uma data à meia-noite local
e preserva a normalização de JavaScript; `_maYmd` lê componentes locais;
`_maAddDias` combina ambos com setDate. Não trocar por parsing ISO em UTC.

Relatórios de ciclo, biometrias e despesca usam a apresentação; períodos de
rateio e manejo usam a soma de dias. Vencimento comercial (_parseVenc),
carência, contagem de dias de cultivo e fórmulas continuam no script principal.
O teste de caracterização roda em processos separados nos fusos UTC e
America/Fortaleza. O teste em Chromium carrega o módulo novo após a troca
de worker e sem rede.

### Consumo de ração (fase 3.3)

O script clássico app/js/consumo-racao.js expõe _consumoUltimoDia antes de app/script.js e integra o precache. Consulte o [mapa do núcleo zootécnico](fase-3-4.md) para as próximas extrações.

### Taxa de arraçoamento (Fase 3.4.1)

`app/js/taxa-arracoamento.js` mantém a curva WA Aqua de 1 a 30 g junto da interpolação. A tabela é interna; a função clássica global `_obterTaxa(peso)` recebe gramas e devolve um percentual da biomassa por dia (ou null). Abaixo de 1 g não estima; a partir de 30 g retorna 1,45%. Não arredonda. O único consumidor direto em produção é `_calcularBiomassa`, que converte o percentual dividindo por 100. Os usos indiretos são `_resumoFazenda`, `abrirViveiro` (dois pontos), `verCurvaCrescimento` e `_simularDadosViveiro`. O módulo não depende do DOM, do banco ou de outros scripts e entra no precache antes do uso offline.

Não foi encontrada outra implementação dessa curva no aplicativo. A interpolação de pesos na curva de crescimento tem outra finalidade. As diferenças de denominador e de tratamento da ração zero entre os cálculos de FCA permanecem registradas no [mapa do núcleo](fase-3-4.md#comparações-a-preservar); nenhuma dessas fórmulas faz parte desta extração.

### Consumo e indicadores alimentares (Fase 3.4.2)

| Medida e consumidor | Origem e recorte |
|---|---|
| Última oferta diária / biomassa | `_consumoUltimoDia` soma as linhas positivas do último dia positivo na lista fornecida. `_racoesDoDia` seleciona as linhas de uma data para edição; `_calcTotalRacao` apenas apresenta a soma dos campos no formulário. |
| Semana de cultivo | `_racaoPorSemana` agrupa os registros do viveiro em semanas de sete dias a partir do povoamento, inclusive, usando `calcularDiasCultivo`. **Passou para o módulo** carregando essa dependência de calendário — ver a observação sobre autossuficiência abaixo. |
| Média por dia de oferta | `_simFutRacaoPorDia` usa sete dias corridos até o último registro do viveiro e divide a soma pelos dias distintos com oferta positiva. Não é média por lançamento nem média por sete dias. **Também passou para o módulo**, com a mesma ressalva: depende de `_parseDataLocal`. |
| Acumulado no ciclo encerrado | `_seriesCiclo` ordena as rações do ciclo e fornece essa lista a `_consumoAcumuladoCicloAte` para cada biometria e ponto da série de FCA. Corte pela data integral inclusiva, em kg, sem arredondar na soma. A série continua responsável por formatar os resultados. |
| Consumo entre biometrias | `_semanaRender` passa um único viveiro a `_consumoEntreBiometrias`. Começa no povoamento, acumula até a primeira biometria inclusive e soma as linhas posteriores até o dia da segunda inclusive. A ordem, duplicatas e linhas zero são preservadas para `_semanaCobertura` e custo. Uma soma parcial não comprova cobertura. |
| Total do viveiro e encerramento | `abrirViveiro`, `renderizarHistoricoRacao` e `salvarEncerramentoCiclo` repetem a soma direta; a simulação de despesca usa conversão numérica. Indicadores de custo (`_racaoDerivada`, `_racaoLancamentosAtivo`) também usam preço/tipo e podem converter kg em gramas; não são somadores equivalentes. |

Os dois novos auxiliares ficam em `app/js/consumo-racao.js`. São síncronos, sem DOM, estado global ou consulta ao banco. A lista do relatório já é de um único ciclo; o auxiliar não tenta separar uma lista que misture titulares, viveiros ou ciclos. Entre biometrias, a comparação com o fim usa os primeiros dez caracteres da data; no acumulado do relatório usa a data integral. A soma do relatório não força Number; a do período converte. Não unificar sem revisar os contratos de entrada. As diferenças no FCA continuam registradas no [mapa do núcleo](fase-3-4.md#comparações-a-preservar).

**Próxima extração: biomassa.** `_calcularBiomassa(populacao, consumoKg, pesoG)` depende apenas da taxa global `_obterTaxa(pesoG)` e de `Math.round`. Recebe animais, kg de ração diária e g/animal. Retorna null sem taxa ou consumo positivo; com dados válidos devolve biomassa em kg, quantidade de animais arredondada e sobrevivência percentual calculada antes desse arredondamento. O divisor população não é validado pela função. Caracterizar população zero, limites da taxa, quantidade fracionária, sobrevivência acima de 100% e ausência de oferta antes de mover. Os cinco pontos de chamada ficam em `_resumoFazenda`, `abrirViveiro` (dois), `verCurvaCrescimento` e `_simularDadosViveiro`; eles selecionam biometria e histórico, inclusive o recorte retrospectivo. Manter essa seleção e as correções por despesca nos chamadores. Carregar a taxa antes da biomassa e testar ambos após atualização offline.

#### O que mais entrou no módulo, e o que ele ainda não resolve

Além dos dois auxiliares acima, passaram para `app/js/consumo-racao.js`:
`_racaoPorSemana`, `_simFutRacaoPorDia`, `_ultimaRacaoData` e
`_proximoDiaRacao`. Os corpos foram movidos linha por linha; nenhuma fórmula
mudou.

**Resolvido na revisão da fase.** `_racaoPorSemana` dependia de
`calcularDiasCultivo` e `_simFutRacaoPorDia` de `_parseDataLocal`, e as duas
ainda moravam no `app/script.js` — carregado sozinho, o módulo de consumo
levantava `ReferenceError`. As duas funções **passaram para
`app/js/datas-locais.js`**, que carrega antes. O módulo de consumo encontra
tudo o que chama, e o ensaio em Chromium agora confere **valores de verdade**,
não mais a mensagem de erro.

Fora da extração, por dependerem de `viveiros` global ou de tela:
`_racoesDoDia` (índice no array global), `_racaoLancamentosAtivo` (usa
`_precoKgRacao`), `_calcTotalRacao` e `_atualizarChipUltimoRacao`.

#### Três bases de biomassa convivem, e não são erro

| origem | fórmula | onde |
|---|---|---|
| inferida do consumo | `consumoKg / (taxa/100)` | `_calcularBiomassa` |
| em pé, por população | `restante * gramatura / 1000` | `_seriesCiclo` |
| por cenário de sobrevivência | `sobreviventes * peso / 1000` | `_semanaCenario`, simulação |

A primeira estima a partir do que o animal comeu; as outras partem de quantos
animais se supõe que existem. Nenhuma foi alterada nesta fase.



## Dependências entre os módulos

Ordem de carga em `app/index.html`, que é também a ordem de dependência. Cada
arquivo só pode chamar o que vem **acima** dele:

```
js/numeros-br.js        nada
js/datas-locais.js      nada
js/consumo-racao.js     datas-locais  (calcularDiasCultivo, _parseDataLocal, _maAddDias)
js/taxa-arracoamento.js nada
script.js               todos os anteriores
```

Isso é verificado, não só escrito:

- `test/sw-rede-primeiro.test.js` recusa o HTML se `datas-locais.js` não vier
  antes de `consumo-racao.js`, e recusa qualquer módulo que venha depois do
  `script.js`.
- O mesmo arquivo tem a guarda que exige **todo script próprio** dentro de
  `ESSENCIAIS` no `sw.js`; sem isso a tela não abre offline.
- O ensaio em Chromium carrega os módulos na ordem publicada, com o worker
  novo e sem rede, e confere o resultado de cada um.

### Duas conversões de data convivem, de propósito

| função | aceita | não aceita |
|---|---|---|
| `_maParse(s)` | `"AAAA-MM-DD"` | `Date`, data com hora |
| `_parseDataLocal(d)` | `"AAAA-MM-DD"`, `"…THH:MM"`, `Date`, mês/dia ausentes | — |

Concordam no caso bem formado e divergem fora dele: `_maParse("2026-03-05T18:30")`
devolve data inválida, e `_maParse(new Date())` levanta erro. **Não foram
unificadas**: cada uma tem seus chamadores, e juntar mudaria o comportamento de
um dos lados. A diferença está caracterizada em `test/datas-locais.test.js`.

### Limite do simulador de testes

Os módulos rodam dentro de um `vm`, que é outro *realm* de JavaScript. Três
coisas não atravessam e já pareceram defeito do aplicativo quando não eram:

- `deepStrictEqual` compara protótipo: arrays devolvidos pelo módulo precisam
  passar por `JSON.parse(JSON.stringify(...))` antes da comparação;
- `assert.throws(fn, TypeError)` compara construtor: comparar a **mensagem**;
- `x instanceof Date` é falso para um `Date` criado no processo de teste — por
  isso o ramo `Date` de `_parseDataLocal` é conferido no ensaio em Chromium,
  onde há um realm só.

### Biomassa inferida do consumo (Fase 3.4.3)

`app/js/biomassa.js` leva `_calcularBiomassa(populacao, consumoKg, pesoG)`,
movida do `app/script.js` sem alterar uma linha. Carrega **depois** de
`js/taxa-arracoamento.js`, de quem depende, e antes do `script.js`.

É **uma das três** maneiras de estimar biomassa no app, e a única que mora
neste arquivo. As outras duas continuam onde estavam, em `_seriesCiclo` e em
`_semanaCenario`; a tabela comparativa está na seção da fase 3.4.2.

Os cinco pontos de chamada seguem no script principal: `_resumoFazenda`,
`abrirViveiro` (dois), `verCurvaCrescimento` e `_simularDadosViveiro`. Eles é
que escolhem a biometria, o recorte do histórico e as correções por despesca.

#### O que ficou caracterizado, e não corrigido

| comportamento atual | efeito |
|---|---|
| `quantidade` arredondada; `sobrevivencia` calculada sobre a **não** arredondada | diferença pequena e permanente entre os dois números |
| sem guarda de população | `0` e `null` dão `Infinity`; `undefined` dá `NaN`; negativa dá negativo |
| consumo em texto **não** numérico | devolve objeto com `NaN` nos três campos, **não** `null` |
| consumo em texto numérico (`"68"`) | é aceito e calcula |
| sobrevivência acima de 100% | não é limitada |

A terceira linha é a que mais engana: `if (res)` sozinho não protege, porque o
retorno existe. Os cinco chamadores testam `res.biomassa > 0`, que é falso
para `NaN`, e por isso o efeito prático hoje é o mesmo. Nenhum deles foi
alterado.

#### Divergência identificada no preparo da população

O número de povoados é lido em **oito** lugares, com quatro variantes:

```
Number(String(x || "").replace(/\./g, ""))        →  "" vira 0
x ? Number(String(x).replace(/\./g, "")) : null   →  vazio vira null
x ? Number(String(x).replace(/\./g, "")) : 0      →  vazio vira 0   (_seriesCiclo)
parseFloat(String(x).replace(/\./g, ""))          →  aceita decimal
```

E `_resumoFazenda` passa `Number(v.totalPovoado)` **sem tirar os pontos**.

**Consultado o banco de produção em 30/11/2026: nenhum dos 181 registros de
viveiro tem ponto em `total_povoado`** — 123 são só dígitos e 58 estão vazios.
O `replace(/\./g, "")` defende um formato que não existe mais, e a variante
sem ele dá o mesmo resultado hoje. A divergência é latente, não ativa, e **não
foi corrigida**: unificar as quatro mudaria o que três chamadores recebem
quando o campo está vazio.

### Mapa para a Fase 3.4.4 — crescimento diário e semanal

| função | depende de | risco |
|---|---|---|
| `_crescSemanalSerie(s)` | nada: recebe a série pronta | **baixo** — candidata natural |
| `_semanaVariacaoFca(a, b)` | nada | **baixo** |
| `_semanaBiometrias(bios, ini, fim)` | nada | baixo |
| `_crescSemanalCiclo(ciclo)` | `_seriesCiclo` | alto — deixar onde está |
| `_simFutProjecao(viveiro, alvoG, gSem)` | `_parseDataLocal` (já é módulo), `_hojeLocal` (ainda no script) | médio |

O padrão desta fase se repete: `_hojeLocal` é a única dependência que
precisaria mudar de lugar antes, e ela é de duas linhas
(`_dataLocalISO(new Date())`). `_dataLocalISO` viria junto.

A divisão por sete em `_simFutProjecao` converte uma **meta semanal informada**
em ritmo diário; `_crescSemanalSerie` mede o **crescimento observado** entre a
primeira e a última biometria. São origens diferentes e não se substituem —
já registrado em [comparações a preservar](fase-3-4.md#comparações-a-preservar).

### Crescimento observado entre pesagens (Fase 3.4.4)

`app/js/crescimento.js` leva `_crescSemanalSerie` e `_semanaBiometrias`,
movidas do `app/script.js` sem alterar uma linha. Não depende de nenhum outro
módulo.

`_crescSemanalSerie` usa **só o primeiro e o último ponto** da série e divide
o ganho pelo intervalo real em dias, trazendo para base de sete. Não é a média
das semanas nem o ganho da última: é a inclinação do período. É isso que a
torna indiferente ao espaçamento irregular das biometrias.

`_semanaBiometrias` escolhe o **par** entre o qual a conta é feita. Ficou no
mesmo módulo porque é a seleção que define o intervalo — e a mesma seleção
alimenta o FCA do período, da fase seguinte.

#### O que ficou caracterizado

| comportamento atual | efeito |
|---|---|
| ganho zero devolve `0`; ausência de pesagem devolve `null` | não colapsar os dois: "não cresceu" é informação |
| ganho negativo sai negativo | pesagem mal amostrada aparece como está, sem piso |
| duas pesagens no mesmo dia, ou série invertida | `null` pela guarda `dDias > 0`, sem divisão por zero |
| `_semanaBiometrias` compara os **dez** primeiros caracteres | pesagem gravada com hora casa com a data escolhida na tela |
| datas repetidas | `find` fica com a **primeira** ocorrência, não a mais recente |
| nenhuma das duas arredonda | quem formata é a tela |

#### `_hojeLocal` e `_dataLocalISO` foram para `datas-locais.js`

Mesmo movimento da fase 3.4.2 com `calcularDiasCultivo`. `_hojeLocal` é o fim
da janela de quase todo cálculo do app (58 chamadas) e `_dataLocalISO` é de
quem ela depende (12). As duas são puras e nenhuma outra página as usa.
A extração remove a última dependência de `_simFutProjecao` no script
principal — é o que destrava a fase de projeções.

#### O que **não** foi movido, e por quê

- `_crescSemanalCiclo` depende de `_seriesCiclo`: fica no principal, como
  previsto no mapa.
- `_semanaVariacaoFca(anterior, atual)` é **variação percentual de FCA**, não
  de crescimento. Pôr num módulo de crescimento só porque é pequena e pura
  seria dar ao módulo uma responsabilidade que não é dele. Vai com a fase de
  FCA.
- `_simFutProjecao` continua reservada para a fase de projeções. Não houve
  necessidade técnica de antecipá-la: o que ela precisava já saiu daqui.

### Mapa para a próxima fase — FCA

São **oito** divisões em seis lugares, e elas **não são versões uma da outra**:

| onde | fórmula | denominador |
|---|---|---|
| `abrirViveiro` (3312) | `totalRacao / biomassaProduzida` | biomassa em pé **+ despescada** |
| `abrirViveiro` (3309) | FCA travado na última biometria | numerador e denominador da **mesma data** |
| `_seriesCiclo` (12071) | `racAcum / bm` | biomassa **em pé** na data |
| `_seriesCiclo` (12123) | `rac / produzido` | produzido, com despescas parciais |
| `_semanaCenario` (16216-16220) | **três de uma vez**: `anterior = racaoAntes / b1`, `atual = (racaoAntes + racaoPeriodo) / b2` e `semanal = racaoPeriodo / ganho` | biomassas do cenário; o do período divide pelo **ganho**, não pela biomassa |
| `_simularDadosViveiro` (8760) | `racaoTotal / produzido`, zero se não produziu | produção simulada |

Três diferenças a preservar, já registradas em
[comparações a preservar](fase-3-4.md#comparações-a-preservar):

1. **Ração zero com ganho positivo**: o `semanal` de `_semanaCenario` devolve
   zero;
   `_seriesCiclo` representa o intervalo como lacuna (`null`). Contratos
   diferentes, não um erro de um dos lados.
2. **Arredondamento**: `_seriesCiclo` fixa em duas casas no próprio array
   (`toFixed(2)`); `abrirViveiro` formata só na saída. O primeiro perde
   precisão para quem consumir a série depois.
3. **O FCA travado** (3283) existe porque, entre pesagens, a ração continua
   subindo e a biomassa fica parada no peso da última medição — o índice
   subia sozinho. Qualquer extração precisa levar essa trava junto, não só a
   divisão.

Candidata de baixo risco para começar: `_semanaVariacaoFca`, pura e com dois
chamadores. As cinco divisões acima estão presas a seus contextos e **não**
devem ser unificadas numa função só.

### Conversão alimentar (Fase 3.4.5)

`app/js/conversao-alimentar.js` leva `_semanaCenario` e `_semanaVariacaoFca`,
movidas do `app/script.js` sem alterar uma linha. Não depende de nenhum outro
módulo.

**Três das oito divisões de FCA vieram juntas, dentro da mesma função.** É o
que preserva o contexto: elas não foram separadas, renomeadas nem aproximadas
umas das outras.

| campo | divide | responde |
|---|---|---|
| `anterior` | `racaoAntes / b1` | ração por quilo até a pesagem **anterior** |
| `atual` | `(racaoAntes + racaoPeriodo) / b2` | índice **acumulado** até agora |
| `semanal` | `racaoPeriodo / ganho` | ração por quilo **a mais** no período |

A terceira é a que mais se confunde com as outras duas. Ela divide pelo
**ganho**, não pela biomassa, e é a única que responde se o período valeu a
pena.

As outras cinco ficaram onde estavam: o FCA travado e o de biomassa produzida
em `abrirViveiro`, os dois de `_seriesCiclo` e o da simulação. Continuam
presas ao contexto que as sustenta.

#### Três ausências, três significados

| condição | campo | valor | por quê |
|---|---|---|---|
| `b1 <= 0` | `anterior` | `null` | não havia biomassa para comparar |
| `b2 <= 0` | `atual` | `null` | idem |
| `ganho <= 0` | `semanal` | `null` | ração sem ganho não tem índice; zero diria "converteu de graça" |
| `racaoPeriodo = 0` com ganho | `semanal` | **`0`** | houve ganho sem ração: o índice é zero mesmo |

A última linha é o contrário da anterior e **não** coincide com `_seriesCiclo`,
que representa o mesmo intervalo como lacuna. Os dois contratos convivem de
propósito — já registrado em
[comparações a preservar](fase-3-4.md#comparações-a-preservar).

`_semanaVariacaoFca` exige base **positiva** e atual **finito**: é assim que
`null`, `NaN` e `Infinity` vindos das ausências são descartados antes de virar
percentual.

#### Não extraído, por responsabilidade

`_semanaPreco(peso, itens)` é pura e pequena, mas é **preço por gramatura**,
não conversão. Fica como candidata a um módulo de precificação, junto com o
que mais existir desse assunto.

### Mapa para a Fase 3.4.6 — projeções de produção

| função | depende de | risco |
|---|---|---|
| `_simFutCrescMedido(viveiro)` | `_parseDataLocal` (módulo) | **baixo** |
| `_simFutProjecao(viveiro, alvoG, gSem)` | `_parseDataLocal`, `_hojeLocal` (ambos módulos) | **baixo** — as duas dependências saíram na 3.4.4 |
| `_simFutInicioOferta`, `_simFutSemanasOferta` | `_parseDataLocal`, `_hojeLocal` e **uma à outra** | baixo, se forem juntas |
| `_simFutGSem(viveiro)` | DOM (`_ajudaBtn`, `_ajudaToggle`) | **alto** — mistura cálculo e tela |
| `_simFutResultadoHtml`, `_simFutPainel` | DOM | alto — apresentação |
| `_simularDadosViveiro(viveiro)` | `_custosCicloAtivo`, `_consumoUltimoDia`, `_calcularBiomassa` | médio |

**Nenhuma dependência de calendário bloqueia mais a fase**: `_parseDataLocal`
e `_hojeLocal` estão em `datas-locais.js` desde a 3.4.4. O que separa as
candidatas de baixo risco das outras agora é só o DOM.

Duas coisas a preservar ao mexer em `_simFutProjecao`:

1. **A divisão por sete é uma conversão de intenção**, não uma medição:
   `gSem` é a meta semanal que o produtor informou, e vira ritmo diário. Não
   confundir com `_crescSemanalSerie`, que mede o passado.
2. **O peso de hoje é projetado a partir da última biometria**
   (`pesoUltBio + gDia × diasDesdeBio`), com `diasDesdeBio` nunca negativo.
   Uma biometria futura não puxa o peso para trás.

### Projeções de produção (Fase 3.4.6)

`app/js/projecoes.js` leva `_simFutCrescMedido`, `_simFutProjecao`,
`_simFutInicioOferta` e `_simFutSemanasOferta`. Corpos movidos linha por
linha. Depende só de `js/datas-locais.js`.

#### Medido e projetado continuam separados

| função | olha para | a divisão por sete |
|---|---|---|
| `_simFutCrescMedido` | **trás** — primeira e última pesagem | transforma ganho observado em ritmo semanal |
| `_simFutProjecao` | **frente** — meta informada | transforma meta semanal em ritmo diário |
| `_crescSemanalSerie` (js/crescimento.js) | **trás** — série do ciclo | idem à primeira, mas aceita ganho negativo |

A diferença entre a primeira e a terceira é o que cada uma faz com o encolhimento:
`_simFutCrescMedido` devolve `null`, porque é uma **sugestão de ritmo** e
sugerir encolhimento não ajuda; `_crescSemanalSerie` devolve o negativo,
porque está **medindo**. As três foram testadas com o mesmo histórico para
que ninguém as unifique.

#### Caracterizado

| comportamento atual | efeito |
|---|---|
| `diasDesdeBio` tem piso em zero | pesagem com data futura não puxa o peso para trás |
| `diasFalta` e `semanas` arredondam para **cima** | 1,5 dia vira 2; 8 dias viram 2 semanas |
| meta já atingida | `diasFalta` e `semanas` em zero, `dataAlvo` = hoje |
| ração **zero** lançada hoje | **não** adianta o início da oferta: folga registrada não é oferta |
| guarda de 60 voltas em `_simFutSemanasOferta` | data-alvo distante não trava a tela |
| `de` e `ate` saem como `Date` | quem formata é a tela |

**Divergência registrada, não corrigida:** o terceiro parâmetro de
`_simFutSemanasOferta` chama-se `domingo` e **liga** o domingo como dia de
oferta — `true` dá semanas de sete dias, `false` dá seis. O nome sugere o
contrário a quem lê de fora, e eu mesmo entendi ao contrário ao escrever o
teste; só caiu quando medi. Renomear mexeria nos chamadores, que não são
desta fase.

#### Não extraído, e por quê

- `_simFutGSem` lê do DOM (`_ajudaBtn`, `_ajudaToggle`): fica, como previsto.
- `_simularDadosViveiro` não tem DOM e seria movível, **mas depende de
  `_custosCicloAtivo`**, que é função do domínio de **custos** e continua no
  script principal. Movê-la agora criaria um módulo de projeções que alcança o
  script para fazer conta de custo — a mesma forma de acoplamento que a fase
  3.4.2 teve de desfazer. Vai junto com os custos.

### Mapa para a Fase 3.4.7 — indicadores e fechamento de ciclo

**`_seriesCiclo` está pronta para sair.** Conferido no corpo das suas 90
linhas: nenhum acesso ao DOM, nenhuma global, e as três funções que chama já
são módulos — `_consumoAcumuladoCicloAte`, `calcularDiasCultivo` e
`formatarData`. Era ela que prendia `_crescSemanalCiclo` desde a fase 3.4.4;
as duas podem ir juntas.

| função | depende de | risco |
|---|---|---|
| `_seriesCiclo(ciclo)` | só módulos | **baixo** — apesar do tamanho |
| `_crescSemanalCiclo(ciclo)` | `_seriesCiclo` | **baixo**, se for junto |
| `_numeroCicloAtual`, `_numeroCicloEncerrado`, `_ciclosEncerradosOrdenados` | entre si; `_numeroCicloAtual` lê a global `viveiros` | médio — resolver a global primeiro |
| `salvarEncerramentoCiclo` | DOM, banco, 209 linhas | **alto** — separar o cálculo da gravação antes |

Ao mexer em `_seriesCiclo`, preservar: as duas divisões de FCA que ela
carrega (`racAcum / bm` e `rac / produzido`), o `toFixed(2)` aplicado **dentro
do array** — e não só na saída, como em `abrirViveiro` — e o último ponto da
série, que usa a produção real em vez da estimada.

### Indicadores de ciclo (Fase 3.4.7)

`app/js/indicadores-ciclo.js` leva `_seriesCiclo`, `_crescSemanalCiclo` e
`_indicadoresEncerramento`. Depende de `js/consumo-racao.js` e
`js/datas-locais.js`; o teste em Chromium recusa o HTML se qualquer um dos
dois vier depois.

`_crescSemanalCiclo` estava presa desde a fase 3.4.4, por depender de
`_seriesCiclo`. Saíram juntas.

#### O que a série é

Um ponto por **biometria**, na ordem das datas. Não é série temporal regular:
os intervalos são os que o produtor mediu. Carrega **duas das oito divisões de
FCA** — `racAcum / bm` (biomassa em pé) e `rac / produzido` (produção, com
parciais). A segunda existe porque, depois de uma despesca parcial, a biomassa
em pé cai mas a produção não, e o índice da primeira subiria sem o camarão ter
convertido pior.

**Arredonda dentro do array**, ao contrário de `abrirViveiro`, que formata só
na saída. **O último ponto usa a produção real** quando o ciclo foi encerrado —
é o único ponto que não é inferência.

#### As 209 linhas de `salvarEncerramentoCiclo`, mapeadas

| natureza | onde | o que é |
|---|---|---|
| **DOM** | 7 linhas, no início | lê os cinco campos do formulário e o elemento de erro |
| **Validações** | ~15 linhas | data, produção e peso positivos; trava contra duplo toque |
| **Cálculo** | 19 linhas contíguas | produção total, FCA, produtividade e sobrevivência |
| **Gravação** | 2 chamadas | payload do ciclo e a RPC atômica `encerrar_ciclo` |
| **Resto** | comentários e montagem de payload | |

**Só o bloco de cálculo saiu**, virando `_indicadoresEncerramento`. A
operação de encerramento não foi tocada: validações, payload e a RPC atômica
seguem iguais, inclusive a idempotência por `ciclo_id`.

A substituição foi mecânica — as fórmulas vieram linha por linha. Como
`salvarEncerramentoCiclo` **não tem teste** (escreve no banco por RPC), há uma
guarda específica que lê o código-fonte e confere que os quatro nomes saem
mesmo da função extraída. Sem ela, renomear um campo de um lado só faria o
encerramento gravar `undefined` no relatório, sem erro nenhum.

**Não extraído:** validações e DOM ficam onde estão. Separá-los exigiria mudar
a ordem das checagens, e a ordem é o que garante que nada é gravado antes de
tudo ser validado.

## Balanço da modularização zootécnica (fases 3.1 a 3.4.7)

| módulo | linhas | funções | depende de |
|---|---:|---:|---|
| `numeros-br.js` | 57 | 6 | — |
| `datas-locais.js` | 73 | 8 | — |
| `consumo-racao.js` | 110 | 7 | datas-locais |
| `taxa-arracoamento.js` | 31 | 1 | — |
| `biomassa.js` | 36 | 1 | taxa-arracoamento |
| `crescimento.js` | 36 | 2 | — |
| `conversao-alimentar.js` | 48 | 2 | — |
| `projecoes.js` | 109 | 4 | datas-locais |
| `indicadores-ciclo.js` | 173 | 3 | consumo-racao, datas-locais |
| **total** | **673** | **34** | |

`app/script.js` saiu de **16.562** linhas (na `main`) para **16.175**. A
diferença é menor que as 673 dos módulos porque cada extração levou junto os
comentários que explicam a conta, e os módulos ganharam cabeçalhos novos — o
que saiu do script é código, o que entrou nos módulos é código **mais** a
explicação de por que ele é daquele jeito.

Testes: **366 → 389**, zero falhas, zero ignorados.

### Dependências remanescentes

Nenhum módulo depende do `app/script.js`. A ordem de carga em
`app/index.html` é a ordem de dependência, e três testes a verificam.

O que **ainda** prende funções zootécnicas ao script principal:

| função | prende por |
|---|---|
| `_simularDadosViveiro` | `_custosCicloAtivo` — domínio de **custos** |
| `_simFutGSem` | DOM (`_ajudaBtn`, `_ajudaToggle`) |
| `abrirViveiro`, `verCurvaCrescimento` | são telas: montam HTML e leem o estado global |
| `salvarEncerramentoCiclo` | validações e gravação, por desenho |

### Próxima etapa recomendada: custos

É a única fronteira que ainda divide um domínio ao meio. `_custosCicloAtivo`,
`_custosManuaisDoCiclo`, `_custoFixoRateado`, `_custoRacaoEstimado`,
`_normNomeCusto`, `_melhorRotulo` e `_custoFixoCatLabel` já aparecem como
funções puras no inventário, e são elas que impedem `_simularDadosViveiro` de
sair — a última função zootécnica bloqueada por motivo que **não** é DOM.

Depois dela, o que resta é interface: as telas só saem do script quando os
atributos `onclick` virarem delegação de eventos, e isso é a tarefa separada
descrita em [Para onde vai o JavaScript](#para-onde-vai-o-javascript-módulos-es).

### Custos de produção (Fase 3.5.1)

`app/js/custos.js` leva nove funções que respondem a partir dos argumentos:
`_custosManuaisDoCiclo`, `_custoFixoValeNaData`, `_custoFixoCatLabel`,
`_ehCustoRacao`, `_ratearIgual`, `_custoRacaoEstimado`, `_semAcento`,
`_normNomeCusto` e `_melhorRotulo`. Corpos movidos linha por linha.

#### Três critérios que parecem detalhe e são regra

1. **`_custosManuaisDoCiclo` casa pelo `cicloId` quando AMBOS os lados têm**;
   só cai na janela de datas para lançamento legado, sem id. É a correção de
   uma regressão real: o backfill deu `cicloId` a lançamentos antigos, e a
   janela sozinha trazia custo de ciclo encerrado para o ciclo novo. Inverter
   a ordem reintroduz o defeito.
2. **`_custoFixoValeNaData` trata "sem data de fim" e `ativo === false` como
   casos distintos.** O segundo é registro anterior ao campo de vigência.
   Juntar os dois apagaria a diferença.
3. **`_ratearIgual` e `_custoRacaoEstimado` devolvem `null`, não zero**, quando
   não há o que ratear ou estimar. Zero diria "custou nada", e a tela
   distingue os dois.

A janela de datas é **inclusiva nas duas pontas**. Nada no módulo arredonda:
o valor sai cru e quem formata é a tela.

#### A cadeia de rateio NÃO veio, e o motivo é diferente dos anteriores

`_custoFixoRateado` → `_custoFixoRateadoPorItem` → `_rateioFixoDia`,
`_viveirosAtivosNaData`, `_viveiroPausadoEm`.

Essa cadeia lê duas variáveis de **estado** do aplicativo — `custosFixos` (24
referências no script) e `viveiros` — e não apenas chama funções. Nas fases
anteriores, o que prendia um módulo eram **funções** que ainda moravam no
script, e bastou movê-las. Aqui é diferente: um módulo que lê estado global
passa a depender do ciclo de vida do app, que é outra coisa.

Tirar a cadeia exigiria passar `custosFixos` e `viveiros` por parâmetro em 8,
4, 5 e 6 pontos de chamada. É uma mudança de assinatura ampla, não uma
extração — e não cabia nesta fase.

#### Consequência: `_simularDadosViveiro` continua no script

Ela depende de `_custosCicloAtivo`, que depende da cadeia de rateio. **As
dependências não foram resolvidas**, então a função não se moveu. Segue como
a última função zootécnica bloqueada por motivo que não é DOM — agora com o
bloqueio localizado com precisão: é o acesso a estado global no rateio.

### Pendência de cobertura registrada

**`salvarEncerramentoCiclo` não tem teste funcional.** São 209 linhas que
leem cinco campos do formulário, validam, calculam e gravam por RPC atômica —
a operação mais consequente do aplicativo, e a única sem rede de proteção.

O que existe hoje: a guarda estática criada na fase 3.4.7, que lê o
código-fonte e confere que os quatro indicadores vêm mesmo de
`_indicadoresEncerramento`. Ela protege a fiação da extração, **não** a
operação: validações, payload e a chamada à RPC seguem sem teste.

Cobrir exigiria um dublê do `supabaseClient` que registre a chamada a
`encerrar_ciclo` e o payload, no mesmo molde do banco falso do webhook em
`test/helpers/webhook-banco-falso.mts`. É trabalho de uma fase própria.

### Mapa para a próxima fase — precificação

| função | depende de | risco |
|---|---|---|
| `_precosFrescos(linhas, hojeYmd, validadeDias)` | só a constante `PRECOS_VALIDADE_DIAS` | **baixo** — levar a constante junto |
| `_precoGramaDoLancamento(grupo, prod)` | nada | **baixo** |
| `_semanaPreco(peso, itens)` | nada | **baixo** |
| `_precoEdicaoRacao(racaoAtual, novoTipo)` | `_racaoDerivada` | baixo, se for junto |
| `_precoKgRacao(r)` | a global `tiposRacao` | **médio** — mesmo caso do rateio |

Quatro das cinco são puras. `_precoKgRacao` lê estado global, como o rateio
dos custos fixos — e as duas juntas desenham o limite atual da modularização:
**o que falta extrair não está preso a funções, está preso a estado.**
