# Confirmações da tela de Configurações — diagnóstico e conserto

Relato: abrir "Excluir minha conta" e, sem cancelar, tocar em "Sair da conta"
deixa os dois painéis de confirmação no ar ao mesmo tempo.

Confirmado e consertado. A investigação encontrou **duas coisas a mais** que não
estavam no relato — uma delas mais séria que o defeito relatado, e a outra fora
do alcance deste conserto.

Tudo abaixo foi medido dirigindo o aplicativo em Chromium, num viewport de
celular (Pixel 7), antes e depois. Nenhuma conta foi excluída: o dublê do
Supabase registra a chamada de `excluir-conta` e devolve erro, sem executar
nada.

---

## 1. Causa raiz

Dois interruptores independentes, cada um olhando só o seu próprio painel:

```js
function confirmarSairConta() {
  const el = document.getElementById("cfg-sair-confirm");
  if (el) el.style.display = el.style.display === "none" ? "block" : "none";
}

function confirmarExcluirConta() {
  const el = document.getElementById("cfg-excluir-confirm");
  if (el) el.style.display = el.style.display === "none" ? "block" : "none";
}
```

Nenhum dos dois sabe que o outro existe. Abrir um não fecha o outro, em
qualquer ordem. Os botões "Cancelar" pioravam o quadro: eram `onclick` soltos
no HTML, escondendo cada um o seu próprio painel e nada mais.

**É defeito de interface e de controle de estado dentro da tela.** Não há
estado fora do DOM: nenhuma variável de módulo guarda a situação dos painéis, e
`voltarMenuGestao()` esvazia o `#area-gestao` enquanto `abrirConfiguracoes()`
redesenha a tela inteira. Autenticação, permissões, RLS e a lógica de exclusão
não têm parte nisso e não foram tocadas.

---

## 2. O que a medição encontrou além do relato

### 2.1 A palavra EXCLUIR atravessava aberturas do painel — grave

Nenhum dos caminhos de fechamento limpava o campo. Medido antes do conserto:

| passo | painel de exclusão | campo |
|---|---|---|
| tocou "Excluir minha conta" | ABERTO | `""` |
| digitou a palavra | ABERTO | `"EXCLUIR"` |
| tocou "Cancelar" | fechado | **`"EXCLUIR"`** |
| tocou "Excluir minha conta" de novo | ABERTO | **`"EXCLUIR"`** |
| tocou "Excluir tudo" | — | **chamou `excluir-conta`** |

Quem digitasse a palavra, desistisse no Cancelar e depois reabrisse o painel
encontrava o campo **já preenchido**: um único toque de distância de apagar a
conta e todos os dados, sem ter escrito nada naquela abertura.

Vale também para o interruptor — tocar duas vezes em "Excluir minha conta"
fechava o painel e guardava o texto.

Isto é mais sério que o defeito relatado, que é visual. Aqui a confirmação
explícita que protege uma operação sem volta estava sendo herdada de uma
tentativa anterior e abandonada.

### 2.2 A função `excluir-conta` NÃO EXISTE no projeto — fora deste conserto

`excluirMinhaConta` chama:

```js
await supabaseClient.functions.invoke("excluir-conta", { body: {} });
```

Levantamento no projeto `bzlzjjodzyxvkakfmmxw` (o que o aplicativo usa, pelo
`SUPABASE_URL`), em 30/11/2026, pela API de gestão:

| Edge Functions publicadas |
|---|
| `criar-assinatura`, `whatsapp-webhook`, `asaas-diagnostico`, `assinar-cartao`, `asaas-webhook`, `assinar-pix`, `admin-clientes-` |

**`excluir-conta` não está entre elas.** Duas confirmações independentes: a
listagem acima e uma consulta direta pelo slug, que respondeu
`NotFoundException`. A pasta `supabase/functions/` do repositório também não a
tem.

Consequência: hoje o botão "Excluir tudo" chama algo que não existe, recebe
erro, e o aplicativo mostra *"Não foi possível excluir a conta. Tente de novo
ou fale com o suporte."* **Nenhum dado é apagado.** Quem pediu para sair
continua com a conta no ar.

Isto **não foi corrigido aqui**, de propósito. Criar ou publicar a função é
exatamente "alterar a lógica de exclusão de dados", que o pedido lista como
proibido sem autorização, e é mudança em produção. Fica registrado para
decisão. Vale dizer que o lado bom do quadro atual é que **nenhum dos defeitos
de interface acima chegou a apagar a conta de ninguém** — não porque a
interface protegeu, mas porque a operação não existia.

### 2.3 O que já estava certo

O pedido pede para impedir estado residual ao reabrir as Configurações. Medido:
**já não havia**. `voltarMenuGestao()` esvazia o `#area-gestao`
(`htmlRestante: 0`) e `abrirConfiguracoes()` redesenha a tela inteira, então os
painéis renascem fechados e o campo vazio.

Não acrescentei código de limpeza ali porque não faria nada. Em vez disso, a
propriedade ficou **presa por teste**, para que ninguém a perca ao mexer na
navegação.

---

## 3. O conserto

Um só lugar passa a decidir o estado dos dois painéis:

```js
function _cfgConfirmar(qual) {
  const sair = document.getElementById("cfg-sair-confirm");
  const excluir = document.getElementById("cfg-excluir-confirm");
  const inp = document.getElementById("cfg-excluir-input");
  const fechado = (el) => !el || el.style.display === "none";
  const abrirSair = qual === "sair" && fechado(sair);
  const abrirExcluir = qual === "excluir" && fechado(excluir);
  if (sair) sair.style.display = abrirSair ? "block" : "none";
  if (excluir) excluir.style.display = abrirExcluir ? "block" : "none";
  if (inp && !abrirExcluir) inp.value = "";
}
```

- `confirmarSairConta()` e `confirmarExcluirConta()` passaram a chamá-la;
- os dois "Cancelar" passaram a chamar `_cfgConfirmar(null)`, que fecha os dois
  e zera o campo, em vez de cada um mexer no `style.display` do seu painel;
- o comportamento de interruptor foi preservado: tocar de novo no mesmo botão
  fecha o painel;
- **o campo é zerado em todo caminho de fechamento**, porque a condição é
  "o painel de exclusão não vai ficar aberto", e não "alguém tocou em Cancelar".

### Segundo cadeado na exclusão

```js
const painel = document.getElementById("cfg-excluir-confirm");
if (!painel || painel.style.display === "none") return;
```

A palavra é o primeiro cadeado; este fecha o caminho de quem chegue à função
sem o painel no ar. Operação sem volta merece dois, e um deles não deveria
depender do conteúdo de um campo de texto.

### Resultado medido

| caso | antes | depois |
|---|---|---|
| exclusão aberta, toca em "Sair da conta" | **os dois abertos** | só a saída |
| saída aberta, toca em "Excluir minha conta" | **os dois abertos** | só a exclusão |
| digita a palavra, Cancelar, reabre | campo **`"EXCLUIR"`** | campo vazio |
| digita a palavra, fecha pelo interruptor, reabre | campo **`"EXCLUIR"`** | campo vazio |
| "Excluir tudo" com o painel fechado | chamava | não chama |
| "Sim, sair" | encerra sessão | encerra sessão, e não chama a exclusão |
| Voltar e reabrir as Configurações | já nascia limpo | continua limpo |

---

## 4. O que NÃO foi alterado

- **Autenticação, permissões, RLS e a lógica de exclusão**: nada. `sairUsuario`
  e o corpo de `excluirMinhaConta` depois da validação seguem idênticos.
- **A função `excluir-conta`**: não foi criada nem publicada (item 2.2).
- **Minúsculas e espaços continuam aceitos** no campo. `inp.value.trim()
  .toUpperCase() !== "EXCLUIR"` aceita `excluir`, `Excluir` e `  EXCLUIR  `.
  É tolerância razoável — quem digita "excluir" quis dizer EXCLUIR, e o campo
  tem `autocapitalize="characters"` justamente para ajudar. Ficou
  **caracterizado em teste** para que a tolerância seja escolha, e não
  acidente; apertar isso agora só criaria atrito em cima de quem já decidiu.
- **O botão "voltar" do Android com um painel aberto** sai das Configurações
  inteiras em vez de só fechar o painel: `_voltarBotaoVisivel()` procura
  `.botao-voltar-form`, e os painéis usam `.cfg-sair-cancelar`. É o
  comportamento de antes, não foi relatado, e mexer nele é mexer na navegação
  global. Registrado, não tocado.

---

## 5. Testes

`test/configuracoes-confirmacoes.test.js` — 12 casos, 10 deles dirigindo o
aplicativo em Chromium num viewport de celular. Cobrem, na ordem do pedido:

| pedido | caso |
|---|---|
| abrir exclusão e depois saída | caso 2 |
| abrir saída e depois exclusão | caso 3 |
| cancelar ambas as operações | caso 4 |
| fechar e reabrir as configurações | caso 7 |
| limpeza do campo de confirmação | casos 4, 5 e 6 |
| ambiente mobile | contexto `devices["Pixel 7"]`, todos os casos |
| exclusão só com confirmação explícita e palavra válida | casos 8 e 9 |
| nenhuma exclusão real | o dublê registra e devolve erro |

Mais dois que a medição pediu: a saída encerra a sessão **e não chama a
exclusão** (caso 10, com o registro atravessando a navegação para o
`login.html` pelo `sessionStorage`), e uma leitura do próprio arquivo que
recusa a volta do `style.display` solto nos botões.

**Oito defeitos plantados**, um a um, para conferir que o teste cai: devolver
cada um dos dois interruptores independentes, parar de zerar o campo, tirar o
cadeado do painel no ar, fazer a saída deixar de fechar a exclusão, e devolver
o `display='none'` solto em cada um dos dois "Cancelar". Todos pegos.

Suíte completa: **263 testes, nenhuma falha** (eram 251), em quatro rodadas
seguidas.

Produção: somente leitura, para listar as Edge Functions. Nada foi escrito,
nenhuma função publicada, nenhuma conta excluída.
