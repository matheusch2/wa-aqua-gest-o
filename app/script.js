function _simTopoPadrao(titulo, descricao) {
  return `<header class="sim-padrao-topo"><h3>${titulo}</h3><p>${descricao}</p></header>`;
}

/*!
 * WA Aqua Gestão
 * Copyright © 2026 Matheus. Todos os direitos reservados / All rights reserved.
 * Uso, cópia, modificação ou distribuição proibidos sem autorização por escrito.
 * Contato: matheuswitalo86@gmail.com
 */

/* ═══════════════════════════════════════════════════════════════════════════
   MAPA DO ARQUIVO — use Ctrl/Cmd + F pelos títulos abaixo

   01. Configuração, estado global e funções básicas
   02. Taxa de alimentação, segurança de texto, avisos e gráficos
   03. Sessão, perfil, configurações, fazenda e assinatura
   04. Navegação, histórico de telas e utilitários compartilhados
   05. Cadastro, listagem e tela individual dos viveiros
   06. Catálogo de rações e lançamentos de ração
   07. Biometria, despesca, históricos e curva de crescimento
   08. Ciclos, planos, modo leitura e simulação de venda
   09. Custos fixos, energia e boletos
   10. Financeiro e relatórios de ciclo
   11. Custos, insumos e unidades de lançamento
   12. Carregamento de dados, inicialização e atualização do aplicativo

   REGRA DE MANUTENÇÃO
   Este arquivo permanece como núcleo estabilizado do sistema. Novas funções
   independentes devem nascer em arquivos próprios; aqui entram apenas ajustes
   das rotinas existentes. Não mover estado global, eventos ou inicialização
   sem conferir a ordem de execução.
   ═══════════════════════════════════════════════════════════════════════════ */

const SUPABASE_URL = "https://bzlzjjodzyxvkakfmmxw.supabase.co";
const SUPABASE_KEY = "sb_publishable_Avq19q531p8NrIRaHf5VvQ_DoWzOoaW";
const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
let viveiros = [];
let produtos = []; let tiposRacao = [];
let boletos = [];
let contato = null;   // nome e telefone do dono da conta (tabela contatos)
let custosFixos = [];
// false quando a consulta de custos fixos FALHOU (não é o mesmo que "não tem
// custo fixo"). Impede o congelamento de rateio gravar 0 permanente por engano.
let _custosFixosOk = true;
let assinatura = null;
let _planoEfetivo = null;
let _planosCiclo = "mensal";
let _financeiroModo = "detalhado";

/* COMPETÊNCIA ou CAIXA — as duas perguntas que o financeiro responde.
 *
 *   competência  "quanto CUSTOU produzir?"   -> espalha o valor pelos dias
 *   caixa        "quanto SAIU do bolso?"     -> o dia em que o dinheiro foi
 *
 * O aluguel de 3 meses é o exemplo que obrigou isto a existir: R$ 4.000 saem
 * do caixa num dia só, e R$ 44,44 entram no custo por 90 dias seguidos. Os
 * dois números estão certos ao mesmo tempo, e no fim do período batem — mas
 * o sistema só mostrava o segundo, e o produtor que acabou de pagar os
 * R$ 4.000 acha que a conta está errada.
 *
 * O padrão continua competência: é ela que faz o custo por quilo ser verdade.
 */
let _finRegime = "competencia";

/* O Fluxo é da FAZENDA, sempre — nas duas réguas.
 *
 * Não existe fluxo "deste viveiro": caixa é dinheiro da empresa saindo, e no
 * caixa nem haveria o que mostrar por viveiro (boleto não tem viveiro). A
 * competência por viveiro já existe, e mora dentro do viveiro e no Relatório.
 *
 * O marcador é explícito e não "o <select> não está na tela": tela nova que
 * esqueça de desenhar o seletor passaria a somar a fazenda sem querer, e
 * ninguém veria — o número continuaria parecendo certo.
 */
let _finEscopoFazenda = false;
let _custoModo = "geral"; // relatório de custos do viveiro: "geral" ou "detalhado"
// Qual viveiro está aberto na lista (índice em `viveiros`). A lista mostra um
// aberto e os outros em linha fina; null = abre o primeiro em cultivo.
let _vvAberto = null;
// A lista mostra no máximo _VV_LIMITE de uma vez; "Ver todos" solta o resto.
let _vvVerTodos = false;
let _outroCustoModo = "um"; // "Outro custo" pelo menu: "um" viveiro ou "ratear" entre vários
let _boletosFiltro = "todos";
let _boletosFornecedor = "";
let _boletosBusca = "";
let _boletosMesPago = ""; // filtro por mês de pagamento (só na aba "Pagos"); "" = todos
let _produtosBusca = ""; // busca por nome na tela de produtos cadastrados
let _finViveiroId = null;
let _finOrdenacao = "data";
let _finPagina = 0;
let _finPeriodoIni = "";
let _finPeriodoFim = "";
let _finPeriodoInicializado = false;
// Seletor de ciclo do relatório financeiro (só vale com UM viveiro escolhido):
// "" = por período (datas); "atual" = ciclo em andamento; senão = ciclo_id de um
// ciclo já encerrado. _finCicloWin guarda a janela ini/fim do ciclo escolhido,
// para os renderizadores mostrarem "dias" e "total do ciclo" em vez de período.
let _finCicloSel = "";
let _finCicloWin = null;
let _scrollSalvo = 0;
let _scrollPainelSalvo = 0;
function salvarScroll() {
  _scrollSalvo = window.scrollY || document.documentElement.scrollTop || 0;
  _scrollPainelSalvo = document.getElementById("area-gestao")?.scrollTop || 0;
}
function restaurarScroll() {
  const y = _scrollSalvo, painelY = _scrollPainelSalvo;
  const painel = document.getElementById("area-gestao");
  const tela = painel?.firstElementChild;
  setTimeout(() => {
    // Não puxar a rolagem se a pessoa já navegou para outra tela.
    if (painel && painel.firstElementChild !== tela) return;
    if (painel) painel.scrollTop = painelY;
    window.scrollTo({ top: y, left: 0, behavior: "instant" });
  }, 60);
}

// ── Tabela de taxas de alimentação WA Aqua ──────────────────────────────────
// Curva contínua e suave (v2), calibrada pela referência comercial (Jory 1995) —
// âncora em 6 g = 5,10 %. A versão anterior tinha dois degraus artificiais
// (14→15 g e, sobretudo, 20→21 g) que faziam a sobrevivência estimada "pular"
// de ~63 % para ~79 % quando o camarão crescia 1 g. A queda agora é gradual do
// início ao fim e no topo continua caindo em vez de travar em 1,30 %.
const _TABELA_TAXA = [
  {peso:1,taxa:8.00},{peso:2,taxa:7.30},{peso:3,taxa:6.60},{peso:4,taxa:6.00},
  {peso:5,taxa:5.50},{peso:6,taxa:5.10},{peso:7,taxa:4.70},{peso:8,taxa:4.30},
  {peso:9,taxa:3.95},{peso:10,taxa:3.65},{peso:11,taxa:3.38},{peso:12,taxa:3.15},
  {peso:13,taxa:2.98},{peso:14,taxa:2.83},{peso:15,taxa:2.70},{peso:16,taxa:2.58},
  {peso:17,taxa:2.47},{peso:18,taxa:2.37},{peso:19,taxa:2.27},{peso:20,taxa:2.18},
  {peso:21,taxa:2.09},{peso:22,taxa:2.00},{peso:23,taxa:1.92},{peso:24,taxa:1.84},
  {peso:25,taxa:1.77},{peso:26,taxa:1.70},{peso:27,taxa:1.63},{peso:28,taxa:1.57},
  {peso:29,taxa:1.51},{peso:30,taxa:1.45},
];
function _obterTaxa(peso) {
  if (peso < 1) return null;
  // Acima de 30 g usa a taxa do maior peso da tabela (não trava a estimativa).
  if (peso >= 30) return _TABELA_TAXA[_TABELA_TAXA.length - 1].taxa;
  for (const item of _TABELA_TAXA) { if (peso === item.peso) return item.taxa; }
  for (let i = 0; i < _TABELA_TAXA.length - 1; i++) {
    const a = _TABELA_TAXA[i], b = _TABELA_TAXA[i + 1];
    if (peso > a.peso && peso < b.peso)
      return a.taxa + (b.taxa - a.taxa) * (peso - a.peso) / (b.peso - a.peso);
  }
  return null;
}
function _calcularBiomassa(populacao, consumoKg, pesoG) {
  const taxa = _obterTaxa(pesoG);
  if (!taxa || !consumoKg || consumoKg <= 0) return null;
  const biomassa   = consumoKg / (taxa / 100);
  const quantidade = biomassa / (pesoG / 1000);
  return { biomassa, quantidade: Math.round(quantidade), sobrevivencia: (quantidade / populacao) * 100 };
}

// Soma a ração (kg) do ÚLTIMO dia que teve ração > 0. Com 2 rações no mesmo dia
// (transição inicial→engorda), o consumo diário é a SOMA das duas — a estimativa
// de biomassa usa esse total, não um único lançamento. Devolve null se não há ração.
function _consumoUltimoDia(racoes) {
  const comRacao = (racoes || []).filter(r => Number(r.racao) > 0);
  if (!comRacao.length) return null;
  let ultima = String(comRacao[0].data).substring(0, 10);
  for (const r of comRacao) { const d = String(r.data).substring(0, 10); if (d > ultima) ultima = d; }
  const total = comRacao
    .filter(r => String(r.data).substring(0, 10) === ultima)
    .reduce((s, r) => s + Number(r.racao), 0);
  return { data: ultima, total };
}
let _swipeViveirosAbort = null;
let _swipeRacaoAbort = null;


// Escapa texto livre do cliente antes de ele entrar em innerHTML. Sem isto,
// um nome de viveiro como <img src=x onerror=...> viraria código executável.
// Hoje o dano fica na propria sessao do cliente; a defesa e higiene, e blinda
// o dia em que esse texto aparecer em outra tela (como o painel admin).
// NAO use nos toasts: eles montam com textContent, que ja e seguro.
function _esc(v) {
  return String(v == null ? "" : v)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

// Escapa um valor para uso como STRING JS entre aspas simples DENTRO de um
// atributo HTML entre aspas duplas — ex.: onclick="fn('${_jsAttr(id)}')".
// Escapar só HTML não basta: o parser decodifica &#39; de volta para ' ANTES do
// JS rodar, então uma aspa no dado escaparia da string e injetaria código. Aqui
// escapamos a aspa para o JS (\'), a barra, e < > \r \n; e escapamos & e " para
// o HTML (a " fecharia o atributo). O resultado é seguro nos dois contextos.
function _jsAttr(v) {
  return String(v == null ? "" : v)
    .replace(/\\/g, "\\\\")
    .replace(/'/g, "\\'")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "\\u003C").replace(/>/g, "\\u003E")
    .replace(/\r/g, "\\r").replace(/\n/g, "\\n");
}

function _toastErro(msg) {
  const el = document.createElement("div");
  el.style.cssText = "position:fixed;top:72px;left:50%;transform:translateX(-50%);background:#fef2f2;border:1.5px solid #fca5a5;border-radius:10px;padding:10px 18px;font-size:13px;font-weight:600;color:#dc2626;z-index:9999;max-width:90vw;text-align:center;pointer-events:none";
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

function _toastSucesso(msg) {
  const el = document.createElement("div");
  el.style.cssText = "position:fixed;top:72px;left:50%;transform:translateX(-50%);background:#f0fdf4;border:1.5px solid #86efac;border-radius:10px;padding:10px 18px;font-size:13px;font-weight:600;color:#16a34a;z-index:9999;max-width:90vw;text-align:center;pointer-events:none";
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

// Trava um botão de ação durante uma operação de rede: mostra spinner + texto,
// bloqueia duplo toque e devolve uma função para restaurar o estado original.
// Use no topo da função: if (botao?.disabled) return;  (antes de qualquer await)
const _acoesPendentes = new WeakMap();
function _travarBotao(botao, texto = "Salvando...") {
  if (!botao) return () => {};
  if (_acoesPendentes.has(botao)) return _acoesPendentes.get(botao);
  const htmlOriginal = botao.innerHTML;
  const busyOriginal = botao.getAttribute("aria-busy");
  botao.disabled = true;
  botao.setAttribute("aria-busy", "true");
  botao.classList.add("btn-carregando");
  botao.innerHTML = `<span class="btn-spinner" aria-hidden="true"></span><span role="status">${_esc(texto)}</span>`;
  const restaurar = () => {
    if (_acoesPendentes.get(botao) !== restaurar) return;
    _acoesPendentes.delete(botao);
    botao.disabled = false;
    if (busyOriginal === null) botao.removeAttribute("aria-busy");
    else botao.setAttribute("aria-busy", busyOriginal);
    botao.classList.remove("btn-carregando");
    botao.innerHTML = htmlOriginal;
  };
  _acoesPendentes.set(botao, restaurar);
  return restaurar;
}

// Os validadores e a confirmação de sucesso continuam nas funções de salvar.
// Esta borda captura exceções inesperadas sem limpar os campos nem deixar o
// botão preso. Não repete uma gravação cujo resultado possa ser incerto.
async function _executarSalvamento(botao, acao) {
  if (botao?.disabled) return;
  let restaurar;
  try {
    const operacao = acao();
    restaurar = _acoesPendentes.get(botao);
    await operacao;
  } catch (erro) {
    console.log("Falha ao concluir ação:", erro);
    _toastErro("Não foi possível confirmar a operação. Confira o histórico antes de tentar novamente.");
  } finally {
    if (restaurar) restaurar();
    else _acoesPendentes.get(botao)?.();
  }
}

// O Chart.js guarda cada gráfico numa lista interna, com um observador de
// redimensionamento preso ao canvas. Como as telas são redesenhadas trocando o
// innerHTML, o canvas antigo sai da página mas o gráfico continua vivo e
// escutando. Quem fica ajustando o peso-alvo no +/- acumula dezenas deles e o
// celular vai ficando lento. Aqui derrubamos os que não estão mais na tela.
function _limparGraficosOrfaos() {
  try {
    const insts = (typeof Chart !== "undefined" && Chart.instances) || {};
    Object.keys(insts).forEach((k) => {
      const c = insts[k];
      // isConnected vale para qualquer documento — não derruba o gráfico da
      // janela de impressão, que vive fora do documento principal.
      if (c && c.canvas && c.canvas.isConnected === false) {
        try { c.destroy(); } catch (e) {}
      }
    });
  } catch (e) {}
}

// Prepara um canvas para receber um gráfico novo.
// Além da limpeza acima, resolve uma corrida real: cada tela desenha o gráfico
// dentro de um setTimeout. Em dois toques rápidos no +/- do peso-alvo, o
// temporizador do desenho ANTIGO acorda depois de a tela já ter sido
// redesenhada, acha o canvas NOVO e ocupa ele. Quando o temporizador certo
// acorda, o Chart.js recusa ("Canvas is already in use"), a exceção sobe e o
// gráfico simplesmente para de atualizar. Derrubar quem estiver no canvas
// antes de desenhar faz o último desenho sempre vencer, que é o correto.
function _prepararCanvasGrafico(canvas) {
  _limparGraficosOrfaos();
  try {
    const atual = (canvas && typeof Chart !== "undefined" && Chart.getChart) ? Chart.getChart(canvas) : null;
    if (atual) atual.destroy();
  } catch (e) {}
  return canvas;
}

// Gera um identificador único para vincular lançamentos ao ciclo correto
// (evita mistura de custos quando um ciclo encerra e outro inicia no mesmo dia).
function _novoCicloId() {
  try { if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID(); } catch (e) {}
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}


async function sairUsuario(botao) {
  if (botao?.disabled) return; // evita duplo toque
  _travarBotao(botao, "Saindo...");
  fecharMenuUsuario();
  // Logout global (revoga no servidor + limpa a sessão local). Se falhar (rede
  // caiu, erro do serviço), força a saída LOCAL — senão a sessão poderia
  // continuar no aparelho e a tela de login reabriria já autenticado.
  let saiu = false;
  try {
    const { error } = await supabaseClient.auth.signOut();
    saiu = !error;
    if (error) console.log("signOut:", error);
  } catch (e) { console.log(e); }
  if (!saiu) {
    try { await supabaseClient.auth.signOut({ scope: "local" }); } catch (e) { console.log(e); }
  }
  viveiros = [];
  // replace(): Voltar/Avançar não devem reabrir o app autenticado após o logout
  window.location.replace("login.html");
}


function fecharMenuUsuario() {
  const menu = document.getElementById("menu-usuario");
  if (menu) menu.classList.remove("aberto");
}

// Fecha dropdown ao clicar fora
document.addEventListener("click", function(e) {
  const wrap = document.querySelector(".topo-usuario-wrap");
  if (wrap && !wrap.contains(e.target)) {
    fecharMenuUsuario();
  }
});

// ═══ CONFIGURAÇÕES ═══════════════════════════════════════════════════════════

const _ICO = {
  whatsapp: `<svg viewBox="0 0 24 24"><path d="M3 21l1.6-4.6A8.4 8.4 0 1 1 7.8 19.6L3 21z"/><path d="M9 8.2c-.2 0-.5 0-.7.3-.3.3-.9.8-.9 2s.9 2.3 1 2.5c.1.2 1.7 2.8 4.3 3.8 2.1.8 2.6.7 3 .6.6-.1 1.8-.7 2-1.5.3-.7.3-1.4.2-1.5-.1-.1-.3-.2-.6-.4l-1.8-.9c-.2-.1-.4-.1-.6.1l-.8 1c-.2.2-.3.2-.6.1-.3-.1-1.2-.5-2.3-1.4-.9-.8-1.4-1.7-1.6-2-.2-.3 0-.4.1-.6l.5-.6c.1-.2.1-.3.2-.5 0-.2 0-.4-.1-.5l-.7-1.7c-.2-.4-.4-.3-.6-.3z"/></svg>`,
  atualizar:`<svg viewBox="0 0 24 24"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>`,
  fazenda:  `<svg viewBox="0 0 24 24"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>`,
  seguranca:`<svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>`,
  aparencia:`<svg viewBox="0 0 24 24"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>`,
  conta:    `<svg viewBox="0 0 24 24"><path d="M3 18h18M4 8l4 4 4-7 4 7 4-4-1.5 10h-13z"/></svg>`,
  faq:      `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
  suporte:  `<svg viewBox="0 0 24 24"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>`,
  sair:     `<svg viewBox="0 0 24 24"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>`,
  boleto:   `<svg viewBox="0 0 24 24"><rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>`,
  renovar:  `<svg viewBox="0 0 24 24"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>`,
  whatsapp: `<svg viewBox="0 0 24 24"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8z"/></svg>`,
  mail:     `<svg viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 7L2 7"/></svg>`,
  alerta:   `<svg viewBox="0 0 24 24"><path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>`,
  ideia:    `<svg viewBox="0 0 24 24"><path d="M9 18h6M10 22h4M12 2a7 7 0 0 0-4 12.7c.6.5 1 1.3 1 2.1V18h6v-1.2c0-.8.4-1.6 1-2.1A7 7 0 0 0 12 2z"/></svg>`,
};

function _cfgItem(ico, titulo, sub, onclick, id) {
  return `<button class="cfg-item" onclick="${onclick}"${id ? ` id="${id}"` : ""}>
    <div class="cfg-item-ico">${_ICO[ico]}</div>
    <div class="cfg-item-texto">
      <span class="cfg-item-titulo">${titulo}</span>
      <span class="cfg-item-sub">${sub}</span>
    </div>
    <svg class="cfg-item-chevron" viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>
  </button>`;
}

/* ═══════════════════════════════════════════════════════════════════════════
   LANÇAR PELO WHATSAPP — a ponta do app

   Aqui o produtor liga o número dele à conta. O banco guarda o vínculo (ver
   banco/whatsapp-vinculo.sql); esta tela só mostra o código e confere.

   O CÓDIGO VAI NO SENTIDO CONTRÁRIO do que se espera: o app mostra, e a
   PESSOA manda para o nosso número. É isso que prova que o WhatsApp é dela —
   a mensagem chega daquele número. Mandar o código para o número que ela
   digitou provaria menos, e exigiria um template aprovado pela Meta.
   ═══════════════════════════════════════════════════════════════════════════ */

/* O número do canal. VAZIO de propósito enquanto a conta na Meta não existe:
   a API oficial exige um número DEDICADO, que deixa de funcionar no WhatsApp
   normal do aparelho — então não pode ser o número comercial de atendimento.
   Com ele vazio, a tela explica que o canal está sendo montado em vez de
   mandar o produtor conversar com um número que não responde. */
const _WHATSAPP_CANAL = "";

let _zapVinculo = null;

async function _zapLer() {
  try {
    const { data, error } = await supabaseClient
      .from("whatsapp_vinculos")
      .select("telefone, verificado_em")
      .maybeSingle();
    // 42P01 = tabela ainda não criada neste banco. Recurso novo não derruba
    // as Configurações.
    if (error && error.code !== "42P01" && error.code !== "PGRST116") return null;
    _zapVinculo = data || null;
    return _zapVinculo;
  } catch (e) { return null; }
}

// Preenche o subtítulo da linha em Configurações depois que a rede responde.
async function _zapAtualizarLinha() {
  const el = document.querySelector("#cfg-item-zap .cfg-item-sub");
  if (!el) return;
  const v = await _zapLer();
  el.textContent = v && v.verificado_em
    ? `Conectado em ${_zapTelefoneBonito(v.telefone)}`
    : "Lance ração e custos direto do seu zap";
}

// "5588992498067" -> "(88) 99249-8067". Só para mostrar; o banco guarda cru.
function _zapTelefoneBonito(tel) {
  const d = String(tel || "").replace(/\D/g, "");
  const semDdi = d.startsWith("55") ? d.slice(2) : d;
  if (semDdi.length < 10) return d;
  const ddd = semDdi.slice(0, 2), resto = semDdi.slice(2);
  const meio = resto.length > 8 ? resto.slice(0, 5) : resto.slice(0, 4);
  return `(${ddd}) ${meio}-${resto.slice(meio.length)}`;
}

async function abrirWhatsAppVinculo() {
  esconderMenu();
  const area = document.getElementById("area-gestao");
  area.innerHTML = `<div class="form-lancamento"><div id="zap-area"></div></div>`;
  await _zapLer();
  _zapRender();
}

function _zapRender(codigo, expira, aviso) {
  const alvo = document.getElementById("zap-area");
  if (!alvo) return;
  const ligado = _zapVinculo && _zapVinculo.verificado_em;

  const cabecalho = `
    <div class="zap-cab">
      <span class="zap-cab-ico">${_ICO.whatsapp}</span>
      <div>
        <h2>Lançar pelo WhatsApp</h2>
        <p>Mande a ração do dia por mensagem, sem abrir o app.</p>
      </div>
    </div>`;

  if (ligado) {
    alvo.innerHTML = cabecalho + `
      <div class="zap-ligado">
        <span class="zap-ponto"></span>
        <div><small>Conectado</small><b>${_esc(_zapTelefoneBonito(_zapVinculo.telefone))}</b></div>
      </div>
      <p class="zap-nota">Só este número pode lançar na sua fazenda. Trocou de
        chip? Desconecte e conecte o novo.</p>
      <button class="botao-voltar-form zap-desligar" onclick="_zapDesconectar(this)">Desconectar este número</button>
      <button class="botao-voltar-form" style="margin-top:8px" onclick="abrirConfiguracoes()">Voltar</button>`;
    return;
  }

  if (!_WHATSAPP_CANAL) {
    alvo.innerHTML = cabecalho + `
      <div class="zap-espera">
        <b>Canal em montagem</b>
        <p>O número do WhatsApp do WA Aqua está sendo liberado junto à Meta.
           Assim que estiver no ar, esta tela mostra o seu código e em um
           minuto você conecta.</p>
      </div>
      <button class="botao-voltar-form" onclick="abrirConfiguracoes()">Voltar</button>`;
    return;
  }

  if (!codigo) {
    alvo.innerHTML = cabecalho + `
      ${aviso ? `<p class="zap-erro">${_esc(aviso)}</p>` : ""}
      <ol class="zap-passos">
        <li>Toque em <b>Gerar meu código</b>.</li>
        <li>O WhatsApp abre com o código já escrito. É só enviar.</li>
        <li>Pronto — a gente responde confirmando.</li>
      </ol>
      <button class="botao-salvar" onclick="_zapGerar(this)">Gerar meu código</button>
      <button class="botao-voltar-form" style="margin-top:8px" onclick="abrirConfiguracoes()">Voltar</button>`;
    return;
  }

  const texto = encodeURIComponent(`Conectar minha fazenda: ${codigo}`);
  alvo.innerHTML = cabecalho + `
    <div class="zap-codigo"><small>Seu código</small><b>${_esc(codigo)}</b>
      <em>vale por 10 minutos</em></div>
    <a class="botao-salvar zap-abrir" href="https://wa.me/${_WHATSAPP_CANAL}?text=${texto}" target="_blank" rel="noopener">
      Abrir o WhatsApp com o código
    </a>
    <button class="botao-voltar-form" style="margin-top:8px" onclick="_zapConferir(this)">Já mandei — conferir</button>
    <p class="zap-nota">Se o WhatsApp não abrir sozinho, mande
      <b>Conectar minha fazenda: ${_esc(codigo)}</b> para o nosso número.</p>
    <button class="botao-voltar-form" style="margin-top:8px" onclick="abrirConfiguracoes()">Voltar</button>`;
}

async function _zapGerar(botao) {
  botao.disabled = true;
  const antes = botao.textContent;
  botao.textContent = "Gerando…";
  const { data, error } = await supabaseClient.rpc("whatsapp_gerar_codigo");
  botao.disabled = false;
  botao.textContent = antes;
  if (error) {
    // "já conectado" é o único erro esperado: a tela estava velha.
    await _zapLer();
    _zapRender(null, null, /conectado/i.test(error.message || "")
      ? "Este número já está conectado. Puxe a tela de novo."
      : "Não consegui gerar agora. Tente de novo em instantes.");
    return;
  }
  const linha = Array.isArray(data) ? data[0] : data;
  _zapRender(linha && linha.codigo, linha && linha.expira_em);
}

async function _zapConferir(botao) {
  botao.disabled = true;
  const antes = botao.textContent;
  botao.textContent = "Conferindo…";
  await _zapLer();
  botao.disabled = false;
  botao.textContent = antes;
  if (_zapVinculo && _zapVinculo.verificado_em) { _zapRender(); return; }
  _toastErro("Ainda não chegou. Mande a mensagem e toque de novo.");
}

async function _zapDesconectar(botao) {
  botao.disabled = true;
  const { error } = await supabaseClient.rpc("whatsapp_desconectar");
  botao.disabled = false;
  if (error) { _toastErro("Não consegui desconectar agora."); return; }
  _zapVinculo = null;
  _zapRender();
}

/* ═══════════════════════════════════════════════════════════════════════════
   OS ÍCONES DO CULTIVO

   Desenhos da casa: camarão, viveiro, balança, calendário. Estavam escritos à
   mão em cada tela, um por lugar — o que não era duplicação enquanto cada um
   servia a um lugar só. Passou a ser no dia em que o cadastro de viveiro
   quis reaproveitar o da área e o da data, então viraram um mapa.

   Fonte ÚNICA de propósito: dois desenhos do mesmo assunto em telas
   diferentes é o tipo de coisa que ninguém nota e que faz o app parecer
   remendado.
   ═══════════════════════════════════════════════════════════════════════════ */
const _ICONES_AQUA = {
  area: `<rect x="20" y="8" width="37" height="37" rx="5"/><path d="M27 22q4-4 8 0t8 0t7 0M27 33q4-4 8 0t8 0t7 0M8 9v36m-4-31 4-5 4 5M4 40l4 5 4-5M20 56h37m-32-4-5 4 5 4m27-8 5 4-5 4"/>`,
  biomassa: `<path d="M9 7h46v5a9 9 0 0 1-9 9H18a9 9 0 0 1-9-9ZM26 21v7m12-7v7M18 28h28l10 29H8Z"/><g transform="translate(19 28) scale(.43)"><path d="M40 12h10c12 0 12 16 1 16M47 22C26 17 11 26 12 40c1 9 8 15 18 15l4-7c-9 0-14-5-13-11 8 4 23 1 26-15Z"/><path d="m22 25 6 12m-15-3 9 5m-7 7 9-3m0 10 3-7m6-10-1 6m8-8-1 6"/><circle cx="40" cy="27" r="1.7" fill="currentColor" stroke="none"/></g>`,
  biometria: `<g transform="translate(3 -6) scale(.85)"><path d="M40 12h10c12 0 12 16 1 16M47 22C26 17 11 26 12 40c1 9 8 15 18 15l4-7c-9 0-14-5-13-11 8 4 23 1 26-15Z"/><path d="m22 25 6 12m-15-3 9 5m-7 7 9-3m0 10 3-7m6-10-1 6m8-8-1 6"/><circle cx="40" cy="27" r="1.7" fill="currentColor" stroke="none"/></g><rect x="7" y="49" width="50" height="11" rx="2"/><path d="M17 49v6m10-6v4m10-4v6m10-6v4"/>`,
  crescimento: `<path d="m7 28 15-15 12 10L56 5M44 5h12v12"/><g transform="translate(14 21) scale(.7)"><path d="M40 12h10c12 0 12 16 1 16M47 22C26 17 11 26 12 40c1 9 8 15 18 15l4-7c-9 0-14-5-13-11 8 4 23 1 26-15Z"/><path d="m22 25 6 12m-15-3 9 5m-7 7 9-3m0 10 3-7m6-10-1 6m8-8-1 6"/><circle cx="40" cy="27" r="1.7" fill="currentColor" stroke="none"/></g>`,
  custo: `<path d="M27 7a25 25 0 1 0 30 30M39 8a25 25 0 0 1 17 16M39 23h-9a6 6 0 0 0 0 12h4a6 6 0 0 1 0 12h-9m7-30v34"/>`,
  dias: `<path d="M30 54H12a5 5 0 0 1-5-5V16a5 5 0 0 1 5-5h34a5 5 0 0 1 5 5v11M18 5v12M40 5v12M7 24h44"/><path d="M18 34h3m10 0h3m-16 9h3"/><circle cx="46" cy="46" r="13"/><path d="M46 38v8l6 4"/>`,
  fca: `<g transform="translate(-3 13) scale(.55)"><path d="m17 10 3 10c-5 11-7 24-5 33h34c2-9 0-22-5-33l3-10c-10 3-20 3-30 0Z"/><path d="M20 20h24"/><circle cx="32" cy="33" r="2" fill="currentColor"/><circle cx="26" cy="41" r="2" fill="currentColor"/><circle cx="38" cy="41" r="2" fill="currentColor"/></g><g transform="translate(29 25) scale(.55)"><path d="M40 12h10c12 0 12 16 1 16M47 22C26 17 11 26 12 40c1 9 8 15 18 15l4-7c-9 0-14-5-13-11 8 4 23 1 26-15Z"/><path d="m22 25 6 12m-15-3 9 5m-7 7 9-3m0 10 3-7m6-10-1 6m8-8-1 6"/><circle cx="40" cy="27" r="1.7" fill="currentColor" stroke="none"/></g><path d="M24 10q16-8 28 7m-1-9 1 9-9-1M39 55Q23 63 12 49m0 9v-9l9 1"/>`,
  laboratorio: `<path d="M24 7h16m-12 0v17L13 49q-5 8 5 8h28q10 0 5-8L36 24V7M20 37q6-5 12 0t12 0"/>`,
  povoamento: `<g transform="translate(-1 -3) scale(.78)"><path d="M40 12h10c12 0 12 16 1 16M47 22C26 17 11 26 12 40c1 9 8 15 18 15l4-7c-9 0-14-5-13-11 8 4 23 1 26-15Z"/><path d="m22 25 6 12m-15-3 9 5m-7 7 9-3m0 10 3-7m6-10-1 6m8-8-1 6"/><circle cx="40" cy="27" r="1.7" fill="currentColor" stroke="none"/></g><path d="M46 31h12m-6-6v12M8 51q6-5 12 0t12 0t12 0t12 0M8 59q6-5 12 0t12 0t12 0t12 0"/>`,
  racao: `<path d="m17 10 3 10c-5 11-7 24-5 33h34c2-9 0-22-5-33l3-10c-10 3-20 3-30 0Z"/><path d="M20 20h24"/><circle cx="32" cy="33" r="2" fill="currentColor"/><circle cx="26" cy="41" r="2" fill="currentColor"/><circle cx="38" cy="41" r="2" fill="currentColor"/>`,
  sobrevivencia: `<g transform="translate(-1 -1) scale(.8)"><path d="M40 12h10c12 0 12 16 1 16M47 22C26 17 11 26 12 40c1 9 8 15 18 15l4-7c-9 0-14-5-13-11 8 4 23 1 26-15Z"/><path d="m22 25 6 12m-15-3 9 5m-7 7 9-3m0 10 3-7m6-10-1 6m8-8-1 6"/><circle cx="40" cy="27" r="1.7" fill="currentColor" stroke="none"/></g><path d="M47 31c4 4 9 5 13 5v9c0 8-6 13-13 17-7-4-13-9-13-17v-9c4 0 9-1 13-5Z"/><path d="m41 46 4 4 8-9"/>`,
};

// `extra` entra nas classes: a mesma arte serve a tamanhos e cores diferentes
// conforme a tela, sem precisar de uma cópia por tamanho.
function _iconeAqua(nome, extra) {
  const corpo = _ICONES_AQUA[nome];
  if (!corpo) return "";
  return `<svg class="aqua-metrica${extra ? " " + extra : ""}" data-icone="${nome}" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" focusable="false">${corpo}</svg>`;
}

function _fmtDataISO(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (isNaN(d.getTime())) return "—";
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
}

/* ═══════════════════════════════════════════════════════════════════════════
   FAIXA DE PREÇOS DO CAMARÃO

   Uma tira que passa no alto da tela, tipo painel de bolsa, com o preço do
   quilo por tamanho. Não existe índice público semanal do camarão cultivado no
   Brasil, então quem publica é o administrador, pelo painel ADM (tabela
   precos_camarao; ver banco/precos-camarao.sql).

   Uma linha por tamanho em GRAMAS, de 8 a 35 — o tamanho é a chave da tabela,
   e é dele que sai a ordem da faixa. Só os tamanhos que têm preço existem no
   banco: o que o administrador deixa em branco não aparece para ninguém.

   A regra que manda aqui é uma só: PREÇO VELHO É PIOR QUE PREÇO NENHUM. Um
   produtor que negocia com número de três semanas atrás e se dá mal vai culpar
   o app, com razão. Por isso a faixa some sozinha depois do prazo, em vez de
   continuar mostrando o que tem.
   ═══════════════════════════════════════════════════════════════════════════ */

let precosCamarao = [];

// Dias que a tabela continua valendo. O combinado é atualizar toda semana;
// dez dias dá folga para um atraso sem deixar passar preço de quinze dias.
const PRECOS_VALIDADE_DIAS = 10;

// De onde vem o preço. Fica aqui em cima, numa linha só, porque é a primeira
// coisa que muda quando a referência passar a ser de outra região.
const PRECOS_TITULO = "Preço referência · Vale do Jaguaribe";

// Velocidade da fita, em pixels por segundo. É daqui que sai a duração da
// animação — a largura do trilho muda toda semana, conforme os tamanhos
// publicados, e o que tem de ficar igual é o tempo que o número passa diante
// do olho. Um valor só para mexer; nada mais depende da largura.
const PRECOS_FITA_PXS = 40;

// Decide o que a faixa pode mostrar. Função pura -> tem teste.
function _precosFrescos(linhas, hojeYmd, validadeDias = PRECOS_VALIDADE_DIAS) {
  const lista = (linhas || []).filter(l => l && Number(l.gramas) > 0 && Number(l.preco) > 0);
  if (!lista.length) return { itens: [], atualizado: null, dias: null };

  // A data da tabela é a do lançamento MAIS RECENTE: o admin pode corrigir um
  // tamanho só, e isso não envelhece os outros.
  let maisNova = "";
  lista.forEach(l => {
    const d = String(l.atualizado_em || "").substring(0, 10);
    if (d > maisNova) maisNova = d;
  });
  if (!maisNova) return { itens: [], atualizado: null, dias: null };

  const dias = _diasDesde(maisNova, hojeYmd);
  if (dias === null || dias > validadeDias) return { itens: [], atualizado: maisNova, dias };

  const itens = lista.slice().sort((a, b) => Number(a.gramas) - Number(b.gramas));
  return { itens, atualizado: maisNova, dias };
}

// Variação para a setinha. Sem preço anterior não inventa zero: devolve null e
// a faixa simplesmente não mostra seta naquele tamanho.
function _variacaoPreco(linha) {
  const atual = Number(linha?.preco);
  const antes = Number(linha?.preco_anterior);
  if (!(atual > 0) || !(antes > 0) || atual === antes) return null;
  return atual - antes;
}

async function carregarPrecosCamarao() {
  const { data, error } = await supabaseClient
    .from("precos_camarao")
    .select("gramas, preco, preco_anterior, atualizado_em")
    .order("gramas", { ascending: true });
  // 42P01 = tabela ainda não existe no banco deste cliente. Segue sem faixa,
  // como já é feito com assinaturas: recurso novo não pode impedir o app de abrir.
  if (error) { if (error.code !== "42P01") console.log("preços:", error); precosCamarao = []; return; }
  precosCamarao = data || [];
}

/* O LUGAR DA FITA DE PREÇO FICA GUARDADO
 *
 * carregarPrecosCamarao() é solta de propósito — preço não pode atrasar a
 * entrada de ninguém, e essa decisão continua certa. O preço dela é que a
 * fita pousa DEPOIS da tela já pintada, e como o #fita-precos mora ACIMA do
 * card da tela inicial, quando ela chega empurra o card inteiro para baixo.
 *
 * Medido com a rede estrangulada no próprio servidor, primeira abertura num
 * 4G ruim: a fita entra ~50ms depois da abertura sair e desce tudo 30px de
 * uma vez. É o "quando eu abro ela, é como se ela fosse descendo".
 *
 * A saída não é esperar pelo preço — isso desfaria a decisão de cima. É
 * guardar o lugar dele. Quem abriu o app ontem e viu a fita vai ver de novo,
 * então a altura da última vez é um palpite bom, e barato: um número no
 * localStorage.
 *
 * O que esta solução NÃO cobre, de propósito:
 *  - a primeiríssima abertura do aparelho ainda dá o empurrão, porque não dá
 *    para reservar espaço para uma coisa que nunca se viu;
 *  - se o administrador tirar a tabela do ar, fica um vão por UMA abertura,
 *    e a própria _fitaPrecos() apaga a reserva ao não achar o que mostrar.
 */
const _FITA_ALTURA_CHAVE = "fitaPrecosAltura";

function _reservarEspacoDaFita() {
  const alvo = document.getElementById("fita-precos");
  if (!alvo) return;
  let h = 0;
  try { h = Number(localStorage.getItem(_FITA_ALTURA_CHAVE) || 0); } catch (e) { return; }
  if (!(h > 0)) return;
  alvo.style.minHeight = h + "px";
  alvo.classList.add("fp-reservado");
}

function _soltarEspacoDaFita() {
  const alvo = document.getElementById("fita-precos");
  if (!alvo) return;
  alvo.classList.remove("fp-reservado");
  alvo.style.minHeight = "";
  // Fora da tela inicial a fita está com display:none e mediria zero — gravar
  // esse zero apagaria a reserva da próxima abertura por engano.
  if (alvo.classList.contains("fp-fora")) return;
  // O ESPAÇO QUE A FITA CONSOME, não a altura da caixa dela. A .fp-barra tem
  // margin: 10px -18px -12px, e como o #fita-precos não tem borda nem padding
  // essas margens VAZAM para fora dele (colapso de margem). Guardar só o
  // getBoundingClientRect().height reservava 32px para uma coisa que ocupa 30,
  // e a tela subia 2px quando a fita real entrava — medido, não suposto.
  // Somar as margens do filho acerta a conta e continua certo se um dia
  // alguém mexer nesses valores no CSS.
  const barra = alvo.firstElementChild;
  let h = Math.round(alvo.getBoundingClientRect().height);
  if (barra) {
    const cs = getComputedStyle(barra);
    h = Math.round(h + (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0));
  }
  try {
    if (h > 0) localStorage.setItem(_FITA_ALTURA_CHAVE, String(h));
    else localStorage.removeItem(_FITA_ALTURA_CHAVE);
  } catch (e) {}
}

function _fitaPrecos() {
  const alvo = document.getElementById("fita-precos");
  if (!alvo) return;
  const { itens, dias } = _precosFrescos(precosCamarao, _hojeLocal());
  if (!itens.length) { alvo.innerHTML = ""; _soltarEspacoDaFita(); return; }

  const pedaco = (l) => {
    const v = _variacaoPreco(l);
    // A setinha, e não só o sinal de + ou −: num relance de meio segundo a
    // forma chega antes do símbolo, e a fita não para para ninguém ler.
    const seta = v === null ? ""
      : `<span class="fp-${v > 0 ? "sobe" : "desce"}">${v > 0 ? "▲" : "▼"} ${formatarNumeroBR(Math.abs(v), 2)}</span>`;
    return `<span class="fp-item"><span class="fp-tam">${Number(l.gramas)} g</span>` +
           `<span class="fp-val">R$ ${formatarNumeroBR(Number(l.preco), 2)}<small>/kg</small></span>${seta}</span>`;
  };

  const quando = dias === 0 ? "hoje" : dias === 1 ? "ontem" : `há ${dias} dias`;
  // O título passa JUNTO com os números, no começo de cada volta, em vez de
  // ficar preso na esquerda: a fita tem 390px no celular, e um rótulo fixo
  // desse tamanho comeria metade do espaço dos preços para sempre.
  const corpo = `<span class="fp-item fp-titulo">${_esc(PRECOS_TITULO)}</span>` +
    itens.map(pedaco).join("") +
    `<span class="fp-item fp-fonte">atualizado ${quando}</span>`;
  // O conteúdo entra DUAS vezes: o trilho desliza a largura de uma cópia e
  // volta ao começo, então a emenda não aparece e a fita parece sem fim.
  //
  // O "ver tudo" fica FORA da fita, parado na ponta direita. Dentro dela ele
  // passaria e sumiria, e aí o atalho só existiria para quem estivesse olhando
  // na hora certa — que é o mesmo que não existir. Numa fita que anda, o
  // convite tem de ficar quieto.
  alvo.innerHTML = `
    <button type="button" class="fp-barra" onclick="mostrarTabelaPrecos()"
            aria-label="Ver todos os preços numa tabela">
      <span class="fp-fita"><span class="fp-trilho">${corpo}${corpo}</span></span>
      <span class="fp-ver">ver tudo
        <svg viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>
      </span>
    </button>`;

  // A duração sai da LARGURA, não é fixa. Com os 26s de antes a fita andava a
  // uma velocidade diferente a cada semana: seis tamanhos passavam devagar e
  // vinte passavam a 102px/s, rápido demais para ler o número. Amarrada à
  // velocidade, a leitura é sempre a mesma, publique ele os tamanhos que
  // publicar.
  const trilho = alvo.querySelector(".fp-trilho");
  if (trilho) {
    const larguraCopia = trilho.getBoundingClientRect().width / 2;
    if (larguraCopia > 0) {
      trilho.style.animationDuration = Math.round(larguraCopia / PRECOS_FITA_PXS) + "s";
    }
  }

  // Os preços chegam do banco depois que a tela já montou, então quem monta a
  // faixa também decide na hora se ela aparece. Sem isto, abrir o app direto
  // numa tela de dentro faria a faixa nascer visível onde não devia.
  _fitaPrecosNaInicial();

  // A fita real já está no ar: solta a reserva e guarda a altura de hoje para
  // a próxima abertura. Depois do _fitaPrecosNaInicial de propósito — é ele
  // quem decide se a faixa fica visível, e medir antes dele mediria a altura
  // de uma faixa que pode estar prestes a ser escondida.
  _soltarEspacoDaFita();
}

/* ═══════════════════════════════════════════════════════════════════════════
   LUA E CLIMA

   Duas informações que o produtor hoje busca fora do app. A lua porque o
   camarão muda de casca com ela — é a conversa de todo viveiro — e o tempo
   porque chuva muda o manejo do dia.

   A LUA É CONTA, NÃO CONSULTA: não precisa de internet, de permissão nem de
   servidor, e funciona com o aparelho no modo avião no meio do viveiro.
   ═══════════════════════════════════════════════════════════════════════════ */

/*
 * Instante da lua nova (k inteiro) ou cheia (k + 0,5), pelo capítulo 49 do
 * Meeus. Devolve Dia Juliano.
 *
 * A conta ingênua — mês sinódico médio de 29,530588 dias a partir de uma lua
 * conhecida — erra até 0,9 dia, porque a órbita da Lua é elíptica e a lunação
 * real varia quase um dia para mais ou para menos. Medi: para a lua nova de
 * 09/11/2026 ela dava 17 horas de atraso. Dezessete horas viram um dia inteiro
 * no "lua cheia em N dias", e esse número alguém usa para decidir quando
 * despescar. Com os termos periódicos abaixo o erro cai para 1 ou 2 minutos
 * contra as efemérides publicadas — conferi em três datas.
 *
 * O que sobra de erro é o ΔT (diferença entre tempo dinâmico e UTC, uns 70
 * segundos em 2026). Para contar dias, não faz diferença.
 */
function _luaJDE(k) {
  const RAD = Math.PI / 180;
  const sen = (g) => Math.sin(g * RAD);
  const T = k / 1236.85;
  const T2 = T * T, T3 = T2 * T, T4 = T3 * T;
  const E  = 1 - 0.002516 * T - 0.0000074 * T2;
  const M  = 2.5534   +  29.10535670 * k - 0.0000014 * T2 - 0.00000011 * T3;
  const Ml = 201.5643 + 385.81693528 * k + 0.0107582 * T2 + 0.00001238 * T3 - 0.000000058 * T4;
  const F  = 160.7108 + 390.67050284 * k - 0.0016118 * T2 - 0.00000227 * T3 + 0.000000011 * T4;
  const Om = 124.7746 -   1.56375588 * k + 0.0020672 * T2 + 0.00000215 * T3;
  const cheia = Math.abs(k - Math.floor(k) - 0.5) < 1e-9;

  return 2451550.09766 + 29.530588861 * k + 0.00015437 * T2 - 0.000000150 * T3 + 0.00000000073 * T4
    + (cheia ? -0.40614 : -0.40720) * sen(Ml)
    + (cheia ?  0.17302 :  0.17241) * E * sen(M)
    + (cheia ?  0.01614 :  0.01608) * sen(2 * Ml)
    + (cheia ?  0.01043 :  0.01039) * sen(2 * F)
    + (cheia ?  0.00734 :  0.00739) * E * sen(Ml - M)
    + (cheia ? -0.00515 : -0.00514) * E * sen(Ml + M)
    + (cheia ?  0.00209 :  0.00208) * E * E * sen(2 * M)
    - 0.00111 * sen(Ml - 2 * F)      - 0.00057 * sen(Ml + 2 * F)
    + 0.00056 * E * sen(2 * Ml + M)  - 0.00042 * sen(3 * Ml)
    + 0.00042 * E * sen(M + 2 * F)   + 0.00038 * E * sen(M - 2 * F)
    - 0.00024 * E * sen(2 * Ml - M)  - 0.00017 * sen(Om)
    - 0.00007 * sen(Ml + 2 * M)      + 0.00004 * sen(2 * Ml - 2 * F)
    + 0.00004 * sen(3 * M)           + 0.00003 * sen(Ml + M - 2 * F)
    + 0.00003 * sen(2 * Ml + 2 * F)  - 0.00003 * sen(Ml + M + 2 * F)
    + 0.00003 * sen(Ml - M + 2 * F)  - 0.00002 * sen(Ml - M - 2 * F)
    - 0.00002 * sen(3 * Ml + M)      + 0.00002 * sen(4 * Ml);
}

const _JD_PARA_MS = (jd) => (jd - 2440587.5) * 86400000;

// k aproximado da lunação de uma data: 12,3685 lunações por ano.
function _luaK(ms) {
  const ano = new Date(ms).getUTCFullYear();
  return (ano + (ms - Date.UTC(ano, 0, 1)) / 31557600000 - 2000) * 12.3685;
}

// Instante (ms) da próxima lua nova (cheia = false) ou cheia, a partir de ms.
// Começa duas lunações atrás porque o k aproximado pode adiantar.
function _luaProxima(ms, cheia) {
  let k = Math.floor(_luaK(ms)) - 2 + (cheia ? 0.5 : 0);
  for (let i = 0; i < 6; i++, k++) {
    const t = _JD_PARA_MS(_luaJDE(k));
    if (t >= ms) return t;
  }
  return null;
}

/* Os oito nomes. A fração sai da posição ENTRE as duas luas novas que cercam
   a data, não da divisão pelo mês médio: perto do quarto minguante as duas
   contas discordam e o app mostraria um nome e o céu, outro. */
const _LUA_FASES = [
  ["🌑", "Lua nova"],          ["🌒", "Crescente côncava"],
  ["🌓", "Quarto crescente"],  ["🌔", "Crescente gibosa"],
  ["🌕", "Lua cheia"],         ["🌖", "Minguante gibosa"],
  ["🌗", "Quarto minguante"],  ["🌘", "Minguante côncava"],
];

function _luaFase(ms) {
  let anterior = null, seguinte = null;
  for (let k = Math.floor(_luaK(ms)) - 2; k < Math.floor(_luaK(ms)) + 3; k++) {
    const t = _JD_PARA_MS(_luaJDE(k));
    if (t <= ms) anterior = t; else { seguinte = t; break; }
  }
  if (!anterior || !seguinte || seguinte <= anterior) return { frac: 0, emoji: "🌑", nome: "Lua nova" };
  const frac = (ms - anterior) / (seguinte - anterior);
  // Cada nome vale um oitavo da lunação, centrado no seu ponto: a "lua cheia"
  // não é um instante na boca do produtor, é a noite em que ela está cheia.
  const i = Math.floor((frac + 1 / 16) * 8) % 8;
  return { frac, emoji: _LUA_FASES[i][0], nome: _LUA_FASES[i][1] };
}

// Dias inteiros até a próxima nova/cheia, contados do dia de hoje: o produtor
// pensa em "daqui a quantos dias", não em horas fracionadas.
function _luaDiasAte(ms, cheia) {
  const alvo = _luaProxima(ms, cheia);
  if (!alvo) return null;
  const d0 = new Date(ms); d0.setHours(0, 0, 0, 0);
  const d1 = new Date(alvo); d1.setHours(0, 0, 0, 0);
  return Math.round((d1 - d0) / 86400000);
}


/* ── O TEMPO ─────────────────────────────────────────────────────────────────
   Esse não é conta: precisa da localização do aparelho e de internet. Por isso
   ele FALHA PARA O LADO DE SUMIR — negou a permissão, está sem sinal, a API
   caiu: o app abre igual e a tira mostra só a lua. Nada aqui pode atrasar a
   entrada de ninguém.

   As coordenadas vão arredondadas na segunda casa, cerca de 1,1 km. É o
   bastante para o tempo (os modelos têm malha de quilômetros) e para achar a
   cidade, e evita entregar a porteira da fazenda do cliente para um serviço
   de fora. O que não é preciso mandar, não se manda.                        */

// Código WMO -> como se diz aqui.
const _WMO = {
  0:  ["☀️", "Céu limpo"],     1:  ["🌤️", "Pouco nublado"],
  2:  ["⛅", "Parcial"],        3:  ["☁️", "Encoberto"],
  45: ["🌫️", "Névoa"],         48: ["🌫️", "Névoa"],
  51: ["🌦️", "Garoa leve"],    53: ["🌦️", "Garoa"],         55: ["🌧️", "Garoa forte"],
  56: ["🌧️", "Garoa gelada"],  57: ["🌧️", "Garoa gelada"],
  61: ["🌧️", "Chuva leve"],    63: ["🌧️", "Chuva"],         65: ["🌧️", "Chuva forte"],
  66: ["🌧️", "Chuva gelada"],  67: ["🌧️", "Chuva gelada"],
  71: ["🌨️", "Neve"],          73: ["🌨️", "Neve"],          75: ["🌨️", "Neve forte"],
  80: ["🌦️", "Pancadas"],      81: ["🌧️", "Pancadas"],      82: ["⛈️", "Pancadas fortes"],
  95: ["⛈️", "Trovoada"],      96: ["⛈️", "Trovoada"],       99: ["⛈️", "Trovoada com granizo"],
};
function _wmo(codigo) { return _WMO[codigo] || ["🌡️", "Tempo"]; }

// Cenários seguem o código meteorológico, nunca a chance de chuva isolada.
function _climaCenario(codigo) {
  if ([95, 96, 99].includes(codigo)) return "trovoada";
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(codigo)) return "chuva";
  if ([71, 73, 75, 77, 85, 86].includes(codigo)) return "neve";
  if ([3, 45, 48].includes(codigo)) return "nublado";
  if ([1, 2].includes(codigo)) return "parcial";
  return codigo === 0 ? "limpo" : "neutro";
}
function _climaIcone(codigo, noite, fallback) {
  if (noite && [0, 1, 2].includes(codigo)) return codigo === 0 ? "🌙" : "☁️";
  if (noite && [51, 53, 80].includes(codigo)) return "🌧️";
  return fallback || _wmo(codigo)[0];
}

let _clima = null;                       // o que a tira mostra; null = não mostra
const _CLIMA_CACHE = "wa-clima-cenario-v2";
const _CLIMA_VALIDADE = 30 * 60 * 1000;  // meia hora

// A tira redesenha a cada três segundos. Sem este guarda, cada redesenho
// bateria na API — e serviço gratuito que apanha assim bloqueia o cliente.
function _climaDoCache() {
  try {
    const bruto = sessionStorage.getItem(_CLIMA_CACHE);
    if (!bruto) return null;
    const g = JSON.parse(bruto);
    if (!g || Date.now() - g.quando > _CLIMA_VALIDADE) return null;
    return g.dados;
  } catch (e) { return null; }
}

function _ondeEstou() {
  return new Promise((ok) => {
    if (!navigator.geolocation) { ok(null); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ lat: Math.round(p.coords.latitude * 100) / 100,
                  lon: Math.round(p.coords.longitude * 100) / 100 }),
      () => ok(null),
      { timeout: 8000, maximumAge: 30 * 60 * 1000 });
  });
}

async function _buscarCidade(lat, lon) {
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lon}&format=json&zoom=10`,
      { headers: { "Accept-Language": "pt-BR" } });
    const d = await r.json();
    const a = d && d.address;
    return (a && (a.city || a.town || a.village || a.municipality || a.county)) || "";
  } catch (e) { return ""; }
}

async function carregarClima() {
  const guardado = _climaDoCache();
  if (guardado) { _clima = guardado; return; }

  const onde = await _ondeEstou();
  if (!onde) return;
  try {
    const url = "https://api.open-meteo.com/v1/forecast"
      + `?latitude=${onde.lat}&longitude=${onde.lon}`
      + "&current=temperature_2m,weathercode,is_day"
      + "&daily=weathercode,temperature_2m_max,temperature_2m_min,precipitation_probability_max"
      + "&timezone=auto&forecast_days=5";
    const [meteo, cidade] = await Promise.all([
      fetch(url).then(r => r.json()),
      _buscarCidade(onde.lat, onde.lon),
    ]);
    if (!meteo || !meteo.current || !meteo.daily) return;

    const [iconeDia, descricao] = _wmo(meteo.current.weathercode);
    const noite = meteo.current.is_day === 0;
    const emoji = _climaIcone(meteo.current.weathercode, noite, iconeDia);
    const previsao = (meteo.daily.time || []).slice(1).map((data, i) => ({
      data,
      codigo: meteo.daily.weathercode[i + 1],
      emoji: _wmo(meteo.daily.weathercode[i + 1])[0],
      max: Math.round(meteo.daily.temperature_2m_max[i + 1]),
      min: Math.round(meteo.daily.temperature_2m_min[i + 1]),
      chuva: meteo.daily.precipitation_probability_max
        ? meteo.daily.precipitation_probability_max[i + 1] : null,
    }));
    _clima = { temp: Math.round(meteo.current.temperature_2m), emoji, descricao, cidade, previsao,
      codigo: meteo.current.weathercode, noite };
    try { sessionStorage.setItem(_CLIMA_CACHE, JSON.stringify({ quando: Date.now(), dados: _clima })); } catch (e) {}
  } catch (e) { /* sem tempo hoje; a tira mostra só a lua */ }
}

/*
 * O tempo e a lua por extenso, atrás do toque na tira.
 *
 * Uma tela, e não dois modais como seria o natural: o app inteiro navega por
 * telas, com o voltar do celular funcionando. Um modal aqui seria o único da
 * casa, e o botão de voltar do aparelho fecharia o app em vez do modal.
 */
function mostrarClimaLua() {
  esconderMenu();
  const area = document.getElementById("area-gestao");
  const agora = Date.now();
  const f = _luaFase(agora);
  const cheia = _luaProxima(agora, true), nova = _luaProxima(agora, false);
  const dC = _luaDiasAte(agora, true), dN = _luaDiasAte(agora, false);
  const emDias = (q) => q === 0 ? "hoje" : q === 1 ? "amanhã" : `em ${q} dias`;
  const dia = (ms) => formatarData(new Date(ms).toISOString().substring(0, 10));

  const semana = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
  const previsao = (_clima && _clima.previsao || []).map(d => {
    const data = new Date(d.data + "T12:00:00");
    return `<div class="cl-dia cl-cenario cl-${_climaCenario(d.codigo)}">
      <span class="cl-dia-nome">${semana[data.getDay()]} ${String(data.getDate()).padStart(2, "0")}</span>
      <span class="cl-dia-ico">${d.emoji}</span>
      <span class="cl-dia-chuva">${d.chuva === null || d.chuva === undefined ? "" : d.chuva + "%"}</span>
      <span class="cl-dia-temp"><b>${d.max}°</b> ${d.min}°</span>
    </div>`;
  }).join("");

  area.innerHTML = `
    <div class="form-lancamento">

      ${_clima ? `
      <div class="cl-agora cl-cenario cl-${_climaCenario(_clima.codigo)}${_clima.noite ? " cl-noite" : ""}">
        <span class="cl-agora-ico">${_clima.emoji}</span>
        <div class="cl-agora-txt">
          <b>${_clima.temp}°C</b>
          <span>${_esc(_clima.descricao)}${_clima.cidade ? ` · ${_esc(_clima.cidade)}` : ""}</span>
        </div>
      </div>
      ${previsao ? `<div class="cl-bloco"><h3>Próximos dias</h3><div class="cl-dias">${previsao}</div></div>` : ""}
      ` : `
      <div class="cl-sem">
        <span>🌦️</span>
        <p>O tempo precisa da localização do aparelho. Libere o acesso nas configurações do celular e abra o app de novo.</p>
      </div>`}

      <div class="cl-bloco cl-lunar">
        <h3>A lua</h3>
        <div class="cl-lua">
          <span class="cl-lua-ico">${f.emoji}</span>
          <b>${f.nome}</b>
        </div>
        <div class="cl-lua-itens">
          <div class="cl-lua-item">
            <span class="cl-lua-item-ico">🌕</span>
            <div><small>Próxima lua cheia</small><b>${emDias(dC)} · ${dia(cheia)}</b></div>
          </div>
          <div class="cl-lua-item">
            <span class="cl-lua-item-ico">🌑</span>
            <div><small>Próxima lua nova</small><b>${emDias(dN)} · ${dia(nova)}</b></div>
          </div>
        </div>
      </div>

      <button class="botao-voltar-form" onclick="voltarMenuGestao()">Voltar</button>
    </div>`;
}

/*
 * A tabela parada, atrás do "ver tudo" da fita.
 *
 * A fita é boa para o olhar de passagem e péssima para procurar: o produtor
 * quer O tamanho dele, e numa fita que anda ele espera a volta inteira. Aqui
 * estão os mesmos números, parados, na ordem do tamanho.
 *
 * Mesma fonte dos dados e mesma regra de validade da fita: se o preço
 * envelheceu, não há tabela — preço velho é pior que preço nenhum, e abrir
 * exceção aqui seria desfazer a regra por uma porta lateral.
 */
function _mercadoVariacao(linha) {
  const atual = Number(linha.preco), anterior = Number(linha.preco_anterior);
  if (!Number.isFinite(anterior) || anterior <= 0) return { classe: "neutro", texto: "Sem base", detalhe: "Sem cotação anterior para comparar." };
  const delta = Math.round((atual - anterior) * 100) / 100;
  if (delta === 0) return { classe: "neutro", texto: "0,00%", detalhe: "Sem alteração desde a cotação anterior." };
  const sinal = delta > 0 ? "+" : "−";
  return { classe: delta > 0 ? "alta" : "queda",
    texto: (delta > 0 ? "▲ " : "▼ ") + sinal + formatarNumeroBR(Math.abs(delta / anterior * 100), 2) + "%",
    detalhe: sinal + "R$ " + formatarNumeroBR(Math.abs(delta), 2) + "/kg desde a cotação anterior." };
}

function _mercadoDestaque(linha) {
  const v = _mercadoVariacao(linha);
  const anterior = Number(linha.preco_anterior);
  const data = String(linha.atualizado_em || "").substring(0, 10);
  return `<div class="mc-destaque-topo"><span>Camarão · ${Number(linha.gramas)} g</span><span class="mc-selo mc-${v.classe}">${v.texto}</span></div>
    <div class="mc-preco">R$ ${formatarNumeroBR(Number(linha.preco), 2)}<small>/kg</small></div>
    <p class="mc-delta mc-${v.classe}">${v.detalhe}</p>
    <div class="mc-comparacao"><span>Anterior <b>${anterior > 0 && Number.isFinite(anterior) ? "R$ " + formatarNumeroBR(anterior, 2) + "/kg" : "Não informado"}</b></span>
    <span>Atualização <b>${data ? _esc(formatarData(data)) : "Não informada"}</b></span></div>`;
}

function _mercadoSelecionar(gramas) {
  const { itens } = _precosFrescos(precosCamarao, _hojeLocal());
  const linha = itens.find(l => Number(l.gramas) === Number(gramas));
  const alvo = document.getElementById("mc-destaque");
  if (!linha || !alvo) return;
  alvo.innerHTML = _mercadoDestaque(linha);
  document.querySelectorAll(".mc-linha").forEach(el => {
    const selecionado = Number(el.dataset.gramas) === Number(gramas);
    el.classList.toggle("mc-selecionado", selecionado);
    el.setAttribute("aria-pressed", String(selecionado));
  });
}

function mostrarTabelaPrecos() {
  esconderMenu();
  const area = document.getElementById("area-gestao");
  const { itens, atualizado } = _precosFrescos(precosCamarao, _hojeLocal());
  const regiao = _esc(PRECOS_TITULO.split("·").pop().trim());
  // "COTAÇÕES REGIONAIS" saiu: dizia a mesma coisa que "Vale do Jaguaribe"
  // logo abaixo, e eram três linhas de texto cinza empilhadas. A procedência
  // virou pastilha e ganhou a data, que antes só aparecia miúda no rodapé do
  // cartão — e é ela que diz se a cotação ainda vale alguma coisa.
  const diaCab = atualizado ? formatarData(atualizado) : "";
  const cab = `<header class="mc-cab">
    <h2>Mercado do camarão</h2>
    <span class="mc-origem">
      <svg viewBox="0 0 24 24"><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/></svg>
      ${regiao}${diaCab ? ` <i>·</i> ${diaCab}` : ""}
    </span>
  </header>`;
  if (!itens.length) {
    area.innerHTML = `<section class="mc-painel">${cab}<div class="mc-vazio"><b>Nenhuma cotação vigente</b><p>Os preços aparecerão aqui quando uma nova tabela for publicada.</p></div><button class="mc-voltar" onclick="voltarMenuGestao()">Voltar</button></section>`;
    return;
  }
  const selecionado = itens.find(l => Number(l.gramas) === 15) || itens[0];
  area.innerHTML = `<section class="mc-painel">${cab}
    <section id="mc-destaque" class="mc-destaque" aria-live="polite" aria-atomic="true">${_mercadoDestaque(selecionado)}</section>
    <div class="mc-lista-titulo"><h3>Preços por gramatura</h3><span>R$/kg</span></div>
    <p class="mc-ajuda">Toque em uma gramatura para comparar.</p>
    <div class="mc-tabela">
      <div class="mc-colunas" aria-hidden="true"><span>Peso</span><span>Preço/kg</span><span>Variação</span></div>
      ${itens.map(l => { const v = _mercadoVariacao(l); const ativo = l === selecionado;
        return `<button type="button" class="mc-linha${ativo ? " mc-selecionado" : ""}" data-gramas="${Number(l.gramas)}" aria-pressed="${ativo}" onclick="_mercadoSelecionar(${Number(l.gramas)})">
          <span class="mc-peso">${Number(l.gramas)} <small>g</small></span><span class="mc-valor">R$ ${formatarNumeroBR(Number(l.preco), 2)}</span><span class="mc-var mc-${v.classe}">${v.texto}</span></button>`;
      }).join("")}
    </div>
    <footer class="mc-nota"><p>Variação em relação à cotação anterior de cada gramatura.</p><p>Tabela atualizada em ${_esc(formatarData(atualizado))}. Fonte: referências publicadas pela administração do WA Aqua.</p><p>Referência regional para negociação. O valor da sua venda pode variar.</p></footer>
    <button class="mc-voltar" onclick="voltarMenuGestao()">Voltar</button>
  </section>`;
}
/*
 * Nome tirado do e-mail, quando não há cadastro nenhum.
 * "matheus.vitalo@gmail.com" -> "Matheus Vitalo".
 *
 * Corta nos separadores comuns e nos números, porque "joao.silva82@" não deve
 * virar "Joao Silva82". No máximo dois nomes: o resto do endereço costuma ser
 * provedor, apelido ou sobra. Função pura -> tem teste.
 */
function _nomeDoEmail(email) {
  const prefixo = String(email || "").split("@")[0] || "";
  return prefixo
    .split(/[._\-+\d]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(p => p.charAt(0).toUpperCase() + p.slice(1).toLowerCase())
    .join(" ");
}

/*
 * Quem é o produtor, na ordem em que o app tem a informação:
 *
 *   1. "Nome do proprietário", em Configurações > Fazenda
 *   2. o nome do cadastro que pede o WhatsApp (tabela contatos)
 *   3. o e-mail, como último recurso
 *
 * Fonte ÚNICA de propósito: a saudação e as iniciais da foto saem daqui. Se
 * cada uma tivesse sua própria regra, daria para o cabeçalho dizer "Olá,
 * Matheus" com a foto marcada "FS".
 *
 * Função pura -> tem teste.
 */
function _nomeDoProdutor(user, contatoAtual) {
  const doCadastro = String(user?.user_metadata?.proprietario || "").trim();
  if (doCadastro) return doCadastro;
  const doWhats = String(contatoAtual?.nome || "").trim();
  if (doWhats) return doWhats;
  return _nomeDoEmail(user?.email);
}

/*
 * Cabeçalho: quem é a pessoa, e de qual fazenda.
 *
 * Os dois campos de Configurações > Fazenda são fáceis de trocar: "nome"
 * guarda a FAZENDA e "proprietario" guarda a pessoa. Saudar pelo "nome" dava
 * "Olá, Fazenda Santa Luzia".
 *
 * Só o primeiro nome na saudação: "Olá, José Carlos da Silva Neto" estoura a
 * linha num celular estreito.
 */
async function atualizarSaudacaoTopo() {
  const elOla = document.getElementById("topo-saudacao");
  const elFaz = document.getElementById("topo-fazenda");
  if (!elOla) return;
  const { data: { user } } = await supabaseClient.auth.getUser();
  const fazenda = user?.user_metadata?.nome || "";
  const primeiro = _nomeDoProdutor(user, contato).split(/\s+/)[0] || "";

  // textContent já escapa — os dois são texto do cliente.
  elOla.textContent = primeiro ? `Olá, ${primeiro}` : "Olá";
  if (elFaz) {
    elFaz.textContent = fazenda;
    // Sem fazenda cadastrada a linha some, em vez de abrir um vão vazio.
    elFaz.style.display = fazenda ? "" : "none";
  }
}

/*
 * A foto da fazenda (ou as iniciais) é o botão de configurações, à esquerda.
 * Antes havia um segundo círculo com engrenagem do lado direito fazendo a
 * mesma coisa — dois lugares para a mesma função é um a mais.
 */
async function atualizarAvatarTopo() {
  const alvo = document.getElementById("avatar-topo");
  if (!alvo) return;
  const { data: { user } } = await supabaseClient.auth.getUser();
  if (!user) return;
  const fotoUrl = user.user_metadata?.avatar_url;
  if (fotoUrl) {
    alvo.innerHTML = `<img src="${_attr(fotoUrl)}" alt="">`;
    return;
  }
  // Mesma fonte da saudação, senão daria para o topo dizer "Olá, Matheus" com
  // a foto marcada "FS".
  const base = _nomeDoProdutor(user, contato) || user.email || "?";
  const ini = String(base).split(/\s+/).filter(Boolean).map(n => n[0]).join("").toUpperCase().slice(0, 2) || "?";
  alvo.innerHTML = `<span class="topo-perfil-iniciais">${_esc(ini)}</span>`;
}

// ─── Hub de Configurações ──────────────────────────────────────────────────
async function abrirConfiguracoes() {
  fecharMenuUsuario();
  esconderMenu();
  const area = document.getElementById("area-gestao");
  // Desenha a tela INTEIRA de uma vez (lista + botoes) com o cabecalho ainda
  // vazio, SEM esperar a rede. Assim nao aparece so o titulo primeiro nem pisca
  // o conteudo anterior. Os dados do usuario entram logo em seguida via
  // getSession() (leitura LOCAL, quase instantanea), preenchendo o cabecalho.
  area.innerHTML = `
    <div class="cfg-wrap cfg-hub">
      <h3 class="cfg-hub-titulo">Configurações</h3>
      <div class="cfg-header">
        <div class="cfg-header-avatar" id="cfg-avatar"></div>
        <div class="cfg-header-info">
          <span class="cfg-header-nome" id="cfg-nome">&nbsp;</span>
          <span class="cfg-header-email" id="cfg-email"></span>
          <span class="cfg-header-online">● Online</span>
        </div>
      </div>
      <div class="cfg-lista">
        ${_cfgItem("fazenda", "Fazenda", "Nome, e-mail e foto", "abrirFazenda()")}
        ${_cfgItem("conta", "Meus dados", "Nome e WhatsApp para contato", "abrirMeusDados()")}
        ${_cfgItem("whatsapp", "Lançar pelo WhatsApp", "Carregando…", "abrirWhatsAppVinculo()", "cfg-item-zap")}
        ${_cfgItem("seguranca", "Segurança", "Alterar senha", "abrirSeguranca()")}
        ${_cfgItem("aparencia", "Aparência", "Tema claro ou escuro", "abrirAparencia()")}
        ${_cfgItem("conta", "Minha conta", "Plano e assinatura", "abrirMinhaConta()")}
        ${_cfgItem("faq", "Perguntas frequentes (FAQ)", "Dúvidas sobre o sistema", "abrirFAQ()")}
        ${_cfgItem("suporte", "Suporte", "Fale com nossa equipe", "abrirSuporte()")}
        ${_cfgItem("atualizar", "Buscar atualização", `Versão ${_VERSAO_RODANDO || "—"}`, "buscarAtualizacaoManual(this)")}
      </div>
      <button class="cfg-item cfg-item-sair" onclick="confirmarSairConta()">
        <div class="cfg-item-ico cfg-item-ico-sair">${_ICO.sair}</div>
        <div class="cfg-item-texto">
          <span class="cfg-item-titulo">Sair da conta</span>
          <span class="cfg-item-sub">Encerrar sessão atual</span>
        </div>
      </button>
      <div id="cfg-sair-confirm" class="cfg-sair-confirm" style="display:none">
        <p>Deseja realmente sair da sua conta?</p>
        <div class="cfg-sair-botoes">
          <button class="cfg-sair-cancelar" onclick="document.getElementById('cfg-sair-confirm').style.display='none'">Cancelar</button>
          <button class="cfg-sair-confirmar" onclick="sairUsuario(this)">Sim, sair</button>
        </div>
      </div>
      <div class="cfg-perigo">
        <button class="cfg-excluir-link" onclick="confirmarExcluirConta()">Excluir minha conta</button>
      </div>
      <div id="cfg-excluir-confirm" class="cfg-sair-confirm" style="display:none">
        <p><b>⚠️ Atenção:</b> isso apaga sua conta e <b>TODOS os dados</b> — viveiros, lançamentos, histórico, tudo. <b>Não tem volta.</b></p>
        <p style="margin-top:8px">Digite <b>EXCLUIR</b> para confirmar:</p>
        <input type="text" id="cfg-excluir-input" autocomplete="off" autocapitalize="characters"
               style="width:100%;margin-top:6px;border:1.5px solid #fca5a5;border-radius:10px;padding:10px;font-size:15px;text-align:center;outline:none">
        <div class="cfg-sair-botoes" style="margin-top:10px">
          <button class="cfg-sair-cancelar" onclick="document.getElementById('cfg-excluir-confirm').style.display='none'">Cancelar</button>
          <button class="cfg-sair-confirmar" onclick="excluirMinhaConta(this)">Excluir tudo</button>
        </div>
      </div>
      <button class="botao-voltar-form" style="margin-top:14px" onclick="voltarMenuGestao()">Voltar</button>
    </div>
  `;

  // Preenche o cabecalho com o usuario da sessao — getSession() le do
  // armazenamento local (sem rede), entao entra quase instantaneo.
  try {
    const { data: { session } } = await supabaseClient.auth.getSession();
    const user = session?.user;
    const nome = _nomeDoProdutor(user, contato) || "Meu perfil";
    const email = user?.email || "";
    const fotoUrl = user?.user_metadata?.avatar_url || null;
    const partes = (nome.match(/\p{L}+/gu) || []).filter(n => !/^(de|da|do|das|dos|e)$/i.test(n));
    const ini = partes.slice(0, 2).map(n => Array.from(n)[0]).join("").toLocaleUpperCase("pt-BR") || "P";
    const elAvatar = document.getElementById("cfg-avatar");
    const elNome = document.getElementById("cfg-nome");
    const elEmail = document.getElementById("cfg-email");
    // avatar usa innerHTML com _attr/_esc (seguro); nome/email via textContent.
    if (elAvatar) elAvatar.innerHTML = fotoUrl ? `<img src="${_attr(fotoUrl)}" alt="">` : `<span>${_esc(ini)}</span>`;
    if (elNome) elNome.textContent = nome;
    if (elEmail) elEmail.textContent = email;
  } catch (e) {}
  // O estado do WhatsApp vem da rede e não pode atrasar a tela: entra depois,
  // como o avatar. Até chegar, a linha diz "Carregando…".
  _zapAtualizarLinha();
}

function confirmarSairConta() {
  const el = document.getElementById("cfg-sair-confirm");
  if (el) el.style.display = el.style.display === "none" ? "block" : "none";
}

function confirmarExcluirConta() {
  const el = document.getElementById("cfg-excluir-confirm");
  if (el) el.style.display = el.style.display === "none" ? "block" : "none";
}

// Exclusão da própria conta: apaga todos os dados no servidor (RPC
// excluir_minha_conta, que só apaga a conta de quem está logado) e encerra a
// sessão. Antes chamava a Edge Function "excluir-conta", que nunca existiu no
// Supabase: o botão sempre dava erro.
//
// A RPC recusa com um código no começo da mensagem; cada um vira um texto
// que diz ao cliente o que fazer.
const _EXCLUIR_CONTA_MOTIVOS = {
  CONTA_BLOQUEADA: "Sua conta está bloqueada. Fale com o suporte para excluir.",
  COBRANCA_EM_ABERTO: "Há um pagamento em andamento ou um período pago ainda valendo. Fale com o suporte para excluir a conta.",
  ARQUIVOS: "Há arquivos na sua conta. Fale com o suporte para excluir.",
  CONTA_ADMIN: "Contas administrativas não podem ser excluídas por aqui.",
  CONFIRMACAO_INVALIDA: "Digite EXCLUIR no campo para confirmar.",
  NAO_AUTENTICADO: "Sua sessão expirou. Entre de novo e tente outra vez.",
};
function _motivoExcluirConta(error) {
  const msg = String(error?.message || "");
  for (const codigo in _EXCLUIR_CONTA_MOTIVOS) {
    if (msg.startsWith(codigo)) return _EXCLUIR_CONTA_MOTIVOS[codigo];
  }
  return "Não foi possível excluir a conta. Tente de novo ou fale com o suporte.";
}
async function excluirMinhaConta(botao) {
  if (botao && botao.disabled) return;
  const inp = document.getElementById("cfg-excluir-input");
  if (!inp || inp.value.trim().toUpperCase() !== "EXCLUIR") {
    _toastErro('Digite EXCLUIR no campo para confirmar.');
    if (inp) inp.focus();
    return;
  }
  const restaurar = _travarBotao(botao, "Excluindo...");
  try {
    const { error } = await supabaseClient.rpc("excluir_minha_conta", { p_confirmacao: inp.value.trim() });
    if (error) {
      console.log("excluir_minha_conta:", error);
      _toastErro(_motivoExcluirConta(error));
      restaurar();
      return;
    }
    try { await supabaseClient.auth.signOut(); } catch (e) {}
    window.location.replace("login.html");
  } catch (e) {
    console.log(e);
    _toastErro("Erro ao excluir a conta.");
    restaurar();
  }
}

// ─── Fazenda ───────────────────────────────────────────────────────────────
async function abrirFazenda() {
  esconderMenu();
  const area = document.getElementById("area-gestao");
  const { data: { user } } = await supabaseClient.auth.getUser();
  const nome = user?.user_metadata?.nome || "";
  const prop = user?.user_metadata?.proprietario || "";
  const email = user?.email || "";
  const fotoUrl = user?.user_metadata?.avatar_url || null;
  const ini = (nome || email).split(" ").filter(Boolean).map(n => n[0]).join("").toUpperCase().slice(0, 2) || "?";

  area.innerHTML = `
    <h3 class="titulo-secao">Fazenda</h3>
    <div class="cfg-wrap">
      <div class="fazenda-foto-wrap">
        <div id="fazenda-foto" class="fazenda-foto">${fotoUrl ? `<img src="${_attr(fotoUrl)}" alt="">` : `<span>${_esc(ini)}</span>`}</div>
        <label class="fazenda-foto-edit">
          <svg viewBox="0 0 24 24"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>
          <input type="file" accept="image/*" onchange="uploadFotoFazenda(this)" style="display:none">
        </label>
      </div>
      ${fotoUrl ? `<button class="fazenda-remover-foto" onclick="excluirFotoFazenda(this)">Remover foto</button>` : `<p class="fazenda-foto-dica">Adicione uma foto da fazenda (opcional)</p>`}
      <div class="form-corpo" style="padding:0">
        <div class="campo-form">
          <div class="campo-label"><svg class="campo-icone" viewBox="0 0 24 24"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg><label>Nome da fazenda</label></div>
          <input type="text" id="fzNome" value="${_attr(nome)}" placeholder="Ex: Fazenda São João">
        </div>
        <div class="campo-form">
          <div class="campo-label"><svg class="campo-icone" viewBox="0 0 24 24"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg><label>Nome do proprietário</label></div>
          <input type="text" id="fzProp" value="${_attr(prop)}" placeholder="Seu nome">
        </div>
        <div class="campo-form">
          <div class="campo-label"><svg class="campo-icone" viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-10 7L2 7"/></svg><label>E-mail</label></div>
          <input type="email" id="fzEmail" value="${_attr(email)}" placeholder="seu@email.com">
        </div>
        <div id="msg-fazenda" style="display:none;font-size:13px;margin:0 0 8px;text-align:center;font-weight:500"></div>
        <button class="botao-salvar" onclick="salvarFazenda(this)">
          <svg viewBox="0 0 24 24" style="width:18px;height:18px;stroke:white;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>
          Salvar alterações
        </button>
        <div class="separador-ou"><span>ou</span></div>
        <button class="botao-voltar-form" onclick="abrirConfiguracoes()">Voltar</button>
      </div>
    </div>
  `;
}

async function salvarFazenda(botao) {
  if (botao?.disabled) return; // evita duplo toque
  const nome = document.getElementById("fzNome").value.trim();
  const prop = document.getElementById("fzProp").value.trim();
  const email = document.getElementById("fzEmail").value.trim();
  const msg = document.getElementById("msg-fazenda");
  const setMsg = (t, ok) => { if (msg) { msg.textContent = t; msg.style.display = "block"; msg.style.color = ok ? "#16a34a" : "#ef4444"; } };
  if (msg) msg.style.display = "none";
  if (!nome) { setMsg("Digite o nome da fazenda."); return; }

  const restaurar = _travarBotao(botao, "Salvando...");
  const { data: { user } } = await supabaseClient.auth.getUser();
  const emailMudou = email && email !== user?.email;

  const { error } = await supabaseClient.auth.updateUser({ data: { nome, proprietario: prop } });
  if (error) { restaurar(); setMsg("Erro ao salvar. Tente novamente."); return; }

  if (emailMudou) {
    const { error: e2 } = await supabaseClient.auth.updateUser({ email });
    if (e2) { restaurar(); setMsg("Dados salvos, mas o e-mail não pôde ser alterado: " + e2.message); return; }
    _toastSucesso("Enviamos um link de confirmação para o novo e-mail.");
  } else {
    _toastSucesso("Alterações salvas!");
  }
  atualizarAvatarTopo();
  atualizarSaudacaoTopo();
  abrirConfiguracoes();
}

async function uploadFotoFazenda(input) {
  const file = input.files[0];
  if (!file) return;
  const canvas = document.createElement("canvas");
  canvas.width = 80; canvas.height = 80;
  const img = new Image();
  const url = URL.createObjectURL(file);
  img.onload = async () => {
    const ctx = canvas.getContext("2d");
    const size = Math.min(img.width, img.height);
    ctx.drawImage(img, (img.width - size) / 2, (img.height - size) / 2, size, size, 0, 0, 80, 80);
    URL.revokeObjectURL(url);
    const base64 = canvas.toDataURL("image/jpeg", 0.5);
    const { error } = await supabaseClient.auth.updateUser({ data: { avatar_url: base64 } });
    if (error) { _toastErro("Erro ao salvar foto."); return; }
    const fz = document.getElementById("fazenda-foto");
    if (fz) fz.innerHTML = `<img src="${base64}" alt="">`;
    atualizarAvatarTopo();
    _toastSucesso("Foto atualizada!");
    abrirFazenda();
  };
  img.src = url;
}

async function excluirFotoFazenda(botao) {
  if (botao?.disabled) return; // evita duplo toque
  const restaurar = _travarBotao(botao, "Removendo...");
  const { error } = await supabaseClient.auth.updateUser({ data: { avatar_url: null } });
  if (error) { restaurar(); _toastErro("Erro ao remover foto."); return; }
  atualizarAvatarTopo();
  abrirFazenda();
}

// ─── Segurança ─────────────────────────────────────────────────────────────
function abrirSeguranca() {
  esconderMenu();
  const lock = `<svg class="campo-icone" viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>`;
  const area = document.getElementById("area-gestao");
  area.innerHTML = `
    <h3 class="titulo-secao">Segurança</h3>
    <div class="cfg-wrap">
      <div class="cfg-hero">
        <div class="cfg-hero-ico"><svg viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg></div>
        <h4>Alterar senha</h4>
        <p>Para sua segurança, escolha uma senha forte.</p>
      </div>
      <div class="form-corpo" style="padding:0">
        <div class="campo-form">
          <div class="campo-label">${lock}<label>Senha atual</label></div>
          <input type="password" id="segAtual" placeholder="Digite sua senha atual">
        </div>
        <div class="campo-form">
          <div class="campo-label">${lock}<label>Nova senha</label></div>
          <input type="password" id="segNova" placeholder="Mínimo 6 caracteres">
        </div>
        <div class="campo-form">
          <div class="campo-label">${lock}<label>Confirmar nova senha</label></div>
          <input type="password" id="segConfirma" placeholder="Repita a nova senha">
        </div>
        <div id="msg-seg" style="display:none;font-size:13px;margin:0 0 8px;text-align:center;font-weight:500"></div>
        <button class="botao-salvar" onclick="salvarNovaSenha(this)">
          <svg viewBox="0 0 24 24" style="width:18px;height:18px;stroke:white;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>
          Salvar nova senha
        </button>
        <div class="separador-ou"><span>ou</span></div>
        <button class="botao-voltar-form" onclick="abrirConfiguracoes()">Voltar</button>
      </div>
    </div>
  `;
}

async function salvarNovaSenha(botao) {
  if (botao?.disabled) return; // evita duplo toque
  const atual = document.getElementById("segAtual").value;
  const nova = document.getElementById("segNova").value;
  const conf = document.getElementById("segConfirma").value;
  const msg = document.getElementById("msg-seg");
  const setMsg = (t) => { if (msg) { msg.textContent = t; msg.style.display = "block"; msg.style.color = "#ef4444"; } };
  if (msg) msg.style.display = "none";

  if (!atual) { setMsg("Digite sua senha atual."); return; }
  if (!nova || nova.length < 6) { setMsg("A nova senha deve ter no mínimo 6 caracteres."); return; }
  if (nova !== conf) { setMsg("As senhas não coincidem."); return; }

  // Sem trava, o 2º toque conferia a senha ATUAL depois de o 1º já tê-la
  // trocado — e acusava "senha atual incorreta" numa troca que deu certo.
  const restaurar = _travarBotao(botao, "Alterando...");
  const { data: { user } } = await supabaseClient.auth.getUser();
  const { error: eAuth } = await supabaseClient.auth.signInWithPassword({ email: user.email, password: atual });
  if (eAuth) { restaurar(); setMsg("Senha atual incorreta."); return; }

  const { error } = await supabaseClient.auth.updateUser({ password: nova });
  if (error) { restaurar(); setMsg("Erro ao alterar senha: " + error.message); return; }

  _toastSucesso("Senha alterada com sucesso!");
  abrirConfiguracoes();
}

// ─── Aparência ─────────────────────────────────────────────────────────────
function abrirAparencia() {
  esconderMenu();
  const escuro = document.body.classList.contains("tema-escuro");
  const check = `<svg class="aparencia-check" viewBox="0 0 24 24"><polyline points="20 6 9 17 4 12"/></svg>`;
  const area = document.getElementById("area-gestao");
  area.innerHTML = `
    <h3 class="titulo-secao">Aparência</h3>
    <div class="cfg-wrap">
      <p class="cfg-secao-desc">Escolha como o aplicativo deve aparecer. A mudança é aplicada imediatamente.</p>
      <div class="aparencia-opcoes">
        <button class="aparencia-card ${!escuro ? "ativo" : ""}" onclick="setTema('claro')">
          <div class="aparencia-preview preview-claro"><span class="ap-barra"></span><span class="ap-linha"></span><span class="ap-linha curta"></span></div>
          <span class="aparencia-nome">Claro</span>
          ${!escuro ? check : ""}
        </button>
        <button class="aparencia-card ${escuro ? "ativo" : ""}" onclick="setTema('escuro')">
          <div class="aparencia-preview preview-escuro"><span class="ap-barra"></span><span class="ap-linha"></span><span class="ap-linha curta"></span></div>
          <span class="aparencia-nome">Escuro</span>
          ${escuro ? check : ""}
        </button>
      </div>
      <button class="botao-voltar-form" style="margin-top:14px" onclick="abrirConfiguracoes()">Voltar</button>
    </div>
  `;
}

function setTema(modo) {
  const escuro = modo === "escuro";
  document.body.classList.toggle("tema-escuro", escuro);
  localStorage.setItem("tema", escuro ? "escuro" : "claro");
  abrirAparencia();
}

// ─── Minha conta ───────────────────────────────────────────────────────────
// A tela mostrava "Plano Premium · Ativo" escrito no código e um vencimento
// inventado (cadastro + 1 ano), ignorando a assinatura de verdade. Agora lê
// tudo de `assinatura`, a mesma fonte do aviso de vencimento e da trava de
// somente-leitura — assim a tela nunca diz uma coisa e o app faz outra.
function _contaSituacao(a, diasParaVencer) {
  if (!a || !a.plano || a.plano === "gratis") return { txt: "Ativo", cls: "ok" };
  if (a.status === "cancelado") return { txt: "Cancelado", cls: "ruim" };
  if (diasParaVencer !== null && diasParaVencer < 0) {
    const restam = _DIAS_CARENCIA + diasParaVencer;
    return restam > 0
      ? { txt: `Vencido · ${restam} dia${restam > 1 ? "s" : ""}`, cls: "aviso" }
      : { txt: "Vencido", cls: "ruim" };
  }
  if (a.status === "pendente") return { txt: "Pagamento pendente", cls: "aviso" };
  if (diasParaVencer !== null && diasParaVencer <= 3) {
    return { txt: diasParaVencer === 0 ? "Vence hoje" : `Vence em ${diasParaVencer} dias`, cls: "aviso" };
  }
  return { txt: "Ativo", cls: "ok" };
}

async function abrirMinhaConta() {
  esconderMenu();
  const area = document.getElementById("area-gestao");
  const { data: { user } } = await supabaseClient.auth.getUser();
  const cadastroStr = _fmtDataISO(user?.created_at);

  const a = assinatura || { plano: "gratis", status: "ativo" };
  const ehGratis = !a.plano || a.plano === "gratis";
  const planoNome = ehGratis ? "1 viveiro" : _planoLabel(a.plano);
  const venc = _parseVenc(a.proximo_vencimento);
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const dias = venc ? Math.round((venc - hoje) / 86400000) : null;
  const sit = _contaSituacao(a, dias);

  await carregarPlanos();   // o valor exibido aqui também vem de public.planos
  const plano = _planosCatalogo.find(p => p.key === a.plano);
  const valor = plano
    ? (a.ciclo === "anual" ? plano.anual : a.ciclo === "semestral" ? plano.semestral : plano.mensal)
    : null;
  const vencStr = venc ? _fmtDataISO(_dataLocalISO(venc)) : "—";

  area.innerHTML = `
    <h3 class="titulo-secao">Minha conta</h3>
    <div class="cfg-wrap">
      <div class="conta-plano conta-plano-${sit.cls}">
        <div class="conta-plano-ico">${_ICO.conta}</div>
        <div class="conta-plano-txt">
          <span class="conta-plano-nome">${_esc(planoNome)}</span>
          <small>${ehGratis ? "Plano gratuito" : (a.ciclo === "anual" ? "Cobrança anual" : a.ciclo === "semestral" ? "Cobrança semestral" : "Cobrança mensal")}${valor ? " · R$ " + formatarNumeroBR(valor, 0) : ""}</small>
        </div>
        <span class="conta-plano-badge conta-badge-${sit.cls}">${sit.txt}</span>
      </div>

      <div class="conta-info">
        <div class="conta-info-linha"><span>Data de cadastro</span><strong>${cadastroStr}</strong></div>
        <div class="conta-info-linha"><span>Vencimento</span><strong>${vencStr}</strong></div>
        ${dias !== null && dias >= 0
          ? `<div class="conta-info-linha"><span>Faltam</span><strong>${dias} dia${dias === 1 ? "" : "s"}</strong></div>`
          : (dias !== null
            ? `<div class="conta-info-linha"><span>Vencido há</span><strong class="conta-val-ruim">${Math.abs(dias)} dia${Math.abs(dias) === 1 ? "" : "s"}</strong></div>`
            : "")}
        <div class="conta-info-linha"><span>Viveiros liberados</span><strong>${_planoLimiteEfetivo()}</strong></div>
      </div>

      <a class="conta-wpp" href="#" onclick="event.preventDefault(); _planosCiclo = assinatura?.ciclo || 'mensal'; abrirAssinatura();">
        <span class="conta-wpp-ico">${_ICO.renovar}</span>
        <span class="conta-wpp-txt">
          <b>Gerenciar plano</b>
          <small>Consultar, renovar ou trocar de plano</small>
        </span>
        <span class="conta-wpp-seta">›</span>
      </a>

      <div class="conta-aviso">
        <svg viewBox="0 0 24 24"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><polyline points="9 12 11 14 15 10"/></svg>
        <span>Renovação pelo aplicativo com <b>Pix ou cartão</b> — o plano é liberado após a confirmação do pagamento.</span>
      </div>

      <button class="botao-voltar-form" style="margin-top:14px" onclick="abrirConfiguracoes()">Voltar</button>
    </div>
  `;
}

// Mensagem já pronta: eu recebo quem é, qual plano tem e quando vence, sem
// precisar perguntar nada. O nome do usuário vem do cadastro de contato.
function _linkWhatsAppRenovar(planoNome, a, vencStr) {
  const quem = (contato && contato.nome) ? ` Sou ${contato.nome}.` : "";
  const ciclo = a.ciclo === "anual" ? "anual" : "mensal";
  const venc = vencStr && vencStr !== "—" ? ` Vence em ${vencStr}.` : "";
  const msg = `Olá! Quero renovar minha assinatura do WA Aqua Gestão. 🦐${quem} Meu plano é *${planoNome}* (${ciclo}).${venc}`;
  return `https://wa.me/${_WHATSAPP_COMERCIAL}?text=${encodeURIComponent(msg)}`;
}

// ─── Perguntas frequentes (FAQ) ────────────────────────────────────────────
const _FAQ = [
  { q: "Como cadastrar um viveiro?", a: "Para cadastrar um novo viveiro, acesse Cadastrar viveiro no menu principal. Informe o nome do viveiro, a data de povoamento, a quantidade de pós-larvas, o tamanho do viveiro e o laboratório de origem. Após salvar, o viveiro estará disponível para lançamentos de ração, biometria, despesca e acompanhamento do ciclo." },
  { q: "Como lançar uma biometria?", a: "Abra o viveiro desejado e selecione Lançar biometria. Informe o peso médio obtido na biometria e confirme o lançamento. O sistema atualizará automaticamente o histórico de crescimento, o ganho semanal e a projeção de crescimento do cultivo." },
  { q: "Como encerrar um ciclo?", a: "Após finalizar a despesca, acesse o viveiro e toque em Encerrar ciclo. O sistema encerrará o cultivo atual, mantendo todas as informações armazenadas no histórico. Os dados poderão ser consultados posteriormente sempre que necessário." },
  { q: "Como funciona a projeção de crescimento?", a: "A projeção utiliza as biometrias registradas para calcular o ganho médio semanal do lote. Com base nesse histórico, o sistema estima a data em que o peso-alvo será atingido, o dia estimado de cultivo e a biomassa prevista. Quanto maior o número de biometrias registradas, maior será a precisão da estimativa." },
  { q: "Como alterar o peso-alvo?", a: "Na tela de projeção de crescimento, utilize os botões + e − para definir o peso desejado para a despesca. Todas as previsões serão recalculadas automaticamente com base no novo peso-alvo." },
  { q: "Como renovar minha assinatura?", a: "Acesse Configurações Minha conta e selecione Renovar assinatura. Escolha o plano desejado e siga as instruções para concluir a renovação." },
  { q: "Esqueci minha senha. O que fazer?", a: "Na tela de login, selecione Esqueci minha senha. Informe o e-mail cadastrado e siga as instruções enviadas para redefinir sua senha. Se não conseguir recuperar o acesso, entre em contato com o suporte do WA Aqua Gestão." },
  { q: "Como lançar uma despesca parcial?", a: "Acesse o viveiro desejado e selecione Lançar despesca parcial. Informe a quantidade despescada e o peso médio dos camarões. O sistema calculará automaticamente a biomassa despescada e registrará a operação no histórico do ciclo." },
  { q: "Como lançar o consumo de ração?", a: "Abra o viveiro e toque em Lançar ração. Informe a quantidade fornecida no dia e confirme o lançamento. O consumo será somado ao histórico do cultivo e utilizado nos cálculos de biomassa, FCA e demais indicadores do sistema." },
];

function _faqItem(f, i) {
  return `<div class="faq-item" data-q="${f.q.toLowerCase()}">
    <button class="faq-pergunta" onclick="toggleFAQ(${i})">
      <span>${f.q}</span>
      <svg class="faq-seta" id="faq-seta-${i}" viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>
    </button>
    <div class="faq-resposta" id="faq-resp-${i}"><div class="faq-resposta-inner"><p>${f.a}</p></div></div>
  </div>`;
}

function abrirFAQ() {
  esconderMenu();
  const area = document.getElementById("area-gestao");
  area.innerHTML = `
    <h3 class="titulo-secao">Perguntas frequentes</h3>
    <div class="cfg-wrap">
      <div class="faq-busca">
        <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        <input type="text" id="faqBusca" placeholder="Buscar dúvidas..." oninput="filtrarFAQ(this.value)">
      </div>
      <div class="faq-lista" id="faq-lista">
        ${_FAQ.map((f, i) => _faqItem(f, i)).join("")}
        <p id="faq-vazio" class="faq-vazio" style="display:none">Nenhuma dúvida encontrada. Fale com o suporte.</p>
      </div>
      <button class="botao-voltar-form" style="margin-top:14px" onclick="abrirConfiguracoes()">Voltar</button>
    </div>
  `;
}

function toggleFAQ(i) {
  const resp = document.getElementById("faq-resp-" + i);
  const seta = document.getElementById("faq-seta-" + i);
  if (!resp) return;
  const aberto = resp.classList.toggle("aberto");
  if (seta) seta.classList.toggle("rot", aberto);
}

function filtrarFAQ(termo) {
  const t = (termo || "").trim().toLowerCase();
  let visiveis = 0;
  document.querySelectorAll("#faq-lista .faq-item").forEach(el => {
    const ok = !t || (el.dataset.q || "").includes(t);
    el.style.display = ok ? "" : "none";
    if (ok) visiveis++;
  });
  const vazio = document.getElementById("faq-vazio");
  if (vazio) vazio.style.display = visiveis === 0 ? "block" : "none";
}

// ─── Suporte ───────────────────────────────────────────────────────────────
function abrirSuporte() {
  esconderMenu();
  const wa = "5588992498067";
  const mail = "matheuswitalo86@gmail.com";
  const chev = `<svg class="cfg-item-chevron" viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>`;
  const txtProblema = encodeURIComponent("Olá! Quero reportar um problema no WA Aqua Gestão:");
  const txtSugestao = encodeURIComponent("Olá! Tenho uma sugestão para o WA Aqua Gestão:");
  const area = document.getElementById("area-gestao");
  area.innerHTML = `
    <h3 class="titulo-secao">Suporte</h3>
    <div class="cfg-wrap">
      <div class="cfg-hero">
        <div class="cfg-hero-ico"><svg viewBox="0 0 24 24"><path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/></svg></div>
        <h4>Como podemos ajudar?</h4>
        <p>Entre em contato pelos canais abaixo.</p>
      </div>
      <div class="cfg-lista">
        <a class="cfg-item" href="https://wa.me/${wa}" target="_blank" rel="noopener">
          <div class="cfg-item-ico">${_ICO.whatsapp}</div>
          <div class="cfg-item-texto"><span class="cfg-item-titulo">WhatsApp</span><span class="cfg-item-sub">(88) 99249-8067</span></div>
          ${chev}
        </a>
        <a class="cfg-item" href="mailto:${mail}">
          <div class="cfg-item-ico">${_ICO.mail}</div>
          <div class="cfg-item-texto"><span class="cfg-item-titulo">E-mail</span><span class="cfg-item-sub">${mail}</span></div>
          ${chev}
        </a>
        <a class="cfg-item" href="https://wa.me/${wa}?text=${txtProblema}" target="_blank" rel="noopener">
          <div class="cfg-item-ico cfg-item-ico-alerta">${_ICO.alerta}</div>
          <div class="cfg-item-texto"><span class="cfg-item-titulo">Reportar problema</span><span class="cfg-item-sub">Descreva o que aconteceu</span></div>
          ${chev}
        </a>
        <a class="cfg-item" href="https://wa.me/${wa}?text=${txtSugestao}" target="_blank" rel="noopener">
          <div class="cfg-item-ico">${_ICO.ideia}</div>
          <div class="cfg-item-texto"><span class="cfg-item-titulo">Enviar sugestão</span><span class="cfg-item-sub">Conte sua ideia para a gente</span></div>
          ${chev}
        </a>
      </div>
      <button class="botao-voltar-form" style="margin-top:14px" onclick="abrirConfiguracoes()">Voltar</button>
    </div>
  `;
}

async function pegarUsuarioLogado() {
  const {
    data: { user },
    error,
  } = await supabaseClient.auth.getUser();

  if (error || !user) {
    _toastErro("Sua sessão expirou. Faça login novamente.");
    return null;
  }

  return user;
}

function _erroCarregamento(msg) {
  const area = document.getElementById("area-gestao");
  if (!area) return;
  area.innerHTML = `
    <div class="resultado-box" style="text-align:center;padding:28px 16px">
      <p style="font-size:30px;margin:0 0 8px">⚠️</p>
      <p style="font-weight:600;color:#dc2626;margin:0 0 4px">${msg}</p>
      <p style="font-size:13px;color:#9ca3af;margin:0 0 16px">Verifique sua conexão e tente novamente.</p>
      <button class="botao-salvar" style="max-width:220px;margin:0 auto" onclick="location.reload()">Recarregar</button>
    </div>
  `;
}

function formatarNumeroBR(valor, casas = 0) {
  return valor.toLocaleString("pt-BR", {
    minimumFractionDigits: casas,
    maximumFractionDigits: casas,
  });
}

function fmtG(v) {
  return Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
}

// Interpreta um valor em reais digitado por brasileiro. Devolve null quando não
// dá para entender. Vírgula é SEMPRE decimal. O ponto é separador de milhar,
// exceto quando é o único ponto seguido de 1 ou 2 dígitos ("250.75", "1,5" →
// "1.5"): aí o usuário claramente quis decimal, porque o teclado ofereceu ponto.
// Sem essa exceção, "250.75" era lido como R$ 25.075,00 — erro de 100x que
// passava pela validação (número positivo) e ia para o banco em silêncio.
function _numeroMoedaBR(str) {
  if (str === null || str === undefined) return null;
  const limpo = String(str).trim().replace(/[^\d.,-]/g, "");
  if (!limpo) return null;
  let normalizado;
  if (limpo.includes(",")) {
    normalizado = limpo.replace(/\./g, "").replace(",", ".");
  } else {
    const partes = limpo.split(".");
    normalizado = (partes.length === 2 && partes[1].length >= 1 && partes[1].length <= 2)
      ? limpo                      // ponto decimal: 250.75 / 1.5
      : limpo.replace(/\./g, "");  // ponto de milhar: 1.000 / 1.234.567
  }
  const n = parseFloat(normalizado);
  return Number.isFinite(n) ? n : null;
}

// Lê um campo numérico aceitando vírgula OU ponto como decimal. Os campos eram
// type="number", e nesses o navegador DESCARTA a vírgula em silêncio: quem
// digitava "2,5" kg gravava 25 kg, e "0,5" ha virava 5 ha. Como o número saía
// positivo e válido, nenhuma validação pegava. Agora os campos são de texto com
// teclado numérico, e a leitura passa por aqui.
function parseDecimalBR(str) {
  const n = _numeroMoedaBR(str);
  return n === null ? NaN : n;
}

function parseMoedaBR(str) {
  if (!str) return 0;
  const n = _numeroMoedaBR(str);
  return n === null ? 0 : n;
}

// Tamanho do viveiro (ha) sempre como numero. O campo é de texto, e quem
// digitava "2,5" gravava a string "2,5" — que parseFloat lê como 2 e Number
// lê como NaN, estourando a produtividade (kg/ha) e o lucro/ha do relatório.
// Passar por aqui na hora de gravar E na hora de carregar conserta o que
// entra agora e cura o que já ficou torto no banco. Devolve null se vazio.
function _tamanhoHa(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = parseDecimalBR(v);
  return Number.isFinite(n) ? n : null;
}

// Mostra o tamanho (ha) no padrão brasileiro: 2,5 em vez de 2.5. Como agora
// guardamos numero, sem isto a tela exibiria ponto.
function _fmtHa(v) {
  const n = Number(v);
  if (v === null || v === undefined || v === "" || !Number.isFinite(n)) return "--";
  return n.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
}

function formatarMoedaBlur(input) {
  const v = input.value.trim();
  if (!v) return;
  const n = _numeroMoedaBR(v);
  if (n === null) { input.value = ""; return; }
  // Reescreve no formato pt-BR: o usuário vê a correção antes de salvar
  input.value = n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function _formatarMoedaInput(input) {
  const pos = input.selectionStart;
  const oldLen = input.value.length;
  let v = input.value.replace(/[^\d,]/g, "");
  const partes = v.split(",");
  if (partes.length > 2) v = partes[0] + "," + partes.slice(1).join("");
  const [intParte, decParte] = v.split(",");
  const intFmt = (intParte || "").replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  input.value = decParte !== undefined ? intFmt + "," + decParte : intFmt;
  const diff = input.value.length - oldLen;
  try { input.setSelectionRange(pos + diff, pos + diff); } catch(e) {}
}

function _attachFormatacao(input) {
  if (input._fmtAtached) return;
  input._fmtAtached = true;
  input.addEventListener("input", () => _formatarMoedaInput(input));
  input.addEventListener("blur", () => formatarMoedaBlur(input));
}

(function() {
  const observer = new MutationObserver(mutations => {
    mutations.forEach(m => {
      m.addedNodes.forEach(node => {
        if (node.nodeType !== 1) return;
        // Campos com .sem-mascara ficam de FORA da máscara de dinheiro: são
        // decimais pequenos (ex.: tamanho em ha) onde o ponto é decimal, não
        // separador de milhar. Sem isto, "0.1" perdia o ponto e virava 1.
        const seletor = 'input[type="text"][inputmode="decimal"]:not(.sem-mascara)';
        const inputs = node.querySelectorAll ? node.querySelectorAll(seletor) : [];
        inputs.forEach(_attachFormatacao);
        if (node.matches && node.matches(seletor)) _attachFormatacao(node);
      });
    });
  });
  document.addEventListener("DOMContentLoaded", () => {
    observer.observe(document.body, { childList: true, subtree: true });
  });
})();

function formatarData(data) {
  if (!data) return "";

  const partes = data.split("-");
  const ano = partes[0];
  const mes = partes[1];
  const dia = partes[2];

  return `${dia}/${mes}/${ano}`;
}

function formatarPopulacao(input) {
  let valor = input.value.replace(/\D/g, "");
  valor = Number(valor).toLocaleString("pt-BR");

  if (valor === "0") valor = "";

  input.value = valor;
}

// Converte "YYYY-MM-DD" (ou Date) para um Date à meia-noite LOCAL,
// evitando o deslocamento de fuso de new Date("YYYY-MM-DD") (que é UTC).
function _parseDataLocal(d) {
  if (d instanceof Date) return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const [ano, mes, dia] = String(d).split("T")[0].split("-").map(Number);
  return new Date(ano, (mes || 1) - 1, dia || 1);
}

// Valida se a data de um lancamento cabe no periodo do ciclo: nao pode ser
// antes do inicio (preparacao/povoamento) nem no futuro. Pura -> tem teste.
// Devolve "" (ok), "vazia", "futuro" ou "antes".
function _checarDataCiclo(dataYmd, iniYmd, hojeYmd) {
  if (!dataYmd) return "vazia";
  if (dataYmd > hojeYmd) return "futuro";
  if (iniYmd && dataYmd < iniYmd) return "antes";
  return "";
}

// Mensagem pronta para a data de um lancamento (ou "" se estiver ok).
//
// exigePovoamento: para o que só existe COM CAMARÃO no viveiro — ração,
// biometria e despesca. O piso vira a data de POVOAMENTO, não o início do
// ciclo. Eles não são a mesma coisa quando há fase de preparação: o ciclo
// começa na preparação, quando o viveiro ainda está vazio, e usar esse piso
// deixava lançar ração em dia sem camarão nenhum para comer.
//
// Custo continua medido pelo início do ciclo — preparar viveiro gasta
// dinheiro de verdade antes de povoar.
function _erroDataCiclo(viveiro, dataYmd, exigePovoamento) {
  if (exigePovoamento && viveiro && !viveiro.dataPovoamento) {
    return "Este viveiro ainda não foi povoado. Informe o povoamento antes de lançar.";
  }
  const ini = exigePovoamento
    ? ((viveiro && viveiro.dataPovoamento) || "")
    : ((viveiro && (viveiro.dataPreparacao || viveiro.dataPovoamento)) || "");
  const r = _checarDataCiclo(dataYmd, ini, _hojeLocal());
  if (r === "vazia") return "Informe a data.";
  if (r === "futuro") return "A data não pode ser no futuro.";
  if (r === "antes") {
    return exigePovoamento
      ? `A data não pode ser anterior ao povoamento (${formatarData(ini)}).`
      : `A data não pode ser anterior ao início do ciclo (${formatarData(ini)}).`;
  }
  return "";
}

function calcularDiasCultivo(dataPovoamento, dataFinal = new Date()) {
  if (!dataPovoamento) return 0;

  const inicio = _parseDataLocal(dataPovoamento);
  const fim = _parseDataLocal(dataFinal);

  const diferenca = fim - inicio;
  const dias = Math.round(diferenca / 86400000) + 1;

  return dias > 0 ? dias : 0;
}

// ═══ FUNÇÕES UTILITÁRIAS COMPARTILHADAS ═══════════════════════════════════════

// Escapa texto para dentro de um atributo HTML de aspas duplas (value="...").
// Sem isso, um nome como Fazenda "Boa Vista" fecha o atributo antes da hora: o
// campo abre truncado em Fazenda e, ao salvar por cima, o resto é perdido.
function _attr(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/"/g, "&quot;");
}

// Formata um Date como "AAAA-MM-DD" no fuso LOCAL do aparelho.
// Não use toISOString() para isso: ela converte para UTC, e às 21h de Brasília
// já é o dia seguinte lá — o lançamento cairia na data errada.
function _dataLocalISO(d) {
  const dt = (d instanceof Date) ? d : new Date(d);
  if (isNaN(dt.getTime())) return "";
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

// "Hoje" na data local — padrão dos formulários e fim das janelas de cálculo.
function _hojeLocal() {
  return _dataLocalISO(new Date());
}

function _compararViveirosPorNome(a, b) {
  const numA = parseInt(a.nome.replace(/\D/g, "")) || 0;
  const numB = parseInt(b.nome.replace(/\D/g, "")) || 0;
  return numA - numB || a.nome.localeCompare(b.nome, "pt-BR");
}

function toggleSenha(inputId, botao) {
  const input = document.getElementById(inputId);
  const svgOlho = `<svg viewBox="0 0 24 24" style="width:18px;height:18px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>`;
  const svgOlhoFechado = `<svg viewBox="0 0 24 24" style="width:18px;height:18px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>`;
  if (input.type === "password") {
    input.type = "text";
    botao.innerHTML = svgOlhoFechado;
  } else {
    input.type = "password";
    botao.innerHTML = svgOlho;
  }
}

function abreviarViveiro(nome) {
  const numero = nome.replace(/\D/g, "");
  const letra = nome.trim()[0].toUpperCase();
  return _esc(numero ? `${letra}${numero}` : nome);
}

function limparAreaGestao() {
  const area = document.getElementById("area-gestao");
  area.innerHTML = "";
}

function posicaoNaLista(index) {
  const ordenados = [...viveiros].sort(_compararViveirosPorNome);
  return Math.max(0, ordenados.findIndex(v => v.id === viveiros[index].id));
}

/*
 * Mostra ou esconde a tela inicial do celular.
 *
 * São dois elementos, de propósito: #home-mobile é a casa do celular, e
 * #menuGestao é a MESMA lista que no computador vira a barra lateral de 220px
 * (ver 90-desktop.css). Por isso o celular esconde o menu e mostra a home, e o
 * computador faz o contrário. Um helper só, para os três pontos que
 * alternavam isso não saírem de sincronia.
 */
function _mostrarHomeCelular(mostrar) {
  const menu = document.getElementById("menuGestao");
  const home = document.getElementById("home-mobile");
  const desktop = window.innerWidth >= 900;
  if (menu) menu.style.display = mostrar && desktop ? "grid" : (mostrar ? "none" : "none");
  if (home) home.classList.toggle("ativo", !!mostrar && !desktop);
  if (mostrar && !desktop) _painelFazenda();
  _fitaPrecosNaInicial();
}

/*
 * A faixa de preços só existe na tela inicial. Lá dentro — lançando ração,
 * olhando custo, fechando ciclo — ela é barulho: o produtor está num número
 * só e tem uma tira de outros vinte passando em cima.
 *
 * O estado é DERIVADO de quem já manda na tela inicial (#home-mobile.ativo no
 * celular, #menuGestao em grade no desktop), em vez de uma variável à parte.
 * Variável à parte são dezenas de telas para lembrar de avisar, e a que
 * esquecesse deixaria a faixa presa onde não devia — calado, como sempre.
 */
/*
 * A regra, separada do DOM para ter teste. Errei ela duas vezes montando:
 *
 *  1. A tela inicial NÃO é a mesma nos dois tamanhos. No celular é o painel
 *     "Sua fazenda hoje"; no desktop esse painel não existe e quem abre o app
 *     é a lista de viveiros — que no celular é tela de dentro.
 *  2. Quem está saindo tem de avisar, em vez de a conta descobrir sozinha: o
 *     esconderMenu() roda ANTES de a tela nova ser desenhada, então naquele
 *     instante a área ainda mostra a tela anterior.
 *
 * Os dois erros deixavam a faixa acesa onde não devia, sem derrubar nada.
 */
function _fitaNaInicial(larguraPx, homeAtivo, listaNaArea, saindo) {
  if (saindo) return false;
  return larguraPx >= 900 ? !!listaNaArea : !!homeAtivo;
}

function _fitaPrecosNaInicial(saindoDaInicial) {
  const alvo = document.getElementById("fita-precos");
  if (!alvo) return;
  // O #menuGestao não serve de pista: no desktop o CSS o deixa visível o tempo
  // todo, inclusive lá dentro — conferi no navegador.
  const naInicial = _fitaNaInicial(
    window.innerWidth,
    document.getElementById("home-mobile")?.classList.contains("ativo"),
    document.querySelector("#area-gestao > .sv-topo"),
    saindoDaInicial);
  alvo.classList.toggle("fp-fora", !naInicial);
}

/*
 * Painel "Sua fazenda hoje", na tela inicial do celular.
 *
 * SOMA, não lista: são sempre quatro números, tenha o produtor 3 viveiros ou
 * 30. Uma versão anterior listava viveiro por viveiro e ficava impraticável
 * em fazenda grande.
 *
 * Os números saem das MESMAS funções que as telas de dentro usam
 * (_calcularBiomassa, _consumoUltimoDia, _custosCicloAtivo). Se divergissem, a
 * tela inicial e a do viveiro mostrariam contas diferentes para o mesmo
 * cultivo, e o produtor não saberia em qual acreditar.
 *
 * O cálculo é separado do desenho (_resumoFazenda) porque número errado aqui
 * ninguém desconfia — e separado dá para testar.
 */
function _resumoFazenda(lista, hojeYmd) {
  const r = { emCultivo: 0, semRacao: 0, biomassa: 0, investido: 0, pesoMedio: 0,
              lucroAno: 0, ciclosAno: 0,
              // Contados à parte, de propósito: `emCultivo` quer dizer POVOADO,
              // e há teste que fixa isso. Viveiro em preparo entra aqui.
              emPreparo: 0, semCiclo: 0, preparos: [], investidoPreparo: 0 };
  let pesoPonderado = 0;
  (lista || []).forEach((v) => {
    if (!v) return;
    if (!v.dataPovoamento) {
      /* Antes a função simplesmente ignorava quem não está povoado, e o painel
         da tela inicial sumia inteiro quando a fazenda estava toda em preparo:
         sem data, sem temperatura, sem lua — justamente nos dias em que o
         produtor mais olha o tempo para decidir quando povoar. */
      if (v.dataPreparacao) {
        r.emPreparo++;
        r.preparos.push({
          nome: v.nome || "Viveiro",
          dias: calcularDiasCultivo(v.dataPreparacao, hojeYmd),
        });
        r.investidoPreparo += _custosCicloAtivo(v, v.cicloId, v.dataPreparacao, hojeYmd).total;
      } else {
        r.semCiclo++;
      }
      return;
    }
    r.emCultivo++;
    if (!(v.racoes || []).some(x => String(x.data).substring(0, 10) === hojeYmd)) r.semRacao++;

    const bios = (v.biometrias || []).slice()
      .sort((a, b) => String(a.data).localeCompare(String(b.data)));
    const ultBio = bios.length ? Number(bios[bios.length - 1].gramatura) : 0;
    const racoes = (v.racoes || []).slice()
      .sort((a, b) => String(a.data).localeCompare(String(b.data)));
    const consumo = _consumoUltimoDia(racoes);
    if (ultBio > 0 && consumo && consumo.total > 0 && Number(v.totalPovoado) > 0) {
      const b = _calcularBiomassa(Number(v.totalPovoado), consumo.total, ultBio);
      if (b && b.biomassa > 0) { r.biomassa += b.biomassa; pesoPonderado += ultBio * b.biomassa; }
    }
    // Pelo ciclo aberto, com a mesma função do card "Custo parcial".
    const cc = _custosCicloAtivo(v, v.cicloId, v.dataPreparacao || v.dataPovoamento, hojeYmd);
    r.investido += cc.total;
  });
  // Média PONDERADA pela biomassa: na simples, um viveirinho pequeno puxava o
  // número da fazenda inteira.
  r.pesoMedio = r.biomassa > 0 ? pesoPonderado / r.biomassa : 0;
  // O que está em preparo há mais tempo primeiro: é o que povoa antes.
  r.preparos.sort((a, b) => b.dias - a.dias);

  // Lucro do ano: só ciclos ENCERRADOS neste ano. Cultivo em andamento ainda
  // não vendeu, e contar estimativa como lucro realizado seria mentir para
  // quem decide com base nesse número.
  const ano = _lucroDoAno(lista, String(hojeYmd || "").substring(0, 4));
  r.lucroAno = ano.total;
  r.ciclosAno = ano.ciclos;
  return r;
}

// "R$ 22,5 mil" em vez de "R$ 22.481,00". Nasceu dentro do painel da tela
// inicial; saiu de lá quando a lista de viveiros passou a mostrar o mesmo
// número — duas cópias da mesma regra é como "22,5 mil" numa tela vira
// "22.481" na outra.
function _reaisCurto(n) {
  return n >= 1000
    ? "R$ " + formatarNumeroBR(n / 1000, 1) + " mil"
    : "R$ " + formatarNumeroBR(n, 0);
}

/* ───────────────────────────────────────────────────────────────────────────
   OS CARTÕES QUE RODAM NO PAINEL

   O lugar do "Lucro 2026" passou a receber vários números, um por vez, e a
   pessoa troca tocando. A ideia é do dono: aquele espaço mostrava um dado só,
   e a fazenda tem meia dúzia de perguntas que cabem ali.

   DUAS REGRAS GOVERNAM A LISTA, e as duas existem pra não transformar pouco
   dado em conclusão:

   1. Cartão sem base suficiente NÃO ENTRA no rodízio. "Laboratório mais
      lucrativo" com dois ciclos de laboratórios diferentes é cara ou coroa
      vestida de conclusão — alguém troca de fornecedor por causa disso. Cada
      cartão diz abaixo de quantos ciclos ele se cala.

   2. Quem entra DIZ DE ONDE VEIO ("de 7 ciclos", "de 3 ciclos este ano"), em
      letra miúda. Quem lê decide quanto confiar.

   Toque pra trocar, e não troca sozinho no tempo: número que muda enquanto a
   pessoa lê é a forma mais rápida de ela desistir de ler.
   ─────────────────────────────────────────────────────────────────────────── */

// Todos os ciclos encerrados da fazenda, com o viveiro de origem junto.
function _ciclosEncerrados(lista, ano) {
  const out = [];
  for (const v of (lista || [])) {
    for (const c of (v?.ciclosFinalizados || [])) {
      if (ano && String(c?.dataEncerramento || "").substring(0, 4) !== String(ano)) continue;
      out.push({ v, c });
    }
  }
  return out;
}

function _insightsFazenda(lista, hojeYmd, resumo) {
  const ano = String(hojeYmd).substring(0, 4);
  const doAno = _ciclosEncerrados(lista, ano);
  const todos = _ciclosEncerrados(lista, null);
  const cards = [];

  // 1. LUCRO DO ANO — o que já estava ali.
  cards.push({
    rotulo: `Lucro ${ano}`,
    valor: resumo.ciclosAno > 0 ? _reaisCurto(resumo.lucroAno) : "—",
    nota: resumo.ciclosAno > 0 ? `de ${resumo.ciclosAno} ciclo${resumo.ciclosAno !== 1 ? "s" : ""}` : "nenhum ciclo fechado",
    destaque: true,
    // Único cartão que entra mesmo sem base — ele É o lugar do número, e some
    // dali deixaria buraco no painel de quem está cultivando. Marcado para
    // quem desenha poder decidir: no painel de preparo ele sai, porque lá o
    // buraco não é buraco, é espaço que a lista de preparo ocupa.
    vazio: !(resumo.ciclosAno > 0),
  });

  // 2. ÚLTIMA BIOMETRIA — um viveiro diferente a cada volta dos indicadores.
  const emCultivo = (lista || []).filter(v =>
    v && v.dataPovoamento && !v.semHistorico && !_viveiroPausadoHoje(v));
  if (emCultivo.length) {
    const v = emCultivo[_insightVolta % emCultivo.length];
    const bio = (v.biometrias || [])
      .filter(b => b.data && String(b.data).substring(0, 10) >= String(v.dataPovoamento).substring(0, 10) &&
        String(b.data).substring(0, 10) <= hojeYmd && Number(b.gramatura) > 0)
      .slice().sort((a, b) => String(b.data).localeCompare(String(a.data)))[0];
    cards.push({
      rotulo: "Última biometria",
      valor: bio ? `${formatarNumeroBR(Number(bio.gramatura), 1)}<i>g</i>` : "Sem registro",
      nota: bio ? `${v.nome} · ${formatarData(bio.data)}` : v.nome,
    });
  }

  // 3. LABORATÓRIO MAIS LUCRATIVO — precisa de base: 3 ciclos e 2 laboratórios.
  const porLab = new Map();
  for (const { v, c } of todos) {
    const lab = String(c.laboratorio || "").trim();
    if (!lab) continue;
    const r = _lucroDoCiclo(v, c);
    if (r.lucro === null) continue;
    const at = porLab.get(lab) || { lucro: 0, n: 0 };
    at.lucro += r.lucro; at.n++;
    porLab.set(lab, at);
  }
  const labs = [...porLab.entries()].map(([lab, x]) => ({ lab, media: x.lucro / x.n, n: x.n }));
  const nCiclosComLab = labs.reduce((s, x) => s + x.n, 0);
  if (labs.length >= 2 && nCiclosComLab >= 3) {
    labs.sort((a, b) => b.media - a.media);
    cards.push({
      // "Melhor lab." e não "Melhor laboratório": o rótulo inteiro quebra em
      // duas linhas na coluna de 145px e faz o painel crescer 12px só nesse
      // cartão. A alternativa era reservar duas linhas de rótulo em TODOS,
      // o que engordaria os seis por causa de um.
      rotulo: "Melhor lab.",
      valor: labs[0].lab,
      // Sem o lucro médio: o dono pediu o nome do laboratório e mais nada,
      // pra o cartão não crescer. A base continua, que é o que importa.
      nota: `de ${nCiclosComLab} ciclos`,
    });
  }

  // 4. MELHOR FCA DO ANO — quanto menor, melhor.
  const comFca = doAno.filter(({ c }) => Number(c.fca) > 0);
  if (comFca.length) {
    const melhor = comFca.reduce((a, b) => (Number(a.c.fca) <= Number(b.c.fca) ? a : b));
    cards.push({
      rotulo: `Melhor FCA ${ano}`,
      valor: formatarNumeroBR(Number(melhor.c.fca), 2),
      nota: `${melhor.c.nomeViveiro || melhor.v.nome} · de ${comFca.length} ciclo${comFca.length !== 1 ? "s" : ""}`,
    });
  }

  // 5. PRODUÇÃO DO ANO — quilo pesado, sem nada de contábil.
  const kg = doAno.reduce((s, { c }) => s + (Number(c.producaoTotal) || 0), 0);
  if (kg > 0) {
    cards.push({
      rotulo: `Produção ${ano}`,
      valor: kg >= 1000 ? `${formatarNumeroBR(kg / 1000, 1)}<i>t</i>` : `${formatarNumeroBR(kg, 0)}<i>kg</i>`,
      nota: `de ${doAno.length} ciclo${doAno.length !== 1 ? "s" : ""}`,
    });
  }

  // 6. MELHOR CICLO DO ANO — com UM ciclo só, "melhor" não quer dizer nada.
  const comLucro = doAno.map(({ v, c }) => ({ v, c, l: _lucroDoCiclo(v, c).lucro }))
                        .filter(x => x.l !== null);
  if (comLucro.length >= 2) {
    const top = comLucro.reduce((a, b) => (a.l >= b.l ? a : b));
    cards.push({
      rotulo: `Melhor ciclo ${ano}`,
      valor: _reaisCurto(top.l),
      nota: `${top.c.nomeViveiro || top.v.nome} · de ${comLucro.length} ciclos`,
      destaque: true,
    });
  }

  return cards;
}

// Qual cartão está à mostra. Em módulo, e não no elemento: o painel se redesenha
// sozinho (voltar pra tela inicial, lançar ração) e perder o cartão escolhido a
// cada redesenho faria o toque parecer que não funcionou.
let _insightAtual = 0;
let _insightVolta = 0;
let _insightTimer = null;

/* A tira do ambiente, no alto do painel: o tempo de um lado, a lua do outro.
   Os dois à vista, parados. Alternavam antes, e alternar cobra espera — até
   seis segundos para ver a outra metade — num lugar onde a pessoa só passa o
   olho. Movimento na tela inicial cobra atenção que ninguém ofereceu.

   A lua está SEMPRE aqui, porque é conta e não depende de nada. O tempo entra
   quando chega; não chegando, a lua ocupa a linha inteira e não sobra buraco.

   NA LUA VAI A CONTAGEM, NÃO O NOME DA FASE. Dois motivos, e o segundo foi
   medido: o emoji já É o estágio (🌓 diz quarto crescente sem gastar letra, e
   escrever o nome ao lado é dizer a mesma coisa duas vezes); e dividindo a
   linha com o tempo, "Quarto crescente" não cabe no celular — vira "Quarto
   cresce…", e "Minguante côncava" corta igual. A contagem cabe inteira e é
   ela que vira decisão: prazo até a muda, não estado. O nome por extenso
   está a um toque, na tela de detalhe. */
function _ambienteCards(ms) {
  const cards = [];
  if (_clima) {
    cards.push({ emoji: _clima.emoji, titulo: `${_clima.temp}°C`, sub: _clima.descricao });
  }
  const f = _luaFase(ms);
  const dC = _luaDiasAte(ms, true), dN = _luaDiasAte(ms, false);
  // Mostra a que vier primeiro: é a próxima que muda alguma coisa no viveiro.
  const perto = dC <= dN ? { q: dC, nome: "cheia" } : { q: dN, nome: "nova" };
  cards.push({
    emoji: f.emoji,
    titulo: perto.q === 0 ? `${perto.nome} hoje`
          : perto.q === 1 ? `${perto.nome} amanhã`
          : `${perto.nome} em ${perto.q}d`,
    sub: "",
  });
  return cards;
}

function _insightPararAuto() {
  clearTimeout(_insightTimer);
  _insightTimer = null;
}

function _insightAgendarAuto() {
  _insightPararAuto();
  const home = document.getElementById("home-mobile");
  if (!home?.classList.contains("ativo") ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  _insightTimer = setTimeout(() => {
    _insightTimer = null;
    const botao = document.querySelector("#painel-fazenda .hm-heroi-btn");
    if (!home.classList.contains("ativo") || !botao) return;
    // Não troca enquanto a aba está oculta ou a pessoa interage com o indicador.
    if (document.hidden || (botao.matches(":focus-visible, :active") ||
        (window.matchMedia("(hover: hover)").matches && botao.matches(":hover")))) {
      _insightAgendarAuto();
      return;
    }
    _insightTrocar();
  }, 3000);
}

function _insightTrocar() {
  const hoje = _hojeLocal();
  const r = _resumoFazenda(viveiros, hoje);
  // Conta os MESMOS cartões que estão na tela: o painel de preparo esconde o
  // cartão sem base, e contar todos faria um toque em cada volta não mudar
  // nada — que a pessoa lê como botão quebrado.
  const lista = _insightsFazenda(viveiros, hoje, r);
  const n = (r.emCultivo === 0 ? lista.filter(c => !c.vazio) : lista).length;
  if (n <= 1) { _insightPararAuto(); return; }
  _insightAtual = (Math.min(_insightAtual, n - 1) + 1) % n;
  if (_insightAtual === 0) _insightVolta++;
  _painelFazenda();
}

function _painelFazenda() {
  _insightPararAuto();
  const alvo = document.getElementById("painel-fazenda");
  if (!alvo) return;
  const hoje = _hojeLocal();
  const r = _resumoFazenda(viveiros, hoje);

  /* O painel só desaparece para quem ainda NÃO TEM VIVEIRO NENHUM: aí ele seria
     uma caixa de zeros na tela de quem acabou de entrar, que foi o motivo de a
     trava existir.

     A trava era `r.emCultivo === 0`, e isso é outra coisa: a fazenda que tem
     viveiro em preparo, ou entre ciclos, perdia o painel inteiro — data, tempo
     e lua junto. Justamente nos dias de decidir quando povoar, que é quando se
     olha o tempo. Agora essa fazenda recebe o painel no estado em que ela está,
     em vez de tela vazia. */
  if (!(viveiros || []).length) { alvo.innerHTML = ""; return; }

  // A lista muda de tamanho conforme a fazenda ganha histórico, então o índice
  // guardado pode apontar pra um cartão que não existe mais.
  const cards = _insightsFazenda(viveiros, hoje, r);
  const idx = Math.max(0, Math.min(_insightAtual, cards.length - 1));
  const card = cards[idx];

  const amb = _ambienteCards(Date.now());

  // Topo e tira do ambiente são os mesmos nos dois estados: é o que o produtor
  // vem buscar na tela inicial, tenha ele cultivo em andamento ou não.
  const _topo = `
      <div class="hm-painel-topo">
        <span class="hm-painel-titulo">Sua fazenda hoje</span>
        <span class="hm-painel-data">${formatarData(hoje)}</span>
      </div>
      <div class="hm-amb">${amb.map(c => `
        <button class="hm-amb-item" onclick="mostrarClimaLua()" aria-label="Ver o tempo e a lua">
          <span class="hm-amb-ico">${c.emoji}</span>
          <span class="hm-amb-txt"><b>${_esc(c.titulo)}</b>${c.sub ? `<small>${_esc(c.sub)}</small>` : ""}</span>
        </button>`).join("")}</div>`;

  const _botaoInsight = (lista, i) => {
    const c = lista[i];
    if (!c) return "";
    return `
        <button class="hm-heroi hm-heroi-lucro hm-heroi-btn" onclick="_insightTrocar()"
                ${lista.length > 1 ? `aria-label="Tocar para ver outro número"` : ""}>
          <small>${c.rotulo}</small>
          <b${c.destaque ? "" : ' class="hm-heroi-neutro"'}>${c.valor}</b>
          ${c.nota ? `<em>${_esc(c.nota)}</em>` : ""}
          ${lista.length > 1 ? `<span class="hm-bolinhas">${lista.map((_, k) =>
            `<i class="${k === i ? "ativa" : ""}"></i>`).join("")}</span>` : ""}
        </button>`;
  };
  const _cartaoInsight = _botaoInsight(cards, idx);

  /* ── Fazenda sem nenhum viveiro povoado ──────────────────────────────────
     Biomassa, peso médio e FCA aqui seriam zeros, e zero com cara de número é
     pior que não mostrar: o produtor lê "0 kg" e fica sem saber se é a conta
     ou a realidade. Então o lugar deles recebe o que de fato está acontecendo
     — quantos viveiros em preparo e há quantos dias — e o cartão de histórico
     continua do lado, porque quem está entre ciclos tem histórico para ver.

     Quem NÃO tem histórico não recebe cartão nenhum: um "Lucro 2026 —" com
     "nenhum ciclo fechado" é um quarto do painel dizendo que não tem o que
     dizer, e traço verde parece defeito. No painel de cultivo esse cartão
     fica, porque lá ele é o lugar do número e tirá-lo abriria buraco; aqui o
     espaço tem dono, que é a lista do preparo. */
  if (r.emCultivo === 0) {
    const emEspera = r.emPreparo > 0;
    const comBase = cards.filter(c => !c.vazio);
    const iBase = Math.max(0, Math.min(_insightAtual, comBase.length - 1));
    const cartao = _botaoInsight(comBase, iBase);
    const lista = r.preparos.slice(0, 3).map(p =>
      `<span><b>${_esc(p.nome)}</b> &middot; ${p.dias > 0 ? `${p.dias} dia${p.dias !== 1 ? "s" : ""} em preparo` : "preparo iniciado hoje"}</span>`).join("");
    const resto = r.preparos.length - 3;
    alvo.innerHTML = `
    <div class="hm-painel">
      ${_topo}
      <div class="hm-herois${cartao ? "" : " hm-herois-um"}">
        <div class="hm-heroi">
          <small>${emEspera ? "Em preparo" : "Viveiros"}</small>
          <b>${emEspera ? r.emPreparo : r.semCiclo}<i>viv.</i></b>
        </div>
        ${cartao}
      </div>
      <div class="hm-preparo">
        ${emEspera
          ? lista + (resto > 0 ? `<span>e mais ${resto}</span>` : "") +
            (r.investidoPreparo > 0 ? `<span class="hm-preparo-inv">Investido no preparo <b>${_reaisCurto(r.investidoPreparo)}</b></span>` : "")
          : `<span>Nenhum ciclo iniciado. Comece pela preparação do viveiro.</span>`}
      </div>
    </div>`;
    if (comBase.length > 1) _insightAgendarAuto();
    return;
  }

  alvo.innerHTML = `
    <div class="hm-painel">
      ${_topo}
      <div class="hm-herois">
        <div class="hm-heroi">
          <small>Biomassa estimada</small>
          <b>${formatarNumeroBR(r.biomassa, 0)}<i>kg</i></b>
        </div>
        ${_cartaoInsight}
      </div>
      <div class="hm-risco"></div>
      <div class="hm-nums">
        <div class="hm-num"><small>Em cultivo</small><b>${r.emCultivo}<i>viv.</i></b></div>
        <div class="hm-num"><small>Peso médio</small><b>${formatarNumeroBR(r.pesoMedio, 1)}<i>g</i></b></div>
        <div class="hm-num"><small>Investido</small><b>${_reaisCurto(r.investido)}</b></div>
      </div>
      ${r.semRacao > 0 ? `<div class="hm-alerta">
        <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
        ${r.semRacao} viveiro${r.semRacao !== 1 ? "s" : ""} sem ração lançada hoje
      </div>` : ""}
    </div>`;
  if (cards.length > 1) _insightAgendarAuto();
}

function esconderMenu() {
  _insightPararAuto();
  document.getElementById("menuGestao").style.display = "none";
  document.getElementById("home-mobile")?.classList.remove("ativo");
  _fitaPrecosNaInicial(true);
  _armarVoltarNavegador();
  _toggleVoltarTopo(true);
}

// Mostra/esconde a setinha de voltar no topo (útil no iPhone em modo app,
// onde não há botão/gesto de voltar do sistema).
function _toggleVoltarTopo(mostrar) {
  const b = document.getElementById("btn-voltar-topo");
  if (b) b.style.display = mostrar ? "flex" : "none";
}

// Volta UMA tela (mesma ação do "Voltar" do celular). Usado pela setinha do topo.
function irParaTelaAnterior() {
  const btn = _voltarBotaoVisivel();
  if (!btn) { voltarMenuGestao(); return; }
  // Se há proteção de histórico armada, usa history.back() para manter tudo
  // sincronizado (dispara o mesmo fluxo do voltar do celular); senão, clica direto.
  if (history.state && history.state.wa) history.back();
  else btn.click();
}

// ── Botão "voltar" do celular (Android) / gesto de voltar do navegador ──
// Em vez de sair do app, aciona o mesmo "Voltar" da tela atual. Só sai quando
// estiver na raiz (menu principal). Reaproveita os botões .botao-voltar já
// existentes, então o comportamento fica idêntico ao toque manual.
function _armarVoltarNavegador() {
  try {
    if (!history.state || !history.state.wa) history.pushState({ wa: true }, "");
  } catch (e) { /* ambientes sem history */ }
}

function _voltarBotaoVisivel() {
  const area = document.getElementById("area-gestao");
  if (!area) return null;
  const botoes = area.querySelectorAll(".botao-voltar-form, .botao-voltar");
  // Último botão visível (o "Voltar" costuma ficar no rodapé da tela).
  for (let i = botoes.length - 1; i >= 0; i--) {
    if (botoes[i].offsetParent !== null && !botoes[i].disabled) return botoes[i];
  }
  return null;
}

function voltarMenuGestao() {
  if (window.innerWidth >= 900) {
    mostrarListaViveiros();
    return;
  }
  _mostrarHomeCelular(true);
  limparAreaGestao();
  verificarBoletosVencendo();
  verificarVencimentoPlano();
  _mostrarBannerLeitura();
  _toggleVoltarTopo(false);
}

// ═══ VIVEIROS ═════════════════════════════════════════════════════════════════

function mostrarCadastroViveiro() {
  esconderMenu();
  const area = document.getElementById("area-gestao");

  area.innerHTML = `
    <div class="form-lancamento cad-viveiro">
      <div class="cadv-cab">
        <h2>Cadastrar viveiro</h2>
        <p>Em que pé ele está hoje?</p>
      </div>
      <div class="form-corpo">
        <div class="campo-form">
          <div class="campo-label">
            <img class="campo-arte" src="/app/assets/viveiro.webp?v=20261115l" alt="" width="26" height="26">
            <label>Nome do viveiro</label>
          </div>
          <input type="text" id="nomeViveiro" placeholder="Ex: Viveiro 1">
        </div>

        <div class="cad-modo-toggle cad-modo-3">
          <button type="button" class="cad-modo-btn ativo" id="cadBtnPrep" onclick="_cadModo('prep')">Preparação</button>
          <button type="button" class="cad-modo-btn" id="cadBtnCultivo" onclick="_cadModo('cultivo')">Em cultivo</button>
          <button type="button" class="cad-modo-btn" id="cadBtnEspera" onclick="_cadModo('espera')">Esperando<br>despesca</button>
        </div>
        <input type="hidden" id="cadModo" value="prep">

        <div id="cad-prep">
          <div class="campo-form">
            <div class="campo-label">
              ${_iconeAqua("dias", "campo-icone-aqua")}
              <label>Início da preparação</label>
            </div>
            <input type="date" id="dataPreparacao" value="${_hojeLocal()}">
          </div>
        </div>

        <div id="cad-cultivo" style="display:none">
          <div class="campo-form">
            <div class="campo-label">
              ${_iconeAqua("dias", "campo-icone-aqua")}
              <label>Data de povoamento</label>
            </div>
            <input type="date" id="dataPovoamento">
          </div>
          <div class="campo-form">
            <div class="campo-label">
              ${_iconeAqua("povoamento", "campo-icone-aqua")}
            <label>Total povoado</label>
            </div>
            <input type="text" id="totalPovoadoGestao" placeholder="Ex: 250.000" oninput="formatarPopulacao(this)">
          </div>
          <div class="campo-form">
            <div class="campo-label">
              ${_iconeAqua("laboratorio", "campo-icone-aqua")}
            <label>Laboratório (fornecedor de pós-larva)</label>
            </div>
            <input type="text" id="laboratorio" placeholder="Ex: Aquatec">
          </div>
        </div>

        <div id="cad-espera" style="display:none">
          <p class="cad-espera-nota">
            <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><line x1="12" y1="11" x2="12" y2="16"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>
            <span>Para o que <b>já estava povoado</b> antes do WA Aqua. Ele divide o custo fixo, mas não vai ter ração nem biometria — o acompanhamento completo começa no próximo ciclo.</span>
          </p>
          <div class="campo-form">
            <div class="campo-label">
              ${_iconeAqua("dias", "campo-icone-aqua")}
              <label>Povoado desde (aproximado)</label>
            </div>
            <input type="date" id="dataEspera" value="${_hojeLocal()}">
            <p class="rc-print-dica">É a partir desta data que ele passa a dividir o custo fixo. Na dúvida, deixe hoje: aí ele divide daqui pra frente.</p>
          </div>
        </div>

        <div class="campo-form">
          <div class="campo-label">
            ${_iconeAqua("area", "campo-icone-aqua")}
            <label>Tamanho do viveiro</label>
          </div>
          <div class="campo-input-unidade">
            <input type="text" inputmode="decimal" class="sem-mascara" id="tamanhoViveiro" placeholder="Ex: 0,5">
            <span class="campo-unidade">ha</span>
          </div>
        </div>

        <div id="msg-viveiro-erro" style="display:none;color:#ef4444;font-size:13px;margin:4px 0 8px;text-align:center;font-weight:500"></div>
        <button id="btnSalvarViveiro" class="botao-salvar" onclick="salvarViveiro()">
          <svg viewBox="0 0 24 24" style="width:18px;height:18px;stroke:white;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>
          Salvar viveiro
        </button>
        <div class="separador-ou"><span>ou</span></div>
        <button class="botao-voltar-form" onclick="voltarMenuGestao()">Voltar</button>
      </div>
    </div>
  `;
}

function _cadModo(modo) {
  document.getElementById("cadModo").value = modo;
  for (const [m, btn, bloco] of [["prep", "cadBtnPrep", "cad-prep"],
                                 ["cultivo", "cadBtnCultivo", "cad-cultivo"],
                                 ["espera", "cadBtnEspera", "cad-espera"]]) {
    document.getElementById(btn).classList.toggle("ativo", modo === m);
    document.getElementById(bloco).style.display = modo === m ? "block" : "none";
  }
}

async function salvarViveiro() {
  const botao = document.getElementById("btnSalvarViveiro");
  if (botao && botao.disabled) return; // trava contra duplo toque
  if (_bloqueioEdicao()) return;

  // Gate de criação: respeita o limite de viveiros do plano.
  const limite = _planoLimiteEfetivo();
  if (viveiros.length >= limite) {
    _toastErro(limite <= 1
      ? "O plano grátis permite 1 viveiro. Assine um plano em \"Meu plano\" para cadastrar mais."
      : `Seu plano permite ${limite} viveiros. Faça upgrade em \"Meu plano\" para cadastrar mais.`);
    return;
  }

  const nome = document.getElementById("nomeViveiro").value.trim();
  const modo = document.getElementById("cadModo")?.value || "cultivo";
  const tamanho = _tamanhoHa(document.getElementById("tamanhoViveiro").value);
  const erroViveiro = document.getElementById("msg-viveiro-erro");
  const mostrarErroViveiro = (msg) => { if (erroViveiro) { erroViveiro.textContent = msg; erroViveiro.style.display = "block"; } };
  if (erroViveiro) erroViveiro.style.display = "none";

  if (!nome || !tamanho) { mostrarErroViveiro("Informe o nome e o tamanho do viveiro."); return; }

  // Trava: não permite dois viveiros com o mesmo nome
  const nomeNorm = nome.trim().toLowerCase();
  if (viveiros.some(v => (v.nome || "").trim().toLowerCase() === nomeNorm)) {
    mostrarErroViveiro(`Já existe um viveiro chamado "${nome.trim()}". Use outro nome.`);
    return;
  }

  // Monta o registro conforme o modo (valida os campos específicos)
  let novoViveiro;
  if (modo === "prep") {
    const dataPrep = document.getElementById("dataPreparacao").value;
    if (!dataPrep) { mostrarErroViveiro("Informe a data de início da preparação."); return; }
    novoViveiro = { nome, tamanho, ativo: true, data_preparacao: dataPrep, data_povoamento: null, total_povoado: null, laboratorio: null };
  } else if (modo === "espera") {
    // Já estava povoado antes do sistema. Conta no rateio do custo fixo a
    // partir desta data, e só: sem total povoado, sem laboratório, sem
    // histórico pra inventar FCA e sobrevivência em cima.
    const data = document.getElementById("dataEspera").value;
    if (!data) { mostrarErroViveiro("Informe desde quando ele está povoado."); return; }
    novoViveiro = { nome, tamanho, ativo: true, data_povoamento: data, total_povoado: null,
                    laboratorio: null, data_preparacao: null, sem_historico: true };
  } else {
    const data = document.getElementById("dataPovoamento").value;
    const total = document.getElementById("totalPovoadoGestao").value.replace(/\D/g, "");
    const laboratorio = document.getElementById("laboratorio").value;
    if (!data || !total || !laboratorio) { mostrarErroViveiro("Preencha data de povoamento, total povoado e laboratório."); return; }
    novoViveiro = { nome, tamanho, ativo: true, data_povoamento: data, total_povoado: total, laboratorio, data_preparacao: null };
  }

  // Feedback visual imediato (< 50 ms) e trava do botão
  const htmlOriginal = botao ? botao.innerHTML : "";
  if (botao) {
    botao.disabled = true;
    botao.classList.add("btn-carregando");
    botao.innerHTML = `<span class="btn-spinner"></span>Salvando...`;
  }
  const restaurarBotao = () => {
    if (botao) { botao.disabled = false; botao.classList.remove("btn-carregando"); botao.innerHTML = htmlOriginal; }
  };

  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurarBotao(); return; }

  // As checagens acima (nome repetido e limite do plano) enxergam só o que ESTA
  // página carregou. Se o viveiro foi criado em outro aparelho ou em outra aba
  // depois desta tela abrir, ela não sabe — e deixava criar um duplicado.
  // Confere no banco imediatamente antes de gravar.
  const { data: doBanco, error: erroConsulta } = await supabaseClient
    .from("viveiros").select("id, nome")
    .eq("user_id", usuario.id).eq("ativo", true);
  if (!erroConsulta && Array.isArray(doBanco)) {
    if (doBanco.some(v => (v.nome || "").trim().toLowerCase() === nomeNorm)) {
      restaurarBotao();
      mostrarErroViveiro(`Já existe um viveiro chamado "${nome.trim()}". Se você criou em outro aparelho, atualize a página para ver a lista.`);
      return;
    }
    if (doBanco.length >= limite) {
      restaurarBotao();
      mostrarErroViveiro(limite <= 1
        ? "O plano grátis permite 1 viveiro. Assine um plano em \"Meu plano\" para cadastrar mais."
        : `Seu plano permite ${limite} viveiros. Faça upgrade em \"Meu plano\" para cadastrar mais.`);
      return;
    }
  }

  novoViveiro.user_id = usuario.id;
  novoViveiro.ciclo_id = _novoCicloId(); // vincula os lançamentos deste ciclo

  const { data: viveiroSalvo, error } = await supabaseClient
    .from("viveiros")
    .insert([novoViveiro])
    .select();

  if (error || !viveiroSalvo || !viveiroSalvo.length) {
    console.log(error);
    mostrarErroViveiro("Erro ao salvar: " + (error?.message || "tente novamente."));
    restaurarBotao();
    return;
  }

  // Insere direto no estado local — sem recarregar tudo do banco.
  // Um viveiro novo não tem lançamentos, então os arrays vêm vazios.
  const it = viveiroSalvo[0];
  viveiros.push({
    id: it.id,
    nome: it.nome,
    dataPovoamento: it.data_povoamento,
    dataPreparacao: it.data_preparacao || null,
    totalPovoado: it.total_povoado,
    tamanho: _tamanhoHa(it.tamanho),
    laboratorio: it.laboratorio,
    cicloId: it.ciclo_id || null,
    racoes: [], biometrias: [], despescas: [], ciclosFinalizados: [], custos: [],
    protocolos: Array.isArray(it.protocolos) ? it.protocolos : [],
    pausas: Array.isArray(it.pausas) ? it.pausas : [],
    semHistorico: !!it.sem_historico,
  });
  viveiros.sort(_compararViveirosPorNome);

  // Mostra a lista já posicionada no viveiro recém-criado
  const pos = viveiros.findIndex(v => v.id === it.id);
  mostrarListaViveiros(pos >= 0 ? pos : 0, "", `${_esc(nome.trim())} cadastrado com sucesso!`);
}

/* ───────────────────────────────────────────────────────────────────────────
   QUANTO FALTA PRA DESPESCA

   A barra do cartão precisa de um "de quantos dias". A primeira versão tirava
   isso da mediana dos ciclos já encerrados da própria fazenda: tecnicamente
   mais justo, e o dono olhou e disse "não entendi ainda essa meta". Estava
   certo. Número que a pessoa não consegue explicar é número errado, mesmo com
   a conta certa — ela vê "~115 dias" e não tem como saber de onde saiu, nem
   prever o que vai aparecer amanhã.

   Então é uma meta fixa, escolhida por quem entende de camarão: 90 dias, a
   referência que o dono usa na fazenda dele. A tela escreve "meta: 90 dias",
   e aí dá pra discordar do número — coisa que com a mediana não dava.

   Passar de 90 não é erro: ciclo que estica acontece. A barra enche e o meio
   passa a dizer quantos dias passaram da meta.
   ─────────────────────────────────────────────────────────────────────────── */
const _CICLO_META_DIAS = 90;

/*
 * LISTA DE VIVEIROS
 *
 * Mostra TODOS, um cartão cada, rolando. Até aqui ela mostrava um viveiro por
 * vez: tira de números em cima, "Anterior/Próximo" embaixo, contador "1 / 3" e
 * swipe. Com três viveiros já era um folheto virado página por página; com
 * vinte, o produtor tocava dezenove vezes pra chegar no último — e pra
 * comparar dois, tinha que decorar o primeiro.
 *
 * O cartão é o MESMO, de propósito. O dono gosta dele: o camarão, o selo "Em
 * cultivo", a etiqueta de PLs, as pastilhas coloridas. O que não servia mais
 * era a navegação, não o desenho — então só a navegação saiu.
 *
 * `posicao` continua na assinatura porque meia dúzia de telas voltam pra cá
 * apontando um viveiro ("volta e me mostra o que eu acabei de renomear").
 * Antes isso escolhia qual único cartão desenhar; agora rola até ele.
 */
/*
 * LUPA DA LISTA DE VIVEIROS
 *
 * Só aparece passando de _VV_BUSCA_A_PARTIR_DE viveiros. Abaixo disso a lista
 * inteira cabe numa rolada e um campo de busca seria mais um trambolho na
 * frente do que a pessoa veio ver.
 *
 * A alternativa era um "ver mais 14 viveiros": ela cobra um toque de TODO
 * mundo pra resolver o problema de quem tem vinte. A lupa só cobra de quem
 * precisa.
 *
 * FILTRA O DOM, não redesenha a tela. Redesenhar a cada tecla recria o
 * <input>, e o campo recriado perde o foco — no celular isso fecha o teclado
 * a cada letra digitada.
 */
const _VV_BUSCA_A_PARTIR_DE = 7;

// "Viveiro - 12", "viveiro 12" e "12" têm que casar entre si. Tira acento,
// caixa e tudo que não for letra ou número, pra sobrar só o miolo.
function _vvNormalizar(t) {
  return String(t || "")
    .toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

const _VV_LIMITE = 4;

/*
 * QUEM APARECE NA LISTA
 *
 * Duas coisas escondem viveiro: a busca e o limite de quatro. Se cada uma
 * mexesse no `display` por conta própria elas se desfariam uma à outra —
 * buscar mostraria um viveiro que o limite tinha escondido, apagar a busca
 * mostraria todos de novo. Por isso existe esta função só: ela é a ÚNICA que
 * decide o que aparece, e as duas a chamam.
 *
 * Buscando, o limite não vale: quem digitou "12" quer o 12, não os quatro
 * primeiros. E o viveiro ABERTO nunca é escondido pelo limite, mesmo que
 * esteja na décima posição — esconder justamente o que a pessoa acabou de
 * abrir seria o pior jeito de obedecer a regra.
 */
function _vvAtualizarVisiveis() {
  const lista = document.getElementById("sv-lista");
  if (!lista) return;
  const campo = document.getElementById("sv-busca-campo");
  const q = _vvNormalizar(campo ? campo.value : "");
  const itens = [...lista.querySelectorAll("[data-vv-nome]")];

  let mostrados = 0, casaram = 0;
  itens.forEach(el => {
    const casa = !q || _vvNormalizar(el.dataset.vvNome).includes(q);
    if (casa) casaram++;
    const aberto = el.classList.contains("sv-card");
    const cabe = q || _vvVerTodos || aberto || mostrados < _VV_LIMITE;
    const ver = casa && cabe;
    el.style.display = ver ? "" : "none";
    if (ver) mostrados++;
  });

  const vazio = document.getElementById("sv-sem-resultado");
  if (vazio) vazio.style.display = casaram ? "none" : "block";

  // O botão só existe enquanto houver viveiro escondido pelo limite.
  const btn = document.getElementById("sv-ver-todos");
  if (btn) btn.style.display = (!q && !_vvVerTodos && itens.length > mostrados) ? "" : "none";
  const menos = document.getElementById("sv-ver-menos");
  if (menos) menos.style.display = (!q && _vvVerTodos && itens.length > _VV_LIMITE) ? "" : "none";
}

function _vvFiltrar() { _vvAtualizarVisiveis(); }

function _vvAlternarTodos(ver) {
  _vvVerTodos = !!ver;
  _vvAtualizarVisiveis();
  if (!ver) {
    const topo = document.querySelector(".sv-topo");
    if (topo) topo.scrollIntoView({ block: "start", behavior: "smooth" });
  }
}

// Troca qual viveiro está aberto na lista. Guardado em módulo, e não no
// elemento: redesenhar a tela (lançar ração, voltar de outra tela) tem que
// reabrir o mesmo, senão a pessoa perde o lugar a cada ida e volta.
// Fecha o que estiver aberto e deixa a lista inteira em linha. Sem isto, não
// havia como voltar à visão de lista depois de abrir um: só trocando por
// outro, e sempre tinha um aberto ocupando meia tela.
function _vvFecharTodos() {
  _vvAberto = -1;
  mostrarListaViveiros();
}

function _vvAbrir(index) {
  _vvAberto = index;
  mostrarListaViveiros();
  const alvo = document.getElementById("viveiro-card-" + index);
  if (alvo) alvo.scrollIntoView({ block: "center", behavior: "smooth" });
}

function _svConfirmarExclusao(index, botao) {
  const v = viveiros[index];
  if (!v || _bloqueioEdicao()) return;
  if (!window.confirm(`Excluir o viveiro "${v.nome}" da sua lista?`)) return;
  return excluirViveiro(index, botao);
}

function mostrarListaViveiros(posicao = 0, direcao = "", msg = "") {
  esconderMenu();
  const area = document.getElementById("area-gestao");

  if (viveiros.length === 0) {
    area.innerHTML = `
        <p style="text-align:center;color:#9ca3af;padding:20px 0">Nenhum viveiro cadastrado.</p>
        <button class="botao-voltar" onclick="voltarMenuGestao()">Voltar</button>
    `;
    return;
  }

  const viveirosOrdenados = [...viveiros].sort(_compararViveirosPorNome);
  const emCultivo = viveirosOrdenados.filter(v => v.dataPovoamento).length;

  // Meia dúzia de telas voltam pra cá apontando um viveiro ("mostra o que eu
  // acabei de renomear"). Antes isso escolhia qual único cartão desenhar;
  // agora escolhe qual fica ABERTO.
  if (posicao > 0 && viveirosOrdenados[posicao]) {
    _vvAberto = viveiros.indexOf(viveirosOrdenados[posicao]);
  }

  const hojeYmd = _hojeLocal();

  // Um viveiro aberto, os outros em linha fina. É o que resolve a briga entre
  // "quero ver o detalhe" e "quero ver todos": a lista inteira cabe na tela, e
  // o detalhe fica no que a pessoa escolheu — sem Anterior/Próximo e sem
  // repetir quatro números vezes vinte viveiros.
  // _vvAberto === -1 é "fechei todos no X". Diferente de null, que é "ainda
  // não escolhi nada" e abre o primeiro em cultivo sozinho.
  let aberto = _vvAberto === -1
    ? null
    : (viveiros[_vvAberto] && viveirosOrdenados.includes(viveiros[_vvAberto])
        ? viveiros[_vvAberto]
        : (viveirosOrdenados.find(v => v.dataPovoamento) || viveirosOrdenados[0]));

  const ICO = {
    povoamento: `<g transform="translate(-1 -3) scale(.78)"><path d="M40 12h10c12 0 12 16 1 16M47 22C26 17 11 26 12 40c1 9 8 15 18 15l4-7c-9 0-14-5-13-11 8 4 23 1 26-15Z"/><path d="m22 25 6 12m-15-3 9 5m-7 7 9-3m0 10 3-7m6-10-1 6m8-8-1 6"/><circle cx="40" cy="27" r="1.7" fill="currentColor" stroke="none"/></g><path d="M46 31h12m-6-6v12M8 51q6-5 12 0t12 0t12 0t12 0M8 59q6-5 12 0t12 0t12 0t12 0"/>`,
    biomassa: `<path d="M9 7h46v5a9 9 0 0 1-9 9H18a9 9 0 0 1-9-9ZM26 21v7m12-7v7M18 28h28l10 29H8Z"/><g transform="translate(19 28) scale(.43)"><path d="M40 12h10c12 0 12 16 1 16M47 22C26 17 11 26 12 40c1 9 8 15 18 15l4-7c-9 0-14-5-13-11 8 4 23 1 26-15Z"/><path d="m22 25 6 12m-15-3 9 5m-7 7 9-3m0 10 3-7m6-10-1 6m8-8-1 6"/><circle cx="40" cy="27" r="1.7" fill="currentColor" stroke="none"/></g>`,
    // Um talhão visto de cima, não uma régua: a régua inclinada a 15px lia
    // como losango.
    area: `<rect x="20" y="8" width="37" height="37" rx="5"/><path d="M27 22q4-4 8 0t8 0t7 0M27 33q4-4 8 0t8 0t7 0M8 9v36m-4-31 4-5 4 5M4 40l4 5 4-5M20 56h37m-32-4-5 4 5 4m27-8 5 4-5 4"/>`,
    biometria: `<g transform="translate(3 -6) scale(.85)"><path d="M40 12h10c12 0 12 16 1 16M47 22C26 17 11 26 12 40c1 9 8 15 18 15l4-7c-9 0-14-5-13-11 8 4 23 1 26-15Z"/><path d="m22 25 6 12m-15-3 9 5m-7 7 9-3m0 10 3-7m6-10-1 6m8-8-1 6"/><circle cx="40" cy="27" r="1.7" fill="currentColor" stroke="none"/></g><rect x="7" y="49" width="50" height="11" rx="2"/><path d="M17 49v6m10-6v4m10-4v6m10-6v4"/>`,
    agua:       `<path d="M3 8c2.5-2 4.5 2 7 0s4.5-2 7 0"/><path d="M3 13c2.5-2 4.5 2 7 0s4.5-2 7 0"/><path d="M3 18c2.5-2 4.5 2 7 0s4.5-2 7 0"/>`,
  };
  const svg = (k) => `<svg viewBox="0 0 ${k === "agua" ? "24 24" : "64 64"}" class="${k === "agua" ? "" : "sv-icone-aqua"}" aria-hidden="true" focusable="false">${ICO[k]}</svg>`;

  const cartaoAberto = (viveiro) => {
    const i = viveiros.indexOf(viveiro);
    const emCultivoV = !!viveiro.dataPovoamento;
    const dias = emCultivoV ? calcularDiasCultivo(viveiro.dataPovoamento) : 0;
    const meta = _CICLO_META_DIAS;
    const pct = emCultivoV ? Math.min(100, Math.round(dias / meta * 100)) : 0;
    const passou = dias - meta;

    const bios = [...(viveiro.biometrias || [])].sort((a, b) => String(a.data).localeCompare(String(b.data)));
    const peso = bios.length ? fmtG(bios[bios.length - 1].gramatura) + " g" : "Sem registro";

    const pls = Number(String(viveiro.totalPovoado || "").replace(/\./g, ""));
    const plsTxt = pls > 0
      ? (pls >= 1000 ? formatarNumeroBR(pls / 1000, 0) + " mil PLs" : formatarNumeroBR(pls, 0) + " PLs")
      : "--";

    // Biomassa pela MESMA conta do painel "Sua fazenda hoje" (_resumoFazenda):
    // se a fazenda soma 2.076 kg, os viveiros têm que somar 2.076 kg. Duas
    // contas pro mesmo número é como as telas começam a discordar uma da outra.
    const bio1 = _resumoFazenda([viveiro], hojeYmd).biomassa;
    const biomassaTxt = bio1 > 0 ? formatarNumeroBR(bio1, 0) + " kg" : "--";

    const semRacao = emCultivoV && !(viveiro.racoes || []).some(x => String(x.data).substring(0, 10) === hojeYmd);
    const bloqueado = _viveiroForaDoLimite(i);

    const item = (ico, rot, val) => `<div class="sv-item">
      <span class="sv-item-ico">${svg(ico)}</span>
      <span class="sv-item-txt"><small>${rot}</small><b>${val}</b></span>
    </div>`;

    return `
    <div class="sv-card sv-card-aberto" id="viveiro-card-${i}" data-vv-nome="${_esc(viveiro.nome)}">
      <div class="sv-cab">
        <div class="sv-cab-txt">
          <h3>${_esc(viveiro.nome)}</h3>
          <span class="sv-estado${(emCultivoV && !viveiro.semHistorico && !_viveiroPausadoHoje(viveiro)) ? "" : " sv-estado-vazio"}">
            ${viveiro.semHistorico
              ? `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/></svg>Esperando despesca`
              : _viveiroPausadoHoje(viveiro)
              ? `<svg viewBox="0 0 24 24"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>Parado para reforma`
              : emCultivoV
              ? `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><polyline points="8.5 12.2 11 14.7 15.7 9.6"/></svg>Em cultivo`
              : `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><line x1="12" y1="8" x2="12" y2="12.5"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>Vazio`}
          </span>
        </div>
        <details class="sv-opcoes" onkeydown="if(event.key === 'Escape'){this.open=false;this.querySelector('summary').focus();}">
          <summary aria-label="Opções do viveiro" title="Opções do viveiro"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="5" r="1.7"/><circle cx="12" cy="12" r="1.7"/><circle cx="12" cy="19" r="1.7"/></svg></summary>
          <div class="sv-opcoes-lista">
            <button type="button" onclick="this.closest('details').open=false; editarNomeViveiro(${i})">Editar viveiro</button>
            <button type="button" onclick="_vvFecharTodos()">Recolher card</button>
            <button type="button" class="sv-opcoes-excluir" onclick="_svConfirmarExclusao(${i}, this)">Excluir viveiro</button>
          </div>
        </details>
      </div>

      ${emCultivoV ? `
      <div class="sv-ciclo">
        <div class="sv-ciclo-resumo"><strong>${dias} ${dias === 1 ? "dia" : "dias"} de cultivo</strong><span>Meta: ${meta} dias</span></div>
        <div class="sv-barra${passou > 0 ? " sv-barra-passou" : ""}" aria-hidden="true"><i style="width:${Math.max(pct, 1.5)}%"></i></div>
        <div class="sv-ciclo-nota${passou > 0 ? " sv-passou" : ""}">${passou > 0
          ? `${passou} ${passou === 1 ? "dia" : "dias"} além da meta`
          : passou === 0 ? "Meta de cultivo atingida" : `${pct}% da meta de cultivo`}</div>
      </div>` : ""}

      <div class="sv-baixo">
      <div class="sv-grade">
        <div class="sv-item">
          <span class="sv-item-ico">${svg("povoamento")}</span>
          <span class="sv-item-txt"><small>Povoamento</small><b>${plsTxt}</b></span>
        </div>
        ${item("biomassa", "Biomassa est.", biomassaTxt)}
        ${item("area", "Área", _fmtHa(viveiro.tamanho) + " ha")}
        ${item("biometria", "Biometria", peso)}
      </div>

      ${bloqueado ? `
      <button class="sv-aviso sv-aviso-bloqueio" onclick="event.stopPropagation(); abrirAssinatura()">
        <svg viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
        Fora do plano — toque para ver os planos
      </button>`
      : semRacao ? `
      <div class="sv-aviso sv-aviso-racao">
        <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/></svg>
        Sem ração lançada hoje
      </div>` : ""}

      <button class="sv-abrir" onclick="abrirViveiro(${i})">
        Ver viveiro
        <svg viewBox="0 0 24 24"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>
      </button>
      </div>
    </div>`;
  };

  const linhaFechada = (viveiro) => {
    const i = viveiros.indexOf(viveiro);
    const emCultivoV = !!viveiro.dataPovoamento;
    const dias = emCultivoV ? calcularDiasCultivo(viveiro.dataPovoamento) : 0;
    // O conceito dizia "Consultar informações" em toda linha fechada. É texto
    // que não informa: repetido viveiro a viveiro, ocupa a linha e não diz
    // nada que a seta já não diga. No lugar vai o estado de cada um.
    // O estado vai pro HTML como atributo: é ele que o CSS usa pra pintar a
    // faixa, a borda, a pastilha e o nome (ver 94-viveiros.css). Sem isso o
    // CSS teria que adivinhar o estado lendo o texto da legenda.
    const estado = viveiro.semHistorico ? "espera"
      : _viveiroPausadoHoje(viveiro) ? "parado"
      : emCultivoV ? "cultivo" : "vazio";
    const sub = estado === "espera" ? `Esperando despesca · ${dias} ${dias === 1 ? "dia" : "dias"}`
      : estado === "parado" ? "Parado para reforma"
      : estado === "cultivo" ? `Em cultivo · ${dias} ${dias === 1 ? "dia" : "dias"}` : "Vazio";
    return `
    <button class="sv-linha" onclick="_vvAbrir(${i})" id="viveiro-card-${i}" data-vv-nome="${_esc(viveiro.nome)}" data-estado="${estado}">
      <span class="sv-linha-ico">${svg("agua")}</span>
      <span class="sv-linha-txt"><b>${_esc(viveiro.nome)}</b><small>${sub}</small></span>
      <span class="sv-linha-seta">›</span>
    </button>`;
  };

  area.innerHTML = `
    <div class="sv-topo">
      <h2>seus viveiros</h2>
    </div>
    ${viveirosOrdenados.length >= _VV_BUSCA_A_PARTIR_DE ? `
    <div class="sv-busca">
      <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="7"/><line x1="16.2" y1="16.2" x2="21" y2="21"/></svg>
      <input type="search" inputmode="search" id="sv-busca-campo"
             placeholder="Buscar viveiro"
             aria-label="Buscar viveiro" oninput="_vvFiltrar()">
    </div>` : ""}
    <div class="sv-lista" id="sv-lista">
      ${viveirosOrdenados.map(v => v === aberto ? cartaoAberto(v) : linhaFechada(v)).join("")}
      <p class="sv-sem-resultado" id="sv-sem-resultado" style="display:none">Nenhum viveiro com esse nome.</p>
    </div>
    <button class="sv-ver-todos" id="sv-ver-todos" style="display:none" onclick="_vvAlternarTodos(true)">
      Ver todos os ${viveirosOrdenados.length} viveiros
      <svg viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"/></svg>
    </button>
    <button class="sv-ver-todos" id="sv-ver-menos" style="display:none" onclick="_vvAlternarTodos(false)">
      Ver menos
      <svg viewBox="0 0 24 24"><polyline points="18 15 12 9 6 15"/></svg>
    </button>
    <button class="botao-voltar-form" onclick="voltarMenuGestao()">Voltar</button>
  `;

  _vvAtualizarVisiveis();

  // Mensagem de sucesso (ex: após excluir viveiro)
  if (msg) {
    const toast = document.createElement("div");
    toast.className = "toast-sucesso";
    toast.innerHTML = `<svg viewBox="0 0 24 24"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg> ${msg}`;
    area.prepend(toast);
    setTimeout(() => toast.remove(), 3000);
  }

  // O swipe trocava de viveiro. Sem páginas pra trocar, ele não tem mais o que
  // fazer — mas o abort continua, senão os ouvintes da última vez que a tela
  // abriu ficariam pendurados na área, trocando de "página" numa tela que não
  // tem página.
  if (_swipeViveirosAbort) _swipeViveirosAbort.abort();
  _swipeViveirosAbort = null;

  // Quem voltou apontando um viveiro ("mostra o que eu acabei de renomear")
  // rola até ele. Sem o pedido, a lista abre no começo, como qualquer lista.
  if (posicao > 0 && viveirosOrdenados[posicao]) {
    const alvo = document.getElementById("viveiro-card-" + viveiros.indexOf(viveirosOrdenados[posicao]));
    if (alvo) alvo.scrollIntoView({ block: "center", behavior: "auto" });
  }

  // No desktop ESTA é a tela inicial — não existe o painel do celular lá. A
  // chamada vem no fim porque o esconderMenu() do começo da função roda antes
  // da lista ser desenhada, e a faixa olha o que está na tela para se decidir.
  _fitaPrecosNaInicial();
}

function editarNomeViveiro(index) {
  if (_bloqueioViveiro(index)) return;
  const v = viveiros[index];
  const area = document.getElementById("area-gestao");
  area.innerHTML = `
    <div class="form-lancamento">
      <div class="form-topo">
        <div class="form-icone-circulo">
          <svg viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
        </div>
        <h2 class="form-titulo">Editar viveiro</h2>
      </div>
      <div class="form-corpo">
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><ellipse cx="12" cy="9" rx="9" ry="4"/><path d="M3 9v5c0 2.2 4 4 9 4s9-1.8 9-4V9"/></svg>
            <label>Nome do viveiro</label>
          </div>
          <input type="text" id="editNomeViveiro" value="${(v.nome || "").replace(/"/g, "&quot;")}" placeholder="Ex: Viveiro - 2">
        </div>

        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>
            <label>Tamanho do viveiro</label>
          </div>
          <div class="campo-input-unidade">
            <input type="text" inputmode="decimal" step="any" class="sem-mascara" id="editTamanhoViveiro" value="${v.tamanho || ""}" placeholder="Ex: 0,5">
            <span class="campo-unidade">ha</span>
          </div>
        </div>

        ${v.semHistorico ? `
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            <label>Povoado desde (aproximado)</label>
          </div>
          <input type="date" id="editDataEspera" value="${v.dataPovoamento || ""}">
          <p class="rc-print-dica">É a partir desta data que ele divide o custo fixo com os outros viveiros.</p>
        </div>
        ` : v.dataPovoamento ? `
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            <label>Data de povoamento</label>
          </div>
          <input type="date" id="editDataPovoamento" value="${v.dataPovoamento || ""}">
        </div>
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><line x1="4" y1="9" x2="20" y2="9"/><line x1="4" y1="15" x2="20" y2="15"/><line x1="10" y1="3" x2="8" y2="21"/><line x1="16" y1="3" x2="14" y2="21"/></svg>
            <label>Total povoado</label>
          </div>
          <input type="text" id="editTotalPovoado" value="${v.totalPovoado ? Number(String(v.totalPovoado).replace(/\D/g, "")).toLocaleString("pt-BR") : ""}" placeholder="Ex: 250.000" oninput="formatarPopulacao(this)">
        </div>
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><rect x="1" y="3" width="15" height="13" rx="1"/><polygon points="16 8 20 8 23 11 23 16 16 16 16 8"/><circle cx="5.5" cy="18.5" r="2.5"/><circle cx="18.5" cy="18.5" r="2.5"/></svg>
            <label>Laboratório</label>
          </div>
          <input type="text" id="editLaboratorio" value="${(v.laboratorio || "").replace(/"/g, "&quot;")}" placeholder="Ex: Aquatec">
        </div>
        ` : `
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            <label>Início da preparação</label>
          </div>
          <input type="date" id="editDataPreparacao" value="${v.dataPreparacao || ""}">
        </div>
        <p class="rc-print-dica">Data de povoamento, total povoado e laboratório são definidos ao iniciar o cultivo.</p>
        `}

        <div id="msg-edit-nome-viv" style="display:none;color:#ef4444;font-size:13px;margin:0 0 8px;text-align:center;font-weight:500"></div>
        <button class="botao-salvar" onclick="salvarNomeViveiro(${index}, this)">Salvar alterações</button>
        <button class="botao-voltar-form" style="margin-top:10px" onclick="mostrarListaViveiros(${_posicaoViveiro(index)})">Cancelar</button>
      </div>
    </div>
  `;
  setTimeout(() => document.getElementById("editNomeViveiro")?.focus(), 60);
}

// Posição do viveiro na lista ordenada (mesma ordem de mostrarListaViveiros)
function _posicaoViveiro(index) {
  const alvo = viveiros[index];
  const ordenados = [...viveiros].sort(_compararViveirosPorNome);
  return Math.max(0, ordenados.indexOf(alvo));
}

async function salvarNomeViveiro(index, botao) {
  if (botao?.disabled) return;
  if (_bloqueioViveiro(index)) return;
  const novo = (document.getElementById("editNomeViveiro")?.value || "").trim();
  const msg = document.getElementById("msg-edit-nome-viv");
  const erro = (m) => { if (msg) { msg.textContent = m; msg.style.display = "block"; } };
  if (msg) msg.style.display = "none";
  if (!novo) { erro("Digite um nome para o viveiro."); return; }
  if (viveiros.some((vv, i) => i !== index && (vv.nome || "").trim().toLowerCase() === novo.toLowerCase())) {
    erro("Já existe um viveiro com esse nome."); return;
  }

  const v = viveiros[index];
  const tamanho = _tamanhoHa(document.getElementById("editTamanhoViveiro")?.value || "");
  if (!tamanho || tamanho <= 0) { erro("Informe o tamanho do viveiro."); return; }

  const dados = { nome: novo, tamanho };
  const mem = { nome: novo, tamanho };

  if (v.semHistorico) {
    // Esperando despesca: total povoado e laboratório NÃO existem neste
    // viveiro, e exigi-los aqui trancava o cliente do lado de fora — ele não
    // conseguia nem corrigir o nome que digitou errado, porque o formulário
    // pedia dois campos que nunca vai ter.
    const dataEsp = document.getElementById("editDataEspera")?.value || "";
    if (!dataEsp) { erro("Informe desde quando ele está povoado."); return; }
    dados.data_povoamento = dataEsp;
    mem.dataPovoamento = dataEsp;
  } else if (v.dataPovoamento) {
    const dataPov = document.getElementById("editDataPovoamento")?.value || "";
    const total = (document.getElementById("editTotalPovoado")?.value || "").replace(/\D/g, "");
    const laboratorio = (document.getElementById("editLaboratorio")?.value || "").trim();
    if (!dataPov) { erro("Informe a data de povoamento."); return; }
    if (!total || Number(total) <= 0) { erro("Informe o total povoado."); return; }
    if (!laboratorio) { erro("Informe o laboratório."); return; }
    dados.data_povoamento = dataPov; dados.total_povoado = total; dados.laboratorio = laboratorio;
    mem.dataPovoamento = dataPov; mem.totalPovoado = total; mem.laboratorio = laboratorio;
  } else {
    const dataPrep = document.getElementById("editDataPreparacao")?.value || "";
    if (!dataPrep) { erro("Informe a data de início da preparação."); return; }
    dados.data_preparacao = dataPrep;
    mem.dataPreparacao = dataPrep;
  }

  const restaurar = _travarBotao(botao, "Salvando...");
  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurar(); erro("Sessão expirada. Entre novamente."); return; }
  const { error } = await supabaseClient.from("viveiros")
    .update(dados).eq("id", v.id).eq("user_id", usuario.id);
  if (error) { restaurar(); erro("Erro ao salvar: " + error.message); return; }
  Object.assign(viveiros[index], mem);
  _toastSucesso("Viveiro atualizado!");
  mostrarListaViveiros(_posicaoViveiro(index));
}

/* ───────────────────────────────────────────────────────────────────────────
   VIVEIRO ESPERANDO DESPESCA

   O viveiro que já estava povoado quando o produtor começou a usar o sistema.
   Ele não tem ração, biometria nem despesca lançadas, e nunca vai ter — esse
   histórico não existe em lugar nenhum.

   Por isso ele não abre a tela normal do viveiro. Aquela tela mostra doze
   números: FCA, sobrevivência estimada, biomassa, custo por quilo. Com zero
   lançamento por trás, todos saem "--" ou, pior, saem com um número calculado
   em cima de nada. Uma tela que mente é pior que uma tela curta.

   O que ele tem de verdade é uma coisa só: a parte dele no custo fixo. O
   funcionário trabalha nele todo dia, e isso é dinheiro real. É isso que esta
   tela mostra.

   Pra ENCERRAR ele usa o mesmo fluxo de sempre (abrirEncerrarCiclo), e não um
   atalho que só limpasse as datas. O motivo é o de sempre nesta parte do
   sistema: o rateio é recalculado do zero, dia a dia. Limpar a data de
   povoamento tiraria o viveiro do divisor em TODOS os dias passados, e o
   custo fixo dos outros viveiros subiria sozinho, retroativo. Encerrando, o
   período vira um ciclo finalizado e cada dia do passado continua sabendo que
   ele estava lá.
   ─────────────────────────────────────────────────────────────────────────── */
function mostrarViveiroEsperandoDespesca(index) {
  const viveiro = viveiros[index];
  const area = document.getElementById("area-gestao");
  const desde = viveiro.dataPovoamento;
  const dias = desde ? calcularDiasCultivo(desde) : 0;
  const rateio = _custoFixoRateado(desde, _hojeLocal(), viveiro);
  const itens = _custoFixoRateadoPorItem(desde, _hojeLocal(), viveiro);
  // Sem custo fixo cadastrado, o cartão escuro anunciava "R$ 0,00" em letra
  // garrafal. Zero não merece o bloco mais pesado da tela: no lugar dele vai
  // um estado vazio que diz o que fazer pra ele deixar de ser zero.
  const temCusto = rateio > 0.005;

  area.innerHTML = `
    <div class="form-lancamento">

      <div class="ed-cab">
        <div class="ed-cab-ico">
          <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 14"/></svg>
        </div>
        <div class="ed-cab-txt">
          <h2>${_esc(viveiro.nome)}</h2>
          <span>Esperando despesca${dias ? ` · ${dias} ${dias === 1 ? "dia" : "dias"}` : ""}</span>
        </div>
      </div>

      ${temCusto ? `
      <div class="cx-topo">
        <span class="cx-topo-lbl">Custos rateados</span>
        <span class="cx-topo-val">R$ ${formatarNumeroBR(rateio, 2)}</span>
      </div>
      <div class="cx-cartao cx-geral">${itens.map(it => {
        const k = _cxCategoriaChave({ categoria: it.categoria, nomeProduto: it.nome });
        return `<div class="cx-linha">
          <div class="cx-ico cx-ico-${k}"><svg viewBox="0 0 24 24">${_CX_ICONES[k]}</svg></div>
          <div class="cx-texto">
            <span class="cx-nome">${_esc(it.nome)}</span>
            <span class="cx-sub">${_esc(it.categoria)}</span>
          </div>
          <span class="cx-valor">R$ ${formatarNumeroBR(it.valor, 2)}</span>
          <span class="cx-auto">auto</span>
        </div>`; }).join("")}</div>` : `
      <div class="ed-vazio">
        <span class="ed-vazio-ico"><svg viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/></svg></span>
        <b>Sem custo fixo ainda</b>
        <small>Cadastre o funcionário, a energia e o que mais se repete todo mês. A parte deste viveiro aparece aqui sozinha.</small>
        <button class="ed-vazio-btn" onclick="abrirCustosFixos()">Cadastrar custo fixo</button>
      </div>`}

      <p class="ed-nota">
        <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><line x1="12" y1="11" x2="12" y2="16"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>
        <span>Já estava povoado antes de você usar o WA Aqua: divide o custo fixo com os outros, mas não tem ração, biometria nem estimativa. O acompanhamento completo começa no próximo ciclo.</span>
      </p>

      <button class="botao-salvar" onclick="abrirEncerrarCiclo(${index})">
        <svg viewBox="0 0 24 24" style="width:18px;height:18px;stroke:white;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>
        Despescar e encerrar
      </button>
      <button class="botao-voltar-form" onclick="abrirLancarCusto(${index})" style="margin-top:8px">Lançar custo neste viveiro</button>
      <button class="botao-voltar-form" onclick="mostrarListaViveiros(posicaoNaLista(${index}))" style="margin-top:8px">Voltar</button>
    </div>
  `;
}

function abrirViveiro(index) {
  const viveiro = viveiros[index];
  const area = document.getElementById("area-gestao");

  // Esperando despesca: tela curta, com o que ele tem de verdade. A tela
  // normal mostraria FCA, sobrevivência e biomassa calculados em cima de zero
  // lançamento — e uma tela que mente é pior que uma tela curta.
  if (viveiro.semHistorico) {
    mostrarViveiroEsperandoDespesca(index);
    return;
  }

  // Se o viveiro não tem ciclo ativo, mostra tela de novo ciclo
  if (!viveiro.dataPovoamento) {
    mostrarViveiroSemCiclo(index);
    return;
  }

  const diasCultivo = calcularDiasCultivo(viveiro.dataPovoamento);
  const racoes = viveiro.racoes || [];
  const biometrias = viveiro.biometrias || [];
  const totalRacao = racoes.reduce((total, item) => total + item.racao, 0);
  // Fonte única: custos manuais do ciclo (inclui legados sem ciclo_id na janela)
  // + custo fixo rateado, desde a preparação/povoamento até hoje.
  const _inicioCiclo = viveiro.dataPreparacao || viveiro.dataPovoamento;
  const _cc = _custosCicloAtivo(viveiro, viveiro.cicloId, _inicioCiclo, _hojeLocal());
  const totalCustos = _cc.total;

  // Última biometria e média de crescimento
  const biosSorted = [...biometrias].sort((a, b) => a.data.localeCompare(b.data));
  const ultimaBiometria = biosSorted.length > 0 ? fmtG(biosSorted[biosSorted.length - 1].gramatura) : "--";
  let mediaCrescimento = "--";
  if (biosSorted.length >= 2) {
    const taxas = [];
    for (let i = 1; i < biosSorted.length; i++) {
      const dias = Math.round((_parseDataLocal(biosSorted[i].data) - _parseDataLocal(biosSorted[i - 1].data)) / 86400000);
      if (dias > 0) taxas.push((biosSorted[i].gramatura - biosSorted[i - 1].gramatura) / dias);
    }
    if (taxas.length > 0) {
      const mediaGDia = taxas.reduce((s, v) => s + v, 0) / taxas.length;
      mediaCrescimento = formatarNumeroBR(mediaGDia * 7, 2) + " g/sem";
    }
  }

  // Sobrevivência estimada e FCI estimado
  const racoesSorted = [...racoes].sort((a, b) => a.data.localeCompare(b.data));
  const ultimaRacaoNaoZero = [...racoesSorted].reverse().find(r => r.racao > 0);
  const populacaoNum = viveiro.totalPovoado
    ? Number(String(viveiro.totalPovoado).replace(/\./g, ""))
    : null;
  const pesoUltimaBio = biosSorted.length > 0 ? biosSorted[biosSorted.length - 1].gramatura : null;

  // Despescas parciais já realizadas — a ração atual já reflete só o que ficou,
  // então a despesca NÃO é descontada da biomassa; ela apenas volta a contar na
  // sobrevivência (quem saiu estava vivo) e na projeção final.
  const _despescas = viveiro.despescas || [];
  const despKgTotal = _despescas.reduce((s, d) => s + (Number(d.quantidadeKg) || 0), 0);
  const despQtdTotal = _despescas.reduce((s, d) => {
    const pm = Number(d.pesoMedio) || 0;
    return s + (pm > 0 ? (Number(d.quantidadeKg) || 0) / (pm / 1000) : 0);
  }, 0);

  let sobrevivenciaEstimada = "--";
  let sobrevInconsistente = false;
  let fciEstimado = "--";
  let _fcaDataBio = null;   // data da biometria em que o FCA está travado
  let biomassaAtualStr = "--";
  let biomassaDespescaStr = "--";
  let custoKgProduzidoStr = "--";
  const PESO_ALVO_DESPESCA = 20; // g — meta padrão de despesca
  if (populacaoNum && ultimaRacaoNaoZero && pesoUltimaBio) {
    const res = _calcularBiomassa(populacaoNum, _consumoUltimoDia(racoesSorted).total, pesoUltimaBio);
    if (res && res.biomassa > 0) {
      // res.biomassa = biomassa atual no viveiro, estimada pela ração que os
      // camarões remanescentes estão comendo AGORA (já é pós-despesca).
      const biomassaAtual = res.biomassa;
      const remanescentes = res.quantidade; // = biomassaAtual / (peso/1000)
      // Sobrevivência conta remanescentes + já despescados (despesca não é mortalidade)
      const sobreviventes = remanescentes + despQtdTotal;
      // NÃO limita a 100%: mostrar 103% + alerta é melhor que esconder a inconsistência
      const sobrevPct = populacaoNum > 0 ? sobreviventes / populacaoNum * 100 : 0;
      sobrevInconsistente = sobrevPct > 100;

      sobrevivenciaEstimada = formatarNumeroBR(sobrevPct, 1) + " %" + (sobrevInconsistente ? " ⚠️" : "");
      // FCA = ração total ÷ biomassa PRODUZIDA (a que ficou + a que já foi despescada).
      // Sem somar a despesca, o FCA fica artificialmente alto após uma despesca parcial.
      const biomassaProduzida = res.biomassa + despKgTotal;

      // ── FCA TRAVADO NA ÚLTIMA BIOMETRIA ──────────────────────────────────
      // Entre uma biometria e a próxima, a ração do dia a dia ia para o
      // numerador e a biomassa ficava parada no peso da última pesagem. O FCA
      // subia sozinho a cada dia sem nada ter piorado, e "melhorava" de repente
      // quando chegava a biometria nova — ruído, não sinal.
      // Agora os dois lados da conta são da MESMA data: ração acumulada até o
      // dia da biometria ÷ biomassa daquele dia. O número só muda quando entra
      // uma biometria nova, que é quando se soube algo novo de verdade.
      const _fcaTravado = (() => {
        const dBio = biosSorted.length ? String(biosSorted[biosSorted.length - 1].data).substring(0, 10) : null;
        if (!dBio) return null;
        const racAte = racoesSorted.filter(r => String(r.data).substring(0, 10) <= dBio);
        const racTotalAte = racAte.reduce((s, r) => s + (Number(r.racao) || 0), 0);
        if (!(racTotalAte > 0)) return null;
        // Biomassa daquele dia: pelo consumo do próprio dia da biometria, com o
        // peso medido nela. Mesma função do painel, só que com a foto da época.
        const resBio = _calcularBiomassa(populacaoNum, _consumoUltimoDia(racAte).total, pesoUltimaBio);
        if (!resBio || !(resBio.biomassa > 0)) return null;
        const despAte = _despescas
          .filter(d => String(d.data).substring(0, 10) <= dBio)
          .reduce((s, d) => s + (Number(d.quantidadeKg) || 0), 0);
        const prodAte = resBio.biomassa + despAte;
        return prodAte > 0 ? racTotalAte / prodAte : null;
      })();

      if (_fcaTravado !== null) {
        fciEstimado = formatarNumeroBR(_fcaTravado, 2);
        _fcaDataBio = String(biosSorted[biosSorted.length - 1].data).substring(0, 10);
      }
      else if (totalRacao > 0) fciEstimado = formatarNumeroBR(totalRacao / biomassaProduzida, 2);
      biomassaAtualStr = formatarNumeroBR(biomassaAtual, 0) + " kg";
      // Custo por kg PRODUZIDO usa a mesma base do FCA: biomassa atual + despescada.
      if (totalCustos > 0) custoKgProduzidoStr = "R$ " + formatarNumeroBR(totalCustos / biomassaProduzida, 2);
      const pesoDespesca = Math.max(PESO_ALVO_DESPESCA, pesoUltimaBio);
      // Projeção final = remanescentes crescendo até a meta + o que já foi despescado
      biomassaDespescaStr = formatarNumeroBR(remanescentes * pesoDespesca / 1000 + despKgTotal, 0) + " kg";
    }
  }

  const totalFormatado = viveiro.totalPovoado
    ? Number(String(viveiro.totalPovoado).replace(/\./g, "")).toLocaleString("pt-BR")
    : "--";

  area.innerHTML = `
    <div class="painel-viveiro">

      <div class="vv-header">
        <div class="vv-header-ico">
          <img src="/app/assets/viveiro.webp?v=20261115l" alt="" width="42" height="42">
        </div>
        <div class="vv-header-info">
          <h2 class="vv-titulo">${_esc(viveiro.nome)}</h2>
          <span class="vv-badge"><span class="vv-badge-dot"></span>Em cultivo</span>
        </div>
        <div class="vv-pls">${totalFormatado} PLs</div>
      </div>

      <div class="painel-info">
        <div class="info-box">
          <div class="info-box-icone info-box-icone-aqua" aria-hidden="true">${_iconeAqua("povoamento")}</div>
          <small>Povoamento</small>
          <strong>${formatarData(viveiro.dataPovoamento)}</strong>
        </div>

        <div class="info-box">
          <div class="info-box-icone info-box-icone-aqua" aria-hidden="true">${_iconeAqua("laboratorio")}</div>
          <small>Laboratório</small>
          <strong>${_esc(viveiro.laboratorio || "--")}</strong>
        </div>

        <div class="info-box">
          <div class="info-box-icone info-box-icone-aqua" aria-hidden="true">${_iconeAqua("dias")}</div>
          <small>Dias de cultivo</small>
          <strong>${diasCultivo} dias</strong>
        </div>

        <div class="info-box">
          <div class="info-box-icone info-box-icone-aqua" aria-hidden="true">${_iconeAqua("area")}</div>
          <small>Área do viveiro</small>
          <strong>${_fmtHa(viveiro.tamanho)} ha</strong>
        </div>

        <div class="info-box">
          <div class="info-box-icone info-box-icone-aqua" aria-hidden="true">${_iconeAqua("racao")}</div>
          <small>Ração consumida</small>
          <strong>${formatarNumeroBR(totalRacao, 1)} kg</strong>
        </div>

        <div class="info-box">
          <div class="info-box-icone info-box-icone-aqua" aria-hidden="true">${_iconeAqua("custo")}</div>
          <small>Custo parcial</small>
          <strong>${totalCustos > 0 ? "R$ " + formatarNumeroBR(totalCustos, 2) : "--"}</strong>
        </div>

        <div class="info-box">
          <div class="info-box-icone info-box-icone-aqua" aria-hidden="true">${_iconeAqua("biometria")}</div>
          <small>Última biometria</small>
          <strong>${ultimaBiometria} g</strong>
        </div>

        <div class="info-box">
          <div class="info-box-icone info-box-icone-aqua" aria-hidden="true">${_iconeAqua("crescimento")}</div>
          <small>Média de crescimento</small>
          <strong>${mediaCrescimento}</strong>
        </div>

        <div class="info-box">
          <div class="info-box-icone info-box-icone-aqua" aria-hidden="true">${_iconeAqua("sobrevivencia")}</div>
          <small>Sobrevivência est.</small>
          <strong>${sobrevivenciaEstimada}</strong>
        </div>

        <div class="info-box">
          <div class="info-box-icone info-box-icone-aqua" aria-hidden="true">${_iconeAqua("fca")}</div>
          <small>FCA estimado</small>
          <strong>${fciEstimado}</strong>
          ${_fcaDataBio ? `<span class="info-box-nota">em ${formatarData(_fcaDataBio)}</span>` : ""}
        </div>

        <div class="info-box">
          <div class="info-box-icone info-box-icone-aqua" aria-hidden="true">${_iconeAqua("biomassa")}</div>
          <small>Biomassa estimada</small>
          <strong>${biomassaAtualStr}</strong>
        </div>

        <div class="info-box">
          <div class="info-box-icone info-box-icone-aqua" aria-hidden="true"><svg class="aqua-metrica" data-icone="custo-kg" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round" focusable="false"><path d="M40 55H8l6-35h30l3 15M21 20v-7a8 8 0 0 1 16 0v7"/><path d="M20 29v14m0-6 7-6m-7 6 7 6m11-11h-3a4 4 0 0 0 0 8h3m0-8v12q0 4-6 3"/><g transform="translate(29 29) scale(.53)"><circle cx="32" cy="32" r="21"/><path d="M39 23h-9a6 6 0 0 0 0 12h4a6 6 0 0 1 0 12h-9m7-28v32"/></g></svg></div>
          <small>Custo por quilo</small>
          <strong>${custoKgProduzidoStr}</strong>
        </div>
      </div>

      ${sobrevInconsistente ? `<div class="vv-alerta-inconsistencia">
        <svg viewBox="0 0 24 24"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
        <span>Sobrevivência estimada acima de 100% — verifique povoamento, ração, taxa alimentar, peso médio ou o cadastro das despescas.</span>
      </div>` : ""}

      <button class="vv-semana-btn" onclick="salvarScroll(); abrirResultadoSemana(${index})"><span>↗</span> Resultado da semana <span aria-hidden="true">›</span></button>
      <div class="vv-secao-lbl">Lançamentos</div>
      <div class="vv-manejo-grid">
        <button class="vv-manejo-btn" onclick="salvarScroll(); mostrarLancamentoRacao(${index})">
          <svg viewBox="0 0 24 24"><path d="M3 11h18M5 11a7 7 0 0 0 14 0"/><path d="M10 4c0 1.5-1 2.5-1 4h6c0-1.5-1-2.5-1-4"/></svg>
          <span>Ração</span>
        </button>
        <button class="vv-manejo-btn" onclick="salvarScroll(); abrirBiometria(${index})">
          <svg viewBox="0 0 24 24"><rect x="2" y="7" width="20" height="10" rx="1"/><line x1="6" y1="7" x2="6" y2="17"/><line x1="10" y1="7" x2="10" y2="12"/><line x1="14" y1="7" x2="14" y2="12"/><line x1="18" y1="7" x2="18" y2="17"/></svg>
          <span>Biometria</span>
        </button>
        <button class="vv-manejo-btn" onclick="salvarScroll(); abrirDespesca(${index})">
          <svg viewBox="0 0 24 24"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
          <!-- "parcial" no rótulo não é detalhe: o salvarDespesca grava
               tipo "Parcial" fixo, não existe caminho aqui para a despesca
               final. Um cliente leu "Lançar despesca", lançou a despesca do
               fim do ciclo por aqui, lançou de novo ao encerrar, e o ciclo
               fechou com o dobro de camarão. A despesca final é lançada em
               "Encerrar ciclo". -->
          <span>Despesca parcial</span>
        </button>
        <button class="vv-manejo-btn" onclick="salvarScroll(); abrirLancarCusto(${index})">
          <svg viewBox="0 0 24 24"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
          <span>Custo</span>
        </button>
      </div>

      <div class="vv-secao-lbl">Consultas e manejo</div>
      <div class="vv-consulta-grid">
        <button class="vv-consulta-btn" onclick="mostrarHistoricoDoViveiroDireto(${index})">
          <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
          Histórico
        </button>
        <button class="vv-consulta-btn" onclick="abrirManejoAutomatico(${index})">
          <svg viewBox="0 0 24 24"><path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/><circle cx="12" cy="12" r="3"/></svg>
          Manejo automático
        </button>
      </div>

      <div class="vv-secao-lbl">Ações de administração</div>
      <div class="vv-admin-row">
        <button class="vv-admin-btn vv-admin-amber" onclick="abrirEncerrarCiclo(${index})">
          <svg viewBox="0 0 24 24"><path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" y1="22" x2="4" y2="15"/></svg>
          <span>Encerrar ciclo</span>
        </button>
        <button class="vv-admin-btn vv-admin-cinza" onclick="reiniciarCiclo(${index})">
          <svg viewBox="0 0 24 24"><polyline points="23 4 23 10 17 10"/><path d="M20.49 9A9 9 0 0 0 5.64 5.64L1 10m22 4l-4.64 4.36A9 9 0 0 1 3.51 15"/></svg>
          <span>Reiniciar ciclo</span>
        </button>
        <button class="vv-admin-btn vv-admin-vermelho" onclick="confirmarExcluirViveiro(${index})">
          <svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M9 6V4h6v2"/></svg>
          <span>Excluir viveiro</span>
        </button>
      </div>

      <div id="confirmar-excluir-viveiro-${index}" style="display:none;margin:0 16px 10px;background:#fff5f5;border:1px solid #fca5a5;border-radius:10px;padding:9px 11px">
        <p style="margin:0 0 1px;font-size:12px;font-weight:700;color:#dc2626">Excluir "${_esc(viveiro.nome)}"?</p>
        <p style="margin:0 0 7px;font-size:10.5px;color:#7f1d1d;line-height:1.3">Os dados serão desativados (recuperáveis pelo suporte).</p>
        <div style="display:flex;gap:6px">
          <button class="ciclo-btn-excluir" style="flex:1" onclick="excluirViveiro(${index}, this)">Sim, excluir</button>
          <button class="ciclo-btn-relatorio" style="flex:1" onclick="document.getElementById('confirmar-excluir-viveiro-${index}').style.display='none'">Cancelar</button>
        </div>
      </div>

      <button class="botao-voltar-form" onclick="mostrarListaViveiros(posicaoNaLista(${index}))">Voltar</button>
    </div>
  `;

  // Marca os cards SEM dado (valor "--") para apagá-los visualmente — o painel
  // fica mais calmo até a biometria/estimativas existirem.
  area.querySelectorAll(".painel-info .info-box").forEach(box => {
    const v = (box.querySelector("strong")?.textContent || "").trim();
    if (v === "--" || v.startsWith("-- ")) box.classList.add("info-box-vazio");
  });

  _vvAjustarTitulo(area);
}

/*
 * Encolhe o nome do viveiro até caber numa linha só.
 *
 * O cabeçalho é ícone + nome + etiqueta de PLs na mesma linha, e sobra pouco
 * para o nome: num Android de 360px eram 90px. "VIVEIRO 3" não cabia e o
 * navegador quebrava no espaço — o número caía sozinho embaixo do nome. No
 * iPhone de 390px passava, e por isso o defeito parecia "coisa de Android".
 *
 * Mexer só na largura não resolve: medindo, com o cabeçalho compacto o
 * "Viveiro 3" passava a caber a 360px, mas "Berçário 2" continuava quebrando a
 * 390px. Largura só muda o nome a partir do qual quebra. Encolher a letra
 * resolve para qualquer nome em qualquer tela.
 *
 * Desce de 1 em 1 px até caber, com piso em 15px — abaixo disso o nome fica
 * ilegível. O nome que não couber nem aos 15px volta a quebrar em duas linhas,
 * de propósito: entre quebrar e cortar com reticências, quebrar é melhor,
 * porque o produtor continua lendo o nome inteiro. A quebra que ele reclamou
 * acontecia com "Viveiro 3", que cabe de sobra encolhendo um pouco.
 */
function _vvAjustarTitulo(area) {
  const t = (area || document).querySelector(".vv-titulo");
  if (!t) return;
  t.style.fontSize = "";                       // volta ao tamanho do CSS
  t.classList.remove("vv-titulo-quebra");
  const cheio = parseFloat(getComputedStyle(t).fontSize) || 22;
  // Sem layout (tela ainda não desenhada, aba em segundo plano) a medida vem
  // zerada e o laço encolheria o título à toa. Melhor deixar como está.
  if (!t.clientWidth) return;
  for (let px = Math.round(cheio); px >= 15; px--) {
    t.style.fontSize = px + "px";
    if (t.scrollWidth <= t.clientWidth) return;
  }
  t.classList.add("vv-titulo-quebra");         // nome comprido: quebra, não corta
}

// ═══ CATÁLOGO DE RAÇÕES ════════════════════════════════════════════════════════

// Tela intermediaria do botao "Rações / Insumos": escolhe ir para o catalogo
// de racoes (ja existe) ou para insumos (por enquanto um placeholder).
function abrirRacoesInsumos() {
  esconderMenu();
  const area = document.getElementById("area-gestao");
  area.innerHTML = `
    <div class="form-lancamento">
      <div class="form-topo">
        <div class="form-icone-circulo">
          <svg viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
        </div>
        <h2 class="form-titulo">Cadastrar rações e insumos</h2>
      </div>
      <div class="form-corpo">
        <div class="historico-opcoes-grid">
          <button class="botao-historico-opcao" onclick="abrirRacoesCatalogo()">
            <svg viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
            Rações
          </button>
          <button class="botao-historico-opcao" onclick="abrirCustosInsumos()">
            <svg viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>
            Insumos
          </button>
        </div>
        <div class="separador-ou"><span>ou</span></div>
        <button class="botao-voltar-form" onclick="voltarMenuGestao()">Voltar</button>
      </div>
    </div>
  `;
}

function abrirRacoesCatalogo() {
  esconderMenu();
  const area = document.getElementById("area-gestao");
  area.innerHTML = `
    <div class="form-lancamento">
      <div class="form-topo">
        <div class="form-icone-circulo">
          <svg viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
        </div>
        <h2 class="form-titulo">Rações</h2>
      </div>
      <div class="form-corpo">
        <div class="historico-opcoes-grid">
          <button class="botao-historico-opcao" onclick="abrirCadastrarTipoRacao()">
            <svg viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
            Cadastrar ração
          </button>
          <button class="botao-historico-opcao" onclick="abrirVerTiposRacao()">
            <svg viewBox="0 0 24 24"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
            Ver rações
          </button>
        </div>
        <div class="separador-ou"><span>ou</span></div>
        <button class="botao-voltar-form" onclick="voltarMenuGestao()">Voltar</button>
      </div>
    </div>
  `;
}

function abrirCadastrarTipoRacao() {
  const area = document.getElementById("area-gestao");
  area.innerHTML = `
    <div class="form-lancamento">
      <div class="form-topo">
        <div class="form-icone-circulo">
          <svg viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
        </div>
        <h2 class="form-titulo">Cadastrar Ração</h2>
      </div>
      <div class="form-corpo">
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
            <label>Nome da ração</label>
          </div>
          <input type="text" id="nomeTipoRacao" placeholder="Ex: Samaria Start T1">
        </div>
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
            <label>Peso do saco</label>
          </div>
          <div class="campo-input-unidade">
            <input type="text" inputmode="decimal" id="pesoSacoRacao" value="30" step="0.1" oninput="calcularPreviaSacoRacao()">
            <span class="campo-unidade">kg</span>
          </div>
        </div>
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
            <label>Valor do saco</label>
          </div>
          <div class="campo-input-unidade">
            <input type="text" inputmode="decimal" id="valorSacoRacao" placeholder="Ex: 120,00" onblur="formatarMoedaBlur(this); calcularPreviaSacoRacao()">
            <span class="campo-unidade">R$</span>
          </div>
        </div>
        <div id="previa-saco-racao" class="custo-por-grama-preview" style="display:none">
          Custo por kg: <strong id="previa-saco-racao-valor">—</strong>
        </div>
        <div id="erro-tipo-racao" style="display:none;background:#fef2f2;border:1px solid #fca5a5;border-radius:8px;padding:10px 12px;font-size:13px;color:#b91c1c;margin-bottom:4px"></div>
        <button class="botao-salvar" onclick="salvarTipoRacao()">
          <svg viewBox="0 0 24 24" style="width:18px;height:18px;stroke:white;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>
          Salvar
        </button>
        <div class="separador-ou"><span>ou</span></div>
        <button class="botao-voltar-form" onclick="abrirRacoesCatalogo()">Voltar</button>
      </div>
    </div>
  `;
}

function calcularPreviaSacoRacao() {
  const peso = parseDecimalBR(document.getElementById("pesoSacoRacao")?.value);
  const valor = parseMoedaBR(document.getElementById("valorSacoRacao")?.value);
  const div = document.getElementById("previa-saco-racao");
  const el = document.getElementById("previa-saco-racao-valor");
  if (div && el && peso > 0 && valor > 0) {
    el.textContent = `R$ ${formatarNumeroBR(valor / peso, 2)}/kg`;
    div.style.display = "block";
  } else if (div) {
    div.style.display = "none";
  }
}

function mostrarErroTipoRacao(msg) {
  const el = document.getElementById("erro-tipo-racao");
  if (el) { el.textContent = msg; el.style.display = "block"; }
}

async function salvarTipoRacao() {
  if (_bloqueioEdicao()) return;
  const botao = document.querySelector(".botao-salvar");
  if (botao?.disabled) return; // trava contra duplo toque (evita rações duplicadas)

  const nome = document.getElementById("nomeTipoRacao").value.trim();
  const pesoSacoKg = parseDecimalBR(document.getElementById("pesoSacoRacao").value);
  const valorSaco = parseMoedaBR(document.getElementById("valorSacoRacao").value);
  const erroEl = document.getElementById("erro-tipo-racao");
  if (erroEl) erroEl.style.display = "none";

  if (!nome) { mostrarErroTipoRacao("Digite o nome da ração."); return; }
  if (!pesoSacoKg || pesoSacoKg <= 0) { mostrarErroTipoRacao("Digite o peso do saco."); return; }
  if (!valorSaco || valorSaco <= 0) { mostrarErroTipoRacao("Digite o valor do saco."); return; }

  // Trava contra nome duplicado (mesmo nome = já existe; mude o nome para cadastrar outra)
  const nomeNorm = nome.toLowerCase();
  if (tiposRacao.some(t => (t.nome || "").trim().toLowerCase() === nomeNorm)) {
    mostrarErroTipoRacao(`Já existe uma ração chamada "${nome}". Use outro nome ou edite a existente.`);
    return;
  }

  const usuario = await pegarUsuarioLogado();
  if (!usuario) return;

  const custoPorKg = valorSaco / pesoSacoKg;
  const restaurar = _travarBotao(botao, "Salvando...");

  const { data: salvo, error } = await supabaseClient
    .from("tipos_racao")
    .insert([{ user_id: usuario.id, nome, peso_saco_kg: pesoSacoKg, valor_saco: valorSaco, custo_por_kg: custoPorKg }])
    .select();

  if (error) {
    restaurar();
    mostrarErroTipoRacao(
      error.code === "42P01"
        ? "Tabela 'tipos_racao' não existe. Execute o SQL no Supabase primeiro."
        : "Erro ao salvar: " + error.message
    );
    return;
  }

  tiposRacao.push({ id: salvo[0].id, nome, pesoSacoKg, valorSaco, custoPorKg });
  abrirVerTiposRacao();
}

function abrirVerTiposRacao() {
  const area = document.getElementById("area-gestao");

  if (tiposRacao.length === 0) {
    area.innerHTML = `
      <div class="form-lancamento">
        <div class="form-topo">
          <div class="form-icone-circulo">
            <svg viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
          </div>
          <h2 class="form-titulo">Rações Cadastradas</h2>
        </div>
        <div class="form-corpo">
          <div class="viveiro-sem-ciclo-msg">
            <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
            <span>Nenhuma ração cadastrada ainda.</span>
          </div>
          <button class="botao-voltar-form" onclick="abrirRacoesCatalogo()">Voltar</button>
        </div>
      </div>
    `;
    return;
  }

  area.innerHTML = `
    <div class="form-lancamento">
      <div class="form-topo">
        <div class="form-icone-circulo">
          <svg viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
        </div>
        <h2 class="form-titulo">Rações Cadastradas</h2>
      </div>
      <div class="form-corpo">
        <div class="lista-produtos">
          ${tiposRacao.map((t, i) => ({ t, i })).sort((a, b) => a.t.nome.localeCompare(b.t.nome, "pt-BR", { sensitivity: "base" })).map(({ t, i }) => `
            <div class="produto-item" id="tipo-racao-item-${i}">
              <div class="produto-info">
                <span class="produto-nome">${_esc(t.nome)}</span>
                <span class="produto-detalhe">${formatarNumeroBR(t.pesoSacoKg, 0)} kg/saco · R$ ${formatarNumeroBR(t.valorSaco, 2)}/saco · R$ ${formatarNumeroBR(t.custoPorKg, 2)}/kg</span>
              </div>
              <span class="col-acoes">
                <button class="botao-editar" onclick="abrirEdicaoTipoRacao(${i})">✏️</button>
                <button class="botao-editar botao-excluir" onclick="confirmarExcluirTipoRacao(${i})">🗑️</button>
              </span>
            </div>
          `).join("")}
        </div>
        <button class="botao-voltar-form" onclick="abrirRacoesCatalogo()">Voltar</button>
      </div>
    </div>
  `;
}

function confirmarExcluirTipoRacao(i) {
  const item = document.getElementById(`tipo-racao-item-${i}`);
  if (!item) return;
  item.innerHTML = `
    <div class="confirmar-exclusao-custo">
      <span>Excluir <strong>${_esc(tiposRacao[i].nome)}</strong>?</span>
      <div style="display:flex;gap:8px;margin-top:8px">
        <button class="ciclo-btn-excluir" style="flex:1" onclick="excluirTipoRacao(${i}, this)">Sim, excluir</button>
        <button class="ciclo-btn-relatorio" style="flex:1" onclick="abrirVerTiposRacao()">Cancelar</button>
      </div>
    </div>
  `;
}

async function excluirTipoRacao(i, botao) {
  if (_bloqueioEdicao()) return;
  if (botao?.disabled) return;
  // Trava: ração com lançamentos no ciclo atual não pode sair do catálogo —
  // o custo derivado (preço × kg) zeraria os kg já lançados dela.
  const emUso = viveiros.some(v => (v.racoes || []).some(r => r.tipoRacaoId === tiposRacao[i].id));
  if (emUso) {
    _toastErro("Esta ração tem lançamentos no ciclo atual e não pode ser excluída (o custo dos lançamentos zeraria).");
    return;
  }
  const restaurar = _travarBotao(botao, "Excluindo...");
  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurar(); return; }
  const { error } = await supabaseClient.from("tipos_racao").delete().eq("id", tiposRacao[i].id).eq("user_id", usuario.id);
  if (error) { restaurar(); _toastErro("Erro ao excluir: " + error.message); return; }
  tiposRacao.splice(i, 1);
  _montarCustoRacaoVirtual(); // catálogo mudou custo derivado atualiza
  abrirVerTiposRacao();
}

function abrirEdicaoTipoRacao(i) {
  const t = tiposRacao[i];
  const area = document.getElementById("area-gestao");
  area.innerHTML = `
    <div class="form-lancamento">
      <div class="form-topo">
        <div class="form-icone-circulo">
          <svg viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
        </div>
        <h2 class="form-titulo">Editar Ração</h2>
      </div>
      <div class="form-corpo">
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
            <label>Nome da ração</label>
          </div>
          <input type="text" id="editNomeTipoRacao" value="${_attr(t.nome)}">
        </div>
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
            <label>Peso do saco</label>
          </div>
          <div class="campo-input-unidade">
            <input type="text" inputmode="decimal" id="editPesoSacoRacao" value="${t.pesoSacoKg}" step="0.1">
            <span class="campo-unidade">kg</span>
          </div>
        </div>
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
            <label>Valor do saco</label>
          </div>
          <div class="campo-input-unidade">
            <input type="text" inputmode="decimal" id="editValorSacoRacao" value="${t.valorSaco.toLocaleString('pt-BR', {minimumFractionDigits:2,maximumFractionDigits:2})}" onblur="formatarMoedaBlur(this)">
            <span class="campo-unidade">R$</span>
          </div>
        </div>
        <div class="aviso-reajuste">
          <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><line x1="12" y1="8" x2="12" y2="13"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
          <span>O preço novo vale para os <b>próximos lançamentos</b>. O que já foi lançado mantém o preço do dia, e o custo dos ciclos não muda.</span>
        </div>
        <div id="erro-edit-tipo-racao" style="display:none;background:#fef2f2;border:1px solid #fca5a5;border-radius:8px;padding:10px 12px;font-size:13px;color:#b91c1c;margin-bottom:4px"></div>
        <button class="botao-salvar" onclick="salvarEdicaoTipoRacao(${i})">
          <svg viewBox="0 0 24 24" style="width:18px;height:18px;stroke:white;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>
          Salvar
        </button>
        <div class="separador-ou"><span>ou</span></div>
        <button class="botao-voltar-form" onclick="abrirVerTiposRacao()">Voltar</button>
      </div>
    </div>
  `;
}

async function salvarEdicaoTipoRacao(i) {
  if (_bloqueioEdicao()) return;
  const botao = document.querySelector(".botao-salvar");
  if (botao?.disabled) return; // trava contra duplo toque
  const nome = document.getElementById("editNomeTipoRacao").value.trim();
  const pesoSacoKg = parseDecimalBR(document.getElementById("editPesoSacoRacao").value);
  const valorSaco = parseMoedaBR(document.getElementById("editValorSacoRacao").value);
  const erroEl = document.getElementById("erro-edit-tipo-racao");
  const _erroEdit = (msg) => { if (erroEl) { erroEl.textContent = msg; erroEl.style.display = "block"; } };
  if (erroEl) erroEl.style.display = "none";

  if (!nome || !(pesoSacoKg > 0) || !(valorSaco > 0)) { _erroEdit("Preencha nome, peso e valor (maiores que zero)."); return; }

  const custoPorKg = valorSaco / pesoSacoKg;
  const restaurar = _travarBotao(botao, "Salvando...");
  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurar(); return; }

  const { error } = await supabaseClient.from("tipos_racao")
    .update({ nome, peso_saco_kg: pesoSacoKg, valor_saco: valorSaco, custo_por_kg: custoPorKg })
    .eq("id", tiposRacao[i].id).eq("user_id", usuario.id);

  restaurar();
  if (error) { _erroEdit("Erro ao salvar: " + error.message); return; }

  tiposRacao[i] = { ...tiposRacao[i], nome, pesoSacoKg, valorSaco, custoPorKg };
  _montarCustoRacaoVirtual(); // preço mudou custo derivado atualiza na hora
  abrirVerTiposRacao();
}

// ═══ LANÇAMENTOS DE RAÇÃO ══════════════════════════════════════════════════════

// Custo estimado de um lancamento de racao: quilos consumidos x custo por kg
// do tipo de racao escolhido. Devolve null quando falta dado (nao mostra caixa).
// Funcao pura -> tem teste.
function _custoRacaoEstimado(consumoKg, custoPorKg) {
  return (consumoKg > 0 && custoPorKg > 0) ? consumoKg * custoPorKg : null;
}

// Atualiza a caixa "Custo estimado" ao vivo, conforme a pessoa escolhe o tipo
// de racao e digita os quilos. So aparece com tipo (que tem preco) + consumo.
function _calcCustoRacao() {
  const div = document.getElementById("previa-custo-racao");
  const el = document.getElementById("previa-custo-racao-valor");
  if (!div || !el) return;
  const consumo = parseDecimalBR(document.getElementById("consumoRacao")?.value);
  const sel = document.getElementById("tipoRacaoSelect");
  const idx = sel && sel.value !== "" ? Number(sel.value) : -1;
  const tipo = idx >= 0 ? tiposRacao[idx] : null;
  const custo = tipo ? _custoRacaoEstimado(consumo, tipo.custoPorKg) : null;
  if (custo !== null) {
    el.textContent = "R$ " + formatarNumeroBR(custo, 2);
    div.style.display = "block";
  } else {
    div.style.display = "none";
  }
  _calcTotalRacao();
}

// Abre/fecha o bloco da 2ª ração (transição). Ao fechar, limpa os campos dela.
function _racaoToggleSegunda(mostrar) {
  const bloco = document.getElementById("racao-2-bloco");
  const btn = document.getElementById("racao-btn-add2");
  if (!bloco) return;
  bloco.style.display = mostrar ? "block" : "none";
  if (btn) btn.style.display = mostrar ? "none" : "flex";
  // Com duas rações, o primeiro campo vira "1ª ração" pra ficar claro o par.
  const lbl1 = document.getElementById("lbl-tipo-racao1");
  if (lbl1) lbl1.textContent = mostrar ? "1ª ração" : "Tipo de ração";
  if (!mostrar) {
    const c2 = document.getElementById("consumoRacao2"); if (c2) c2.value = "";
    const t2 = document.getElementById("tipoRacaoSelect2"); if (t2) t2.value = "";
  }
  _calcTotalRacao();
}

// Mostra o total do dia (1ª + 2ª) quando o bloco da 2ª está aberto.
function _calcTotalRacao() {
  const tot = document.getElementById("racao-total-dia");
  if (!tot) return;
  const bloco = document.getElementById("racao-2-bloco");
  const aberto = bloco && bloco.style.display === "block";
  const c1 = parseDecimalBR(document.getElementById("consumoRacao")?.value);
  const c2 = parseDecimalBR(document.getElementById("consumoRacao2")?.value);
  if (!aberto || isNaN(c2)) { tot.style.display = "none"; return; }
  const v1 = isNaN(c1) ? 0 : c1, v2 = c2;
  const soma = v1 + v2;
  const _n = (x) => formatarNumeroBR(x, x % 1 === 0 ? 0 : 2);
  tot.innerHTML = `
    <div class="racao-total-txt">
      <span class="lbl">Total do dia</span>
      <span class="sub">${_n(v1)} + ${_n(v2)} kg</span>
    </div>
    <span class="val">${_n(soma)} kg</span>`;
  tot.style.display = "flex";
}

// Usa a data do lançamento, não a ordem em que a consulta devolveu as linhas.
// Se a última ração saiu do catálogo (ou não foi especificada), não adivinha.
function _ultimaRacaoIndex(viveiro, catalogo = tiposRacao) {
  const ultima = (viveiro?.racoes || []).reduce((atual, r) =>
    r.data && (!atual || r.data > atual.data) ? r : atual, null);
  return ultima?.tipoRacaoId ? catalogo.findIndex(t => t.id === ultima.tipoRacaoId) : -1;
}

function _sugerirUltimaRacao(index) {
  const select = document.getElementById("tipoRacaoSelect");
  if (!select) return;
  const tipo = _ultimaRacaoIndex(viveiros[index]);
  select.value = tipo >= 0 ? String(tipo) : "";
  _calcCustoRacao();
}

// Data (AAAA-MM-DD) do último lançamento de ração de um viveiro, pela data.
function _ultimaRacaoData(viveiro) {
  const ultima = (viveiro?.racoes || []).reduce((atual, r) =>
    r.data && (!atual || r.data > atual.data) ? r : atual, null);
  return ultima?.data || null;
}

// Dias corridos entre uma data (AAAA-MM-DD) e hoje. Funcao pura -> tem teste.
function _diasDesde(ymd, hojeYmd = _hojeLocal()) {
  if (!ymd) return null;
  return Math.round((_parseDataLocal(hojeYmd) - _parseDataLocal(ymd)) / 86400000);
}

// Primeiro dia AINDA EM ABERTO para lançar ração num viveiro: o dia seguinte ao
// último lançamento ou, quando o ciclo ainda não tem ração nenhuma, o próprio dia
// do povoamento — que é o primeiro dia que a trava de data libera. Fonte única do
// destino da etiqueta: o texto e o toque leem daqui. Função pura -> tem teste.
function _proximoDiaRacao(viveiro) {
  const ultima = _ultimaRacaoData(viveiro);
  if (ultima) return _maAddDias(ultima, 1);
  const povo = viveiro && viveiro.dataPovoamento ? String(viveiro.dataPovoamento).slice(0, 10) : "";
  return povo || null;
}

// Etiqueta embaixo do campo de data: diz de onde o viveiro está parado (último
// lançamento, ou o povoamento quando o ciclo ainda não tem ração) e há quantos
// dias. Tocar joga a data para o primeiro dia em aberto, pra continuar sem cair
// em data duplicada nem antes do povoamento.
function _atualizarChipUltimoRacao(index) {
  const box = document.getElementById("racao-ultimo-chip");
  if (!box) return;
  const v = viveiros[index];
  const dt = _ultimaRacaoData(v);
  const povo = v && v.dataPovoamento ? String(v.dataPovoamento).slice(0, 10) : "";
  const ref = dt || povo;          // a data que a etiqueta mostra
  const alvo = _proximoDiaRacao(v); // pra onde o toque leva
  if (!ref || !alvo) { box.innerHTML = ""; return; }
  // A trava não deixa lançar no futuro: se o próximo dia em aberto já passou de
  // hoje, não há o que oferecer (o ciclo está em dia).
  if (alvo > _hojeLocal()) { box.innerHTML = ""; return; }
  const dias = _diasDesde(ref);
  const quando = dias <= 0 ? "hoje" : dias === 1 ? "ontem" : `há ${dias} dias`;
  const rotulo = dt ? "Último" : "Povoamento";
  const acao = dt ? "toque para continuar" : "toque para começar";
  box.innerHTML = `<button type="button" onclick="_continuarDoUltimo(${index})" style="width:100%;margin-top:8px;display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;justify-content:center;text-align:center;line-height:1.35;background:#fef2f2;border:1px solid #fecaca;color:#b91c1c;border-radius:10px;padding:9px 12px;font-size:12px;font-weight:600;cursor:pointer">
    <span style="display:inline-flex;align-items:center;gap:6px"><svg viewBox="0 0 24 24" style="width:15px;height:15px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;flex-shrink:0"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>${rotulo}: <b>${formatarData(ref)}</b> (${quando})</span>
    <span style="opacity:.85">· ${acao}</span>
  </button>`;
}

function _continuarDoUltimo(index) {
  const alvo = _proximoDiaRacao(viveiros[index]);
  if (!alvo) return;
  const el = document.getElementById("dataRacao");
  if (el) el.value = alvo;
  // Cumpriu o papel (levou você pra onde parou): some enquanto você lança. Só
  // reaparece se sair e voltar ao formulário (ele é remontado na abertura).
  const box = document.getElementById("racao-ultimo-chip");
  if (box) box.innerHTML = "";
  _calcCustoRacao();
}

// Troca de viveiro na tela geral: atualiza a ração sugerida E a etiqueta do
// último lançamento daquele viveiro.
function _racaoTrocarViveiro(v) {
  _sugerirUltimaRacao(v);
  _atualizarChipUltimoRacao(Number(v));
}

function mostrarLancamentoRacao(indexSelecionado = "") {
  if (indexSelecionado === "") esconderMenu();
  const area = document.getElementById("area-gestao");
  const dentroDoViveiro = indexSelecionado !== "";
  const viveirosCicloAtivo = viveiros.filter(v => v.dataPovoamento);

  if (viveiros.length === 0) {
    area.innerHTML = `
      <div class="resultado-box">
        <p>Nenhum viveiro cadastrado</p>
        <span>Cadastre um viveiro antes de lançar ração.</span>
      </div>
    `;
    return;
  }

  if (!dentroDoViveiro && viveirosCicloAtivo.length === 0) {
    area.innerHTML = `
      <div class="form-lancamento racao-form-v2">
        <div class="form-topo">
          <div class="form-icone-circulo">
            <svg viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
          </div>
          <h2 class="form-titulo">Lançar ração</h2><p class="racao-subtitulo">Registre a alimentação do viveiro.</p>
        </div>
        <div class="viveiro-sem-ciclo-msg">
          <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
          <span>Nenhum viveiro com ciclo ativo. Inicie um ciclo antes de lançar ração.</span>
        </div>
        <button class="botao-voltar-form" onclick="voltarMenuGestao()">Voltar</button>
      </div>
    `;
    return;
  }

  const hoje = _hojeLocal();

  area.innerHTML = `
    <div class="form-lancamento racao-form-v2">
      <div class="form-topo">
        <div class="form-icone-circulo">
          <svg viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
        </div>
        ${dentroDoViveiro ? `<span class="form-caption">${abreviarViveiro(viveiros[indexSelecionado].nome)}</span>` : ""}
        <h2 class="form-titulo">Lançar ração</h2><p class="racao-subtitulo">Registre a alimentação do viveiro.</p>
      </div>
      <div class="form-corpo">
        ${!dentroDoViveiro ? `
          <div class="campo-form">
            <div class="campo-label">
              <svg class="campo-icone" viewBox="0 0 24 24"><ellipse cx="12" cy="9" rx="9" ry="4"/><path d="M3 9v5c0 2.2 4 4 9 4s9-1.8 9-4V9"/></svg>
              <label for="viveiroRacao">Viveiro</label>
            </div>
            <select id="viveiroRacao" onchange="_racaoTrocarViveiro(this.value)">
              ${viveiros.map((v, i) => v.dataPovoamento ? `<option value="${i}">${_esc(v.nome)}</option>` : "").join("")}
            </select>
          </div>
        ` : ""}

        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            <label for="dataRacao">Data</label>
          </div>
          <input type="date" id="dataRacao" value="${hoje}">
          <div id="racao-ultimo-chip"></div>
        </div>

        ${tiposRacao.length > 0 ? `
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
            <label for="tipoRacaoSelect" id="lbl-tipo-racao1">Tipo de ração</label>
          </div>
          <select id="tipoRacaoSelect" onchange="_calcCustoRacao()">
            <option value="">— Não especificado —</option>
            ${tiposRacao.map((t, i) => `<option value="${i}">${_esc(t.nome)}</option>`).join("")}
          </select>
        </div>
        ` : ""}
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="M7 21h10"/><path d="M12 3v18"/><path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/></svg>
            <label for="consumoRacao">Quantidade oferecida</label>
          </div>
          <div class="campo-input-unidade">
            <input type="text" inputmode="decimal" id="consumoRacao" placeholder="Ex: 50" oninput="document.getElementById('msg-racao-erro')&&(document.getElementById('msg-racao-erro').style.display='none');_calcCustoRacao()">
            <span class="campo-unidade">kg</span>
          </div>
        </div>

        <div id="previa-custo-racao" class="racao-custo-box" style="display:none">
          <svg viewBox="0 0 24 24"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
          <span>Custo estimado</span>
          <b id="previa-custo-racao-valor">—</b>
        </div>

        <div id="racao-2-area">
          <button type="button" class="racao-add-segunda" id="racao-btn-add2" onclick="_racaoToggleSegunda(true)">
            <svg viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
            Adicionar 2ª ração · transição
          </button>
          <div id="racao-2-bloco" class="racao-2bloco" style="display:none">
            <div class="racao-2topo">
              <span class="racao-2tag"><i>2</i> 2ª ração · transição</span>
              <button type="button" class="racao-2remover" onclick="_racaoToggleSegunda(false)">✕ remover</button>
            </div>
            ${tiposRacao.length > 0 ? `
            <div class="campo-form">
              <div class="campo-label"><svg class="campo-icone" viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg><label for="tipoRacaoSelect2">Tipo de ração</label></div>
              <select id="tipoRacaoSelect2"><option value="">— Selecione —</option>${tiposRacao.map((t, i) => `<option value="${i}">${_esc(t.nome)}</option>`).join("")}</select>
            </div>` : ""}
            <div class="campo-form">
              <div class="campo-label"><svg class="campo-icone" viewBox="0 0 24 24"><path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="M7 21h10"/><path d="M12 3v18"/><path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/></svg><label for="consumoRacao2">Quantidade oferecida</label></div>
              <div class="campo-input-unidade"><input type="text" inputmode="decimal" id="consumoRacao2" placeholder="Ex: 20" oninput="_calcTotalRacao()"><span class="campo-unidade">kg</span></div>
            </div>
          </div>
          <div id="racao-total-dia" class="racao-total-box" style="display:none"></div>
        </div>

        <div id="msg-racao-erro" style="display:none;color:#e53e3e;background:#fff5f5;border:1px solid #feb2b2;border-radius:8px;padding:10px 14px;font-size:14px;margin-bottom:8px;"></div>


        <button class="botao-salvar" onclick="_executarSalvamento(this, () => salvarLancamentoRacao(${dentroDoViveiro ? indexSelecionado : ""}))">
          <svg viewBox="0 0 24 24" style="width:18px;height:18px;stroke:white;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>
          Salvar lançamento
        </button>
        
        <button class="botao-voltar-form" onclick="${dentroDoViveiro ? `abrirViveiro(${indexSelecionado}); restaurarScroll()` : "voltarMenuGestao()"}">
          Voltar
        </button>
      </div>
    </div>
  `;
  const _idxRac = dentroDoViveiro ? indexSelecionado : Number(document.getElementById("viveiroRacao")?.value);
  _sugerirUltimaRacao(dentroDoViveiro ? indexSelecionado : document.getElementById("viveiroRacao")?.value);
  _atualizarChipUltimoRacao(_idxRac);
}

async function salvarLancamentoRacao(indexDireto = "") {
  const botao = document.querySelector(".botao-salvar");
  if (botao?.disabled) return; // trava contra duplo toque

  const index =
    indexDireto !== ""
      ? indexDireto
      : document.getElementById("viveiroRacao").value;
  if (_bloqueioViveiro(index)) return;

  const data = document.getElementById("dataRacao").value;
  const racao = parseDecimalBR(document.getElementById("consumoRacao").value);

  const erroDiv = document.getElementById("msg-racao-erro");
  const mostrarErroRacao = (msg) => { if (erroDiv) { erroDiv.textContent = msg; erroDiv.style.display = "block"; } };
  if (erroDiv) erroDiv.style.display = "none";

  if (!data || isNaN(racao) || racao < 0) {
    mostrarErroRacao("Preencha a data e a quantidade (pode ser 0 para dia sem ração).");
    return;
  }
  const _eDataR = _erroDataCiclo(viveiros[index], data, true);
  if (_eDataR) { mostrarErroRacao(_eDataR); return; }

  // ── Monta a 1ª e, se o bloco estiver aberto, a 2ª ração (transição) ──
  const _tipoSel = (selId) => {
    const el = document.getElementById(selId);
    const v = el ? el.value : "";
    const t = (v !== "" && v !== undefined && v !== null) ? tiposRacao[v] : null;
    return { nome: t ? t.nome : null, id: t ? t.id : null, custoPorKg: t ? (Number(t.custoPorKg) || null) : null };
  };
  const _t1 = _tipoSel("tipoRacaoSelect");
  // custoKg: o preço do catálogo AGORA, congelado no lançamento. Reajuste
  // futuro do preço não mexe mais neste dia.
  const lancamentos = [{ racao, nome: _t1.nome, tipoId: _t1.id, custoKg: _t1.custoPorKg || null }];

  const _bloco2 = document.getElementById("racao-2-bloco");
  if (_bloco2 && _bloco2.style.display === "block") {
    const racao2 = parseDecimalBR(document.getElementById("consumoRacao2")?.value);
    const _t2 = _tipoSel("tipoRacaoSelect2");
    if (isNaN(racao2) || racao2 < 0) { mostrarErroRacao("Preencha a quantidade da 2ª ração (ou remova-a)."); return; }
    if (!_t1.id || !_t2.id) { mostrarErroRacao("Com 2 rações, escolha o tipo de cada uma."); return; }
    if (_t1.id === _t2.id) { mostrarErroRacao("As duas rações têm o mesmo tipo. Escolha tipos diferentes."); return; }
    lancamentos.push({ racao: racao2, nome: _t2.nome, tipoId: _t2.id, custoKg: _t2.custoPorKg || null });
  }

  // Não duplicar: bloqueia se já existe ração do MESMO tipo nessa data (agora
  // permite 2 rações no mesmo dia, desde que sejam de tipos diferentes).
  for (const l of lancamentos) {
    const dup = (viveiros[index].racoes || []).some(r =>
      String(r.data).substring(0, 10) === data && (r.tipoRacaoId || null) === (l.tipoId || null));
    if (dup) {
      mostrarErroRacao(`Já existe ${l.nome ? `a ração "${l.nome}"` : "um lançamento"} em ${formatarData(data)}. Edite o existente.`);
      return;
    }
  }

  // Feedback imediato + trava do botão (antes de qualquer await)
  const restaurar = _travarBotao(botao, "Salvando...");

  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurar(); return; }

  if (!viveiros[index].racoes) viveiros[index].racoes = [];

  const _linhas = lancamentos.map(l => ({
    viveiro_id: viveiros[index].id,
    data: data,
    racao: l.racao,
    user_id: usuario.id,
    nome_racao: l.nome,
    tipo_racao_id: l.tipoId,
    custo_por_kg: l.custoKg,   // congela o preço do dia
  }));

  let { data: racaoSalva, error } = await supabaseClient
    .from("racoes")
    .insert(_linhas)
    .select();

  // Banco ainda sem a coluna do preço: salva o lançamento assim mesmo. O
  // custo continua saindo do catálogo, como era antes — melhor do que não
  // deixar lançar ração.
  if (error && _erroColunaCustoRacao(error)) {
    ({ data: racaoSalva, error } = await supabaseClient
      .from("racoes")
      .insert(_semCustoPorKg(_linhas))
      .select());
  }

  if (error) {
    console.log(error);
    mostrarErroRacao("Erro ao salvar: " + error.message);
    restaurar();
    return;
  }

  // Casa cada id salvo com o lançamento pelo TIPO (único por dia), para não
  // trocar id↔ração caso o banco devolva as linhas fora de ordem.
  lancamentos.forEach(l => {
    const row = (racaoSalva || []).find(r => (r.tipo_racao_id || null) === (l.tipoId || null));
    viveiros[index].racoes.push({
      id: row ? row.id : undefined,
      data: data,
      racao: l.racao,
      nomeRacao: l.nome,
      tipoRacaoId: l.tipoId,
      custoPorKg: l.custoKg,
    });
  });

  const racaoTotal = lancamentos.reduce((s, l) => s + Number(l.racao), 0);

  // Custo de ração é DERIVADO: preço do catálogo × kg lançados no ciclo.
  // Nada é gravado na tabela de custos — só recalcula o registro em memória.
  _montarCustoRacaoVirtual();

  // Protocolos automáticos atrelados à ração (ex.: potássio por kg)
  // Protegido: nunca pode quebrar o lançamento de ração nem o feedback.
  let _protAplicados = [], _protFalhas = [];
  try {
    const _pr = await _aplicarProtocolosRacao(index, racaoTotal, data);
    _protAplicados = _pr.aplicados || []; _protFalhas = _pr.falhas || [];
  } catch (e) { console.log("Protocolo ração:", e); _protFalhas = ["protocolo automático"]; }

  // Mostra mensagem de sucesso e avança a data para o dia seguinte (sequência)
  const [ay, am, ad] = data.split("-").map(Number);
  const prox = new Date(ay, am - 1, ad + 1);
  const proxStr = `${prox.getFullYear()}-${String(prox.getMonth() + 1).padStart(2, "0")}-${String(prox.getDate()).padStart(2, "0")}`;
  // Guarda contra a tela ter mudado durante o await: sem isto, um getElementById
  // nulo estouraria antes do restaurar() e o botão ficaria preso em "Salvando...".
  const _dataRacaoEl = document.getElementById("dataRacao"); if (_dataRacaoEl) _dataRacaoEl.value = proxStr;
  // A quantidade PERMANECE após salvar (não limpa): lançando rações atrasadas, a
  // data avança sozinha e a mesma quantidade fica pronta pra repetir no próximo
  // dia. É só um campo na tela — fechar e reabrir o app zera naturalmente.
  // A etiqueta "último lançamento" some assim que você começa a lançar (só volta
  // se sair e reabrir o formulário).
  const _chipUltEl = document.getElementById("racao-ultimo-chip"); if (_chipUltEl) _chipUltEl.innerHTML = "";
  restaurar();

  // Aviso FLUTUANTE, não embutido no formulário. O bloco antigo entrava na
  // página e empurrava o "Salvar lançamento" para baixo; lançando ração em
  // sequência, o botão trocava de lugar entre um toque e o outro e o dedo caía
  // no lugar errado. O flutuante não ocupa espaço, então nada se mexe.
  // O nome do viveiro vai no aviso pra confirmar de olho onde entrou.
  _toastSucesso(`Ração lançada no ${viveiros[index].nome}!`);

  // Avisa quais protocolos automáticos entraram junto (custo já lançado)
  if (_protAplicados.length) {
    const txt = _protAplicados.map(a => `${_esc(a.nome)} (${_fmtQtdCusto(a.quantidadeG)})`).join(", ");
    setTimeout(() => _toastSucesso("Protocolo aplicado: " + txt), 500);
  }
  // Não deixa o custo automático falhar calado: a ração entrou, mas o insumo do
  // protocolo não — avisa pra pessoa relançar quando a internet voltar.
  if (_protFalhas.length) {
    setTimeout(() => _toastErro("Ração salva, mas o custo automático de " + _protFalhas.join(", ") + " não entrou. Confira a conexão e relance o protocolo."), 900);
  }
}

// ═══ BIOMETRIAS ════════════════════════════════════════════════════════════════

// Peso medio de uma biometria: pesa-se uma amostra e conta-se quantos camaroes
// ha nela (250 g / 30 = 8,33 g). Devolve null quando falta dado, para a tela
// nao sobrescrever um peso medio digitado a mao. Funcao pura -> tem teste.
function _pesoMedioAmostra(amostraG, qtd) {
  return (amostraG > 0 && qtd > 0) ? amostraG / qtd : null;
}

// Preenche o campo "Peso medio" ao vivo enquanto a pessoa digita amostra e
// quantidade. O campo continua editavel: quem ja sabe a media digita direto
// (deixando amostra/quantidade em branco).
function _calcPesoMedioBio() {
  const amostra = parseDecimalBR(document.getElementById("amostraBiometria").value);
  const qtd = parseDecimalBR(document.getElementById("qtdBiometria").value);
  const campo = document.getElementById("gramaturaBiometria");
  if (!campo) return;
  const pm = _pesoMedioAmostra(amostra, qtd);
  if (pm !== null) {
    // Calculou: preenche e marca que o valor veio da amostra (automatico).
    campo.value = formatarNumeroBR(pm, 2);
    campo.dataset.auto = "1";
  } else if (campo.dataset.auto === "1") {
    // Apagou a amostra ou a quantidade e o valor era automatico: limpa, para
    // nao salvar um peso medio velho. Se a pessoa digitou a media a mao
    // (dataset.auto vazio), respeita e nao apaga.
    campo.value = "";
    campo.dataset.auto = "";
  }
}

function abrirBiometria(index) {
  const viveiro = viveiros[index];
  const area = document.getElementById("area-gestao");
  const hoje = _hojeLocal();

  area.innerHTML = `
    <div class="form-lancamento">
      <div class="form-topo">
        <div class="form-icone-circulo">
          <svg viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="12" rx="2"/><line x1="6" y1="10" x2="6" y2="14"/><line x1="10" y1="10" x2="10" y2="12"/><line x1="14" y1="10" x2="14" y2="12"/><line x1="18" y1="10" x2="18" y2="14"/></svg>
        </div>
        <span class="form-caption">${abreviarViveiro(viveiro.nome)}</span>
        <h2 class="form-titulo">Lançar Biometria</h2>
      </div>
      <div class="form-corpo">
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            <label>Data da biometria</label>
          </div>
          <input type="date" id="dataBiometria" value="${hoje}">
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:12px">
          <div class="campo-form">
            <div class="campo-label">
              <svg class="campo-icone" viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
              <label>Peso da amostra</label>
            </div>
            <div class="campo-input-unidade">
              <input type="text" inputmode="decimal" id="amostraBiometria" placeholder="Ex: 250" oninput="_calcPesoMedioBio()">
              <span class="campo-unidade">g</span>
            </div>
          </div>
          <div class="campo-form">
            <div class="campo-label">
              <svg class="campo-icone" viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>
              <label>Qtd de camarões</label>
            </div>
            <input type="text" inputmode="numeric" id="qtdBiometria" placeholder="Ex: 30" oninput="this.value=this.value.replace(/[^0-9]/g,'');_calcPesoMedioBio()">
          </div>
        </div>

        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="12" rx="2"/><line x1="6" y1="10" x2="6" y2="14"/><line x1="10" y1="10" x2="10" y2="12"/><line x1="14" y1="10" x2="14" y2="12"/><line x1="18" y1="10" x2="18" y2="14"/></svg>
            <label>Peso médio</label>
          </div>
          <div class="campo-input-unidade">
            <input type="text" inputmode="decimal" id="gramaturaBiometria" placeholder="Ex: 10,5" oninput="this.dataset.auto=''">
            <span class="campo-unidade">g</span>
          </div>
          <p style="font-size:12px;color:#6b7280;margin:6px 2px 0">Calcula sozinho pela amostra ÷ quantidade — você também pode digitar direto.</p>
        </div>

        <div id="msg-bio-erro" style="display:none;color:#ef4444;font-size:13px;margin:4px 0 8px;text-align:center;font-weight:500"></div>

        <button class="botao-salvar" onclick="_executarSalvamento(this, () => salvarBiometria(${index}))">
          <svg viewBox="0 0 24 24" style="width:18px;height:18px;stroke:white;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>
          Salvar biometria
        </button>
        <div class="separador-ou"><span>ou</span></div>
        <button class="botao-voltar-form" onclick="abrirViveiro(${index}); restaurarScroll()">
          Voltar
        </button>
      </div>
    </div>
  `;
}

async function salvarBiometria(index) {
  if (_bloqueioViveiro(index)) return;
  const botao = document.querySelector(".botao-salvar");
  if (botao?.disabled) return; // trava contra duplo toque

  const data = document.getElementById("dataBiometria").value;
  const gramaturaRaw = document.getElementById("gramaturaBiometria").value.trim().replace(",", ".");
  const gramatura = parseFloat(gramaturaRaw);
  const msgErro = document.getElementById("msg-bio-erro");

  const mostrarErroBio = (msg) => { if (msgErro) { msgErro.textContent = msg; msgErro.style.display = "block"; } };
  if (msgErro) msgErro.style.display = "none";

  // !(x > 0) rejeita vazio, zero, negativo E NaN de uma vez (peso de camarão
  // negativo estragaria biomassa, FCA e sobrevivência).
  if (!data || !(gramatura > 0)) {
    mostrarErroBio("Preencha a data e uma gramatura maior que zero.");
    return;
  }
  const _eDataB = _erroDataCiclo(viveiros[index], data, true);
  if (_eDataB) { mostrarErroBio(_eDataB); return; }

  const dataDuplicada = (viveiros[index].biometrias || []).some(b => b.data === data);
  if (dataDuplicada) {
    mostrarErroBio("Já existe uma biometria nessa data. Edite ou exclua a existente.");
    return;
  }

  const restaurar = _travarBotao(botao, "Salvando...");

  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurar(); return; }

  if (!viveiros[index].biometrias) {
    viveiros[index].biometrias = [];
  }

  const novaBiometria = {
    viveiro_id: viveiros[index].id,
    data: data,
    gramatura: gramatura,
    user_id: usuario.id,
  };

  const { data: bioSalva, error } = await supabaseClient
    .from("biometrias")
    .insert([novaBiometria])
    .select();

  if (error) {
    console.log(error);
    restaurar();
    mostrarErroBio("Erro ao salvar: " + error.message);
    return;
  }

  viveiros[index].biometrias.push({
    id: bioSalva[0].id,
    data: data,
    gramatura: gramatura,
  });

  // Guarda contra a tela ter mudado durante o await (senão trava o botão).
  const _dataBioEl = document.getElementById("dataBiometria"); if (_dataBioEl) _dataBioEl.value = _hojeLocal();
  const _gramBioEl = document.getElementById("gramaturaBiometria"); if (_gramBioEl) _gramBioEl.value = "";
  const _amBioEl = document.getElementById("amostraBiometria"); if (_amBioEl) _amBioEl.value = "";
  const _qtBioEl = document.getElementById("qtdBiometria"); if (_qtBioEl) _qtBioEl.value = "";
  restaurar();

  _toastSucesso("Biometria lançada!");   // flutuante: não empurra o botão
}

// ═══ DESPESCAS ═════════════════════════════════════════════════════════════════

function abrirDespesca(index) {
  const viveiro = viveiros[index];
  const area = document.getElementById("area-gestao");
  const hoje = _hojeLocal();

  area.innerHTML = `
    <div class="form-lancamento">
      <div class="form-topo">
        <div class="form-icone-circulo">
          <svg viewBox="0 0 24 24"><path d="M21 12s-4 6-9 6-9-6-9-6 4-6 9-6 9 6 9 6"/><circle cx="17" cy="12" r="1.5"/><path d="M3 12l-2-3.5M3 12l-2 3.5"/></svg>
        </div>
        <span class="form-caption">${abreviarViveiro(viveiro.nome)}</span>
        <h2 class="form-titulo">Lançar Despesca Parcial</h2>
      </div>
      <div class="form-corpo">

        <!-- Fica ANTES dos campos de propósito: depois de digitar a
             quantidade a pessoa já decidiu que é aqui, e um aviso no rodapé
             chega tarde. É este texto que separa a despesca parcial da final
             — foi confundir as duas que fechou um ciclo com o dobro de
             camarão. -->
        <div class="form-nota">
          <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>
          <div>
            <b>Só despesca parcial entra aqui</b> — quando sai parte do
            camarão e o viveiro <b>continua em cultivo</b>.
            <span>A despesca que <b>encerra o ciclo</b> não se lança por aqui.
              Ela é informada em <b>Encerrar ciclo</b>, na própria tela do
              viveiro, em "Ações de administração". Lançar a mesma despesca
              nos dois lugares faz o sistema contar o camarão duas vezes.</span>
          </div>
        </div>

        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            <label>Data da despesca</label>
          </div>
          <input type="date" id="dataDespesca" value="${hoje}">
        </div>

        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
            <label>Quantidade despescada</label>
          </div>
          <div class="campo-input-unidade">
            <input type="text" inputmode="decimal" id="quantidadeDespesca" placeholder="Ex: 500">
            <span class="campo-unidade">kg</span>
          </div>
        </div>

        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="M7 21h10"/><path d="M12 3v18"/><path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/></svg>
            <label>Peso médio</label>
          </div>
          <div class="campo-input-unidade">
            <input type="text" inputmode="decimal" id="pesoMedioDespesca" placeholder="Ex: 12">
            <span class="campo-unidade">g</span>
          </div>
        </div>

        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
            <label>Preço de venda por kg</label>
          </div>
          <div class="campo-input-unidade">
            <input type="text" inputmode="decimal" id="precoDespesca" placeholder="Ex: 16,00" onblur="formatarMoedaBlur(this)">
            <span class="campo-unidade">R$</span>
          </div>
        </div>

        <div id="msg-despesca-erro" style="display:none;color:#e53e3e;background:#fff5f5;border:1px solid #feb2b2;border-radius:8px;padding:10px 14px;font-size:14px;margin-bottom:8px;"></div>


        <button class="botao-salvar" onclick="_executarSalvamento(this, () => salvarDespesca(${index}))">
          <svg viewBox="0 0 24 24" style="width:18px;height:18px;stroke:white;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>
          Salvar despesca
        </button>
        <div class="separador-ou"><span>ou</span></div>
        <button class="botao-voltar-form" onclick="abrirViveiro(${index}); restaurarScroll()">
          Voltar
        </button>
      </div>
    </div>
  `;
}

async function salvarDespesca(index) {
  if (_bloqueioViveiro(index)) return;
  const botao = document.querySelector(".botao-salvar");
  if (botao?.disabled) return; // trava contra duplo toque

  const data = document.getElementById("dataDespesca").value;
  const quantidadeKg = parseDecimalBR(document.getElementById("quantidadeDespesca").value);
  const pesoMedio = parseDecimalBR(document.getElementById("pesoMedioDespesca").value);
  const precoKg = parseMoedaBR(document.getElementById("precoDespesca")?.value || "0") || null;

  const erroDespesca = document.getElementById("msg-despesca-erro");
  const mostrarErroDespesca = (msg) => { if (erroDespesca) { erroDespesca.textContent = msg; erroDespesca.style.display = "block"; } };
  if (erroDespesca) erroDespesca.style.display = "none";

  // O preço é obrigatório. Enquanto era opcional, a despesca sem preço não
  // ficava "sem receita" no relatório: ela era valorizada pelo preço da
  // despesca FINAL (ver o cálculo da receita em _renderRelatorioCiclo). Uma
  // parcial vendida em junho a R$ 18 entrava a R$ 25 se o ciclo fechou em
  // setembro a R$ 25 — um chute com cara de dado, e sem aviso nenhum.
  // !(x > 0) barra vazio, zero, negativo e NaN (valores negativos furavam a
  // checagem antiga com "!x", porque número negativo é "verdadeiro" em JS).
  if (!data || !(quantidadeKg > 0) || !(pesoMedio > 0) || !(precoKg > 0)) {
    mostrarErroDespesca("Preencha a data, e quantidade, peso médio e preço maiores que zero.");
    return;
  }
  const _eDataD = _erroDataCiclo(viveiros[index], data, true);
  if (_eDataD) { mostrarErroDespesca(_eDataD); return; }

  const restaurar = _travarBotao(botao, "Salvando...");

  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurar(); return; }

  if (!viveiros[index].despescas) {
    viveiros[index].despescas = [];
  }

  const novaDespesca = {
    viveiro_id: viveiros[index].id,
    data: data,
    quantidade_kg: quantidadeKg,
    peso_medio: pesoMedio,
    preco_kg: precoKg,
    user_id: usuario.id,
  };

  const { data: despescaSalva, error } = await supabaseClient
    .from("despescas")
    .insert([novaDespesca])
    .select();

  if (error) {
    console.log(error);
    restaurar();
    mostrarErroDespesca("Erro ao salvar: " + error.message);
    return;
  }

  viveiros[index].despescas.push({
    id: despescaSalva[0].id,
    data: data,
    tipo: "Parcial",
    quantidadeKg: quantidadeKg,
    pesoMedio: pesoMedio,
    precoKg: precoKg,
  });

  document.getElementById("dataDespesca").value = _hojeLocal();
  document.getElementById("quantidadeDespesca").value = "";
  document.getElementById("pesoMedioDespesca").value = "";
  const _pd = document.getElementById("precoDespesca"); if (_pd) _pd.value = "";
  restaurar();

  _toastSucesso("Despesca lançada com sucesso!");   // flutuante: não empurra o botão
}

// ═══ HISTÓRICOS ════════════════════════════════════════════════════════════════

function mostrarHistoricoCultivo(indexSelecionado = "") {
  esconderMenu();
  const area = document.getElementById("area-gestao");

  if (viveiros.length === 0) {
    area.innerHTML = `
      <div class="resultado-box">
        <p>Nenhum viveiro cadastrado</p>
        <span>Cadastre um viveiro para ver o histórico.</span>
        <button class="botao-voltar-form" onclick="voltarMenuGestao()">
           Voltar
        </button>
  </div>
      </div>
    `;
    return;
  }

  area.innerHTML = `
    <div class="form-lancamento">
      <div class="form-topo">
        <div class="form-icone-circulo">
          <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
        </div>
        <h2 class="form-titulo">Histórico</h2>
      </div>

      <div class="form-corpo">
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><ellipse cx="12" cy="9" rx="9" ry="4"/><path d="M3 9v5c0 2.2 4 4 9 4s9-1.8 9-4V9"/></svg>
            <label>Viveiro</label>
          </div>
          <select id="viveiroHistorico" onchange="mostrarOpcoesHistorico()">
            <option value="">Escolha um viveiro</option>
            ${viveiros.map((viveiro, index) => `
              <option value="${index}" ${String(index) === String(indexSelecionado) ? "selected" : ""}>${_esc(viveiro.nome)}</option>
            `).join("")}
          </select>
        </div>

        <div id="opcoes-historico"></div>
        <div id="resultado-historico"></div>
  <div id="voltar-menu-historico" style="margin-top:16px">
    <button class="botao-voltar-form" onclick="voltarMenuGestao()">
       Voltar
    </button>
  </div>
      </div>
    </div>
  `;

  if (indexSelecionado !== "") {
    mostrarOpcoesHistorico();
  }
}

function mostrarOpcoesHistorico() {
  const index = document.getElementById("viveiroHistorico").value;
  const opcoes = document.getElementById("opcoes-historico");
  const resultado = document.getElementById("resultado-historico");

  resultado.innerHTML = "";

  if (index === "") {
    opcoes.innerHTML = "";
    return;
  }

  opcoes.innerHTML = `
    <div class="historico-opcoes-grid">
      <button class="botao-historico-opcao" onclick="abrirHistoricoBiometria()">
        <svg viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="12" rx="2"/><line x1="6" y1="10" x2="6" y2="14"/><line x1="10" y1="10" x2="10" y2="12"/><line x1="14" y1="10" x2="14" y2="12"/><line x1="18" y1="10" x2="18" y2="14"/></svg>
        Biometria
      </button>
      <button class="botao-historico-opcao" onclick="abrirHistoricoRacao()">
        <svg viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
        Ração
      </button>
      <button class="botao-historico-opcao" onclick="abrirHistoricoDespesca()">
        <svg viewBox="0 0 24 24"><path d="M21 12s-4 6-9 6-9-6-9-6 4-6 9-6 9 6 9 6"/><circle cx="17" cy="12" r="1.5"/><path d="M3 12l-2-3.5M3 12l-2 3.5"/></svg>
        Despesca
      </button>
      <button class="botao-historico-opcao" onclick="abrirHistoricoCustos()">
        <svg viewBox="0 0 24 24"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
        Custos
      </button>
    </div>
  `;
}

function abrirHistoricoBiometria() {
  const index = document.getElementById("viveiroHistorico").value;
  if (index === "") return;

  document.getElementById("opcoes-historico").innerHTML = "";
  const voltarFixo = document.getElementById("voltar-menu-historico");
  if (voltarFixo) voltarFixo.style.display = "none";

  renderizarHistoricoBiometria(index, "resultado-historico", false);
}

function abrirHistoricoRacao(pagina = 0) {
  const index = document.getElementById("viveiroHistorico").value;
  if (index === "") return;

  document.getElementById("opcoes-historico").innerHTML = "";
  const voltarFixo = document.getElementById("voltar-menu-historico");
  if (voltarFixo) voltarFixo.style.display = "none";

  renderizarHistoricoRacao(index, "resultado-historico", false, pagina);
}

function abrirHistoricoDespesca() {
  const index = document.getElementById("viveiroHistorico").value;
  if (index === "") return;

  document.getElementById("opcoes-historico").innerHTML = "";
  const voltarFixo = document.getElementById("voltar-menu-historico");
  if (voltarFixo) voltarFixo.style.display = "none";

  renderizarHistoricoDespesca(index, "resultado-historico", false);
}

function mostrarHistoricoDoViveiroDireto(index) {
  const viveiro = viveiros[index];
  const area = document.getElementById("area-gestao");

  area.innerHTML = `
    <div class="form-lancamento">
      <div id="opcoes-historico">
        <div class="form-topo">
          <div class="form-icone-circulo">
            <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
          </div>
          <span class="form-caption">${abreviarViveiro(viveiro.nome)}</span>
          <h2 class="form-titulo">Histórico</h2>
        </div>

        <div class="historico-opcoes-grid">
          <button class="botao-historico-opcao" onclick="abrirHistoricoBiometriaDireto(${index})">
            <svg viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="12" rx="2"/><line x1="6" y1="10" x2="6" y2="14"/><line x1="10" y1="10" x2="10" y2="12"/><line x1="14" y1="10" x2="14" y2="12"/><line x1="18" y1="10" x2="18" y2="14"/></svg>
            Biometria
          </button>
          <button class="botao-historico-opcao" onclick="abrirHistoricoRacaoDireto(${index})">
            <svg viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
            Ração
          </button>
          <button class="botao-historico-opcao" onclick="abrirHistoricoDespescaDireto(${index})">
            <svg viewBox="0 0 24 24"><path d="M21 12s-4 6-9 6-9-6-9-6 4-6 9-6 9 6 9 6"/><circle cx="17" cy="12" r="1.5"/><path d="M3 12l-2-3.5M3 12l-2 3.5"/></svg>
            Despesca
          </button>
          <button class="botao-historico-opcao" onclick="abrirHistoricoCustosDireto(${index})">
            <svg viewBox="0 0 24 24"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
            Custos
          </button>
        </div>

        <div class="separador-ou" style="margin-top:14px"><span>ou</span></div>
        <button class="botao-voltar-form" onclick="abrirViveiro(${index})">Voltar</button>
      </div>

      <div id="resultado-historico"></div>
    </div>
  `;
}

function abrirHistoricoBiometriaDireto(index) {
  document.getElementById("opcoes-historico").innerHTML = "";
  renderizarHistoricoBiometria(index, "resultado-historico", true);
}

function abrirHistoricoRacaoDireto(index, pagina = 0) {
  document.getElementById("opcoes-historico").innerHTML = "";
  renderizarHistoricoRacao(index, "resultado-historico", true, pagina);
}

function renderizarHistoricoBiometria(index, elementoId, direto) {
  const viveiro = viveiros[index];
  const resultado = document.getElementById(elementoId);
  const biometrias = [...(viveiro.biometrias || [])].sort((a, b) => a.data.localeCompare(b.data));

  resultado.innerHTML = `
        <h3 class="titulo-secao bio-titulo">Biometria - ${abreviarViveiro(viveiro.nome)}</h3>

        <div class="tabela-historico bio-tabela">
            <div class="linha-historico-acoes cabecalho">
                <span>DATA</span>
                <span class="col-centro">PESO</span>
                <span class="col-centro">CRESC.</span>
                <span class="col-centro">AÇÕES</span>
            </div>

            ${
              biometrias.length === 0
                ? `<p class="sobrevivencia-texto">Nenhuma biometria lançada.</p>`
                : biometrias
                    .map((item, i) => {
                      let crescimento = "-";
                      if (i > 0) {
                        crescimento = fmtG(item.gramatura - biometrias[i - 1].gramatura) + " g";
                      }
                      // A lista é exibida ordenada por data, mas editar e excluir
                      // indexam viveiro.biometrias, que está na ordem de cadastro.
                      // Passar a posição da tela abria/apagava outra biometria
                      // sempre que alguém lançava uma com data retroativa.
                      const iOriginal = viveiro.biometrias.findIndex(b => b.id === item.id);
                      const maisRecente = i === biometrias.length - 1;
                      return `
                        <div class="linha-historico-acoes${maisRecente ? " bio-linha-mais-recente" : ""}" id="bio-row-${index}-${iOriginal}">
                            <span class="bio-data">
                              ${maisRecente ? "<small>MAIS RECENTE</small>" : ""}
                              <b>${formatarData(item.data)}</b>
                            </span>
                            <span class="col-centro bio-peso">${fmtG(item.gramatura)} g</span>
                            <span class="col-centro bio-crescimento ${i > 0 ? "positivo" : "neutro"}">${crescimento}</span>
                            <span class="col-acoes bio-acoes">
                              <button class="botao-editar bio-acao-btn" aria-label="Editar biometria de ${formatarData(item.data)}" title="Editar" onclick="abrirEdicaoBiometria(${index}, ${iOriginal}, '${elementoId}', ${direto})">
                                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 21l4.5-1 12-12-3.5-3.5-12 12L3 21z"/><path d="M14 6l3.5 3.5"/></svg>
                              </button>
                              <button class="botao-editar botao-excluir bio-acao-btn bio-acao-excluir" aria-label="Excluir biometria de ${formatarData(item.data)}" title="Excluir" onclick="confirmarExcluirBiometria(${index}, ${iOriginal}, '${elementoId}', ${direto})">
                                <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h18"/><path d="M8 6V3h8v3"/><path d="M6 6l1 15h10l1-15"/><path d="M10 10v7M14 10v7"/></svg>
                              </button>
                            </span>
                        </div>
                    `;
                    })
                    .join("")
            }
        </div>

    ${biometrias.length >= 2 ? `
    <button class="botao-curva-crescimento" onclick="verCurvaCrescimento(${index}, ${direto})">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
      Ver curva de crescimento
    </button>` : ""}
    <button class="botao-voltar-form" style="margin-top:10px" onclick="${direto ? `mostrarHistoricoDoViveiroDireto(${index})` : `voltarOpcoesHistorico()`}">Voltar</button>
    `;
}

// Peso-alvo no formato do país: 19,5 e não 19.5.
function _projAlvoTexto(v) { return String(v).replace(".", ","); }

// Botões − / + do peso-alvo. Ficou em função nomeada porque o mesmo número
// precisa ser lido e reescrito em vírgula — inline dava pra errar fácil.
function _projAjustarAlvo(index, direto, delta) {
  const inp = document.getElementById("proj-alvo");
  const atual = parseDecimalBR(inp && inp.value ? inp.value : "");
  const base = isNaN(atual) ? 20 : atual;
  verCurvaCrescimento(index, direto, Math.max(1, Math.round((base + delta) * 100) / 100), _projGSemAtual());
}

// Valor de crescimento que está em uso na tela (null = o medido pelas
// biometrias). Lido do próprio campo para não guardar estado global — assim
// mexer no peso-alvo não perde a simulação, e sair da tela zera tudo.
function _projGSemAtual() {
  const el = document.getElementById("proj-gsem");
  if (!el || el.dataset.sim !== "1") return null;
  const v = parseDecimalBR(el.value || "");
  return v > 0 ? v : null;
}

// Botões − / + do crescimento simulado. O primeiro toque parte do valor real
// medido; daí em diante anda de 0,1 em 0,1 g/semana.
function _projAjustarCresc(index, direto, delta) {
  const el = document.getElementById("proj-gsem");
  const base = el ? (parseDecimalBR(el.value || "") || 0) : 0;
  const novo = Math.max(0.1, Math.round((base + delta) * 100) / 100);
  verCurvaCrescimento(index, direto, _projAlvoAtual(), novo);
}

function _projDefinirCresc(index, direto, valor) {
  const v = parseDecimalBR(valor);
  verCurvaCrescimento(index, direto, _projAlvoAtual(), v > 0 ? v : null);
}

// Volta a projeção para o ganho real das biometrias.
function _projResetCresc(index, direto) {
  verCurvaCrescimento(index, direto, _projAlvoAtual(), null);
}

function _projAlvoAtual() {
  const inp = document.getElementById("proj-alvo");
  const v = parseDecimalBR(inp && inp.value ? inp.value : "");
  return isNaN(v) || v <= 0 ? 20 : v;
}

function verCurvaCrescimento(index, direto, pesoAlvo, gSemSimulado) {
  const viveiro = viveiros[index];
  const biometrias = [...(viveiro.biometrias || [])].sort((a, b) => a.data.localeCompare(b.data));
  const dataPovoamento = viveiro.dataPovoamento ? _parseDataLocal(viveiro.dataPovoamento) : null;
  const alvo = (pesoAlvo === undefined || pesoAlvo === null || isNaN(Number(pesoAlvo))) ? 20 : Number(pesoAlvo);

  // Dia de cultivo INCLUSIVO (dia do povoamento = D1), igual ao card do viveiro
  // e ao relatório (calcularDiasCultivo). Antes aqui era base-zero (D0), o que
  // deixava a projeção 1 dia atrás das outras telas.
  const diaDeCultivo = (dataStr) => dataPovoamento
    ? Math.round((_parseDataLocal(dataStr) - dataPovoamento) / 86400000) + 1
    : null;

  const dias = biometrias.map(b => diaDeCultivo(b.data));
  const labels = biometrias.map((b, i) => dataPovoamento ? `D${dias[i]}` : formatarData(b.data));
  const pesos = biometrias.map(b => b.gramatura);
  const pesoAtual = pesos[pesos.length - 1];
  const ultimoDia = dias[dias.length - 1] || 0;

  // Ganho médio de peso (g/dia) do ciclo: peso da última biometria menos o da
  // primeira, dividido pelos dias entre as duas.
  // Antes era a média simples dos intervalos, que dava o MESMO peso a um
  // intervalo de 3 dias e a um de 21 — uma biometria de conferência fora do
  // ritmo semanal entortava a previsão inteira. Com biometrias sempre
  // semanais os dois cálculos dão o mesmo número; a diferença só aparece
  // justamente quando o intervalo varia, que é quando o antigo errava.
  let gDiaReal = 0;
  if (biometrias.length >= 2) {
    const primeira = biometrias[0];
    const ultima = biometrias[biometrias.length - 1];
    const diasEntre = Math.round((_parseDataLocal(ultima.data) - _parseDataLocal(primeira.data)) / 86400000);
    if (diasEntre > 0) gDiaReal = (Number(ultima.gramatura) - Number(primeira.gramatura)) / diasEntre;
  }

  // Simulação: a pessoa pode trocar o ganho semanal para ver outros cenários
  // (ração melhor, água melhor, inverno). O medido continua guardado em
  // gDiaReal e aparece ao lado, para a conta real nunca se perder.
  const gSemSim = Number(gSemSimulado) > 0 ? Number(gSemSimulado) : null;
  const simulando = gSemSim !== null;
  const gDia = simulando ? gSemSim / 7 : gDiaReal;
  // Valor que o campo mostra: o simulado, o real, ou um palpite inicial quando
  // ainda não há duas biometrias para medir.
  const gSemCampo = simulando ? gSemSim : (gDiaReal > 0 ? gDiaReal * 7 : 1.5);

  // Biomassa estimada (usa última ração + sobrevivência calculada)
  const racoesSorted = [...(viveiro.racoes || [])].sort((a, b) => a.data.localeCompare(b.data));
  const ultimaRacaoNaoZero = [...racoesSorted].reverse().find(r => r.racao > 0);
  const populacaoNum = viveiro.totalPovoado ? Number(String(viveiro.totalPovoado).replace(/\./g, "")) : null;
  let biomasaAlvoStr = null;
  let estimatedPopulation = null;
  // Despescas parciais já realizadas
  const _despCurva = viveiro.despescas || [];
  const _despKg = _despCurva.reduce((s, d) => s + (Number(d.quantidadeKg) || 0), 0);
  if (populacaoNum && ultimaRacaoNaoZero && pesoAtual > 0) {
    const res = _calcularBiomassa(populacaoNum, _consumoUltimoDia(racoesSorted).total, pesoAtual);
    if (res && res.quantidade > 0) {
      // A ração atual já reflete só os camarões remanescentes (pós-despesca),
      // então res.quantidade JÁ é a população que ficou — não se desconta a despesca.
      estimatedPopulation = res.quantidade;
      // projeção na despesca = remanescentes na meta + o que já saiu
      biomasaAlvoStr = formatarNumeroBR(estimatedPopulation * alvo / 1000 + _despKg, 0) + " kg";
    }
  }

  // Monta dados: biometrias reais + pontos semanais interpolados entre elas + projeção semanal
  const chartLabels = [];
  const realData = [];
  const projData = [];
  const actualBioIndices = new Set();

  for (let i = 0; i < biometrias.length; i++) {
    if (i > 0 && dias[i] !== null && dias[i - 1] !== null && dias[i] - dias[i - 1] > 7) {
      const dS = dias[i - 1], dE = dias[i], pS = pesos[i - 1], pE = pesos[i];
      for (let d = dS + 7; d < dE; d += 7) {
        const frac = (d - dS) / (dE - dS);
        chartLabels.push(`D${d}`);
        realData.push(parseFloat((pS + frac * (pE - pS)).toFixed(2)));
        projData.push(null);
      }
    }
    chartLabels.push(labels[i]);
    realData.push(pesos[i]);
    projData.push(null);
    actualBioIndices.add(chartLabels.length - 1);
  }

  const junctionIndex = chartLabels.length - 1;
  let cardProj = "";
  let progresso = 0;
  let despescaIndex = -1;

  if (dataPovoamento && gDia > 0 && alvo > pesoAtual) {
    const diasFalta = Math.ceil((alvo - pesoAtual) / gDia);
    const diaAlvo = ultimoDia + diasFalta;

    projData[junctionIndex] = pesoAtual;

    for (let d = ultimoDia + 7; d < diaAlvo; d += 7) {
      chartLabels.push(`D${d}`);
      realData.push(null);
      projData.push(parseFloat((pesoAtual + gDia * (d - ultimoDia)).toFixed(2)));
    }
    chartLabels.push(`D${diaAlvo}`);
    realData.push(null);
    projData.push(alvo);
    despescaIndex = chartLabels.length - 1;

    // diaAlvo agora é inclusivo (D1 = povoamento), então a data real do alvo é
    // povoamento + (diaAlvo - 1) dias.
    const dataAlvoObj = new Date(dataPovoamento.getTime() + (diaAlvo - 1) * 86400000);
    const dataAlvoStr = `${dataAlvoObj.getFullYear()}-${String(dataAlvoObj.getMonth() + 1).padStart(2, "0")}-${String(dataAlvoObj.getDate()).padStart(2, "0")}`;
    progresso = Math.min(100, Math.round((pesoAtual / alvo) * 100));

    // Tempo restante a partir de HOJE (não da última biometria)
    const _hojeZ = new Date(); _hojeZ.setHours(0, 0, 0, 0);
    const diasRestantes = Math.max(0, Math.ceil((dataAlvoObj - _hojeZ) / 86400000));

    cardProj = `
      <div class="proj-progresso-card">
        <div class="proj-prog-pct-row"><span class="proj-prog-pct">${progresso}%</span> <span class="proj-prog-pct-lbl">do peso-alvo</span></div>
        <div class="proj-barra-fundo">
          <div class="proj-barra-preench" style="width:${progresso}%"></div>
        </div>
        <div class="proj-progresso-base">
          <span>${fmtG(pesoAtual)} g</span>
          <span>${fmtG(alvo)} g</span>
        </div>
      </div>
      <div class="proj-resumo">
        <div class="proj-resumo-linha">
          <svg class="proj-resumo-ico" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
          <span class="proj-resumo-lbl">Tempo restante</span>
          <span class="proj-resumo-val">${diasRestantes} ${diasRestantes === 1 ? "dia" : "dias"}</span>
        </div>
        <div class="proj-resumo-linha">
          <svg class="proj-resumo-ico" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
          <span class="proj-resumo-lbl">Data prevista</span>
          <span class="proj-resumo-val">${formatarData(dataAlvoStr)}</span>
        </div>
        <div class="proj-resumo-linha">
          <svg class="proj-resumo-ico" viewBox="0 0 24 24"><path d="M12 2s7 6 7 12a7 7 0 0 1-14 0c0-6 7-12 7-12z"/></svg>
          <span class="proj-resumo-lbl">Dia de cultivo</span>
          <span class="proj-resumo-val">D${diaAlvo}</span>
        </div>
        ${biomasaAlvoStr ? `<div class="proj-resumo-linha">
          <svg class="proj-resumo-ico" viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="M3.27 6.96 12 12.01l8.73-5.05"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>
          <span class="proj-resumo-lbl">Biomassa estimada</span>
          <span class="proj-resumo-val">${biomasaAlvoStr}</span>
        </div>` : ""}
      </div>
      <p class="proj-obs">${simulando
        ? `Simulação com ganho de <b>${formatarNumeroBR(gSemSim, 2)} g/semana</b>. O medido pelas biometrias é ${gDiaReal > 0 ? formatarNumeroBR(gDiaReal * 7, 2) + " g/semana" : "—"}.`
        : `Estimativa pelo ganho médio de ${formatarNumeroBR(gDia * 7, 2)} g/semana. Quanto mais biometrias, mais precisa.`}</p>
    `;
  } else if (!dataPovoamento) {
    cardProj = `<p class="proj-obs">Defina a data de povoamento para projetar a despesca.</p>`;
  } else if (gDia <= 0) {
    cardProj = `<p class="proj-obs">Sem ganho de peso positivo entre as biometrias — ajuste o crescimento acima para simular um cenário.</p>`;
  } else {
    progresso = 100;
    cardProj = `<p class="proj-obs">O camarão já está com ${fmtG(pesoAtual)} g, igual ou acima do alvo de ${fmtG(alvo)} g.</p>`;
  }

  const area = document.getElementById("resultado-historico") || document.getElementById("area-gestao");

  area.innerHTML = `
    <h3 class="titulo-secao">Curva de crescimento — ${abreviarViveiro(viveiro.nome)}</h3>
    <div class="cresc-cards">
      <div class="cresc-card">
        <svg class="cresc-card-ico" viewBox="0 0 24 24"><path d="M12 3a2 2 0 0 1 2 2c0 .74-.4 1.38-1 1.72V8h4l3 11a3 3 0 0 1-3 4H7a3 3 0 0 1-3-4L7 8h4V6.72A2 2 0 0 1 10 5a2 2 0 0 1 2-2z"/></svg>
        <span class="cresc-card-lbl">Peso atual</span>
        <span class="cresc-card-val">${fmtG(pesoAtual)} g</span>
      </div>
      <div class="cresc-card${simulando ? " cresc-card-sim" : ""}">
        <svg class="cresc-card-ico" viewBox="0 0 24 24"><polyline points="3 17 9 11 13 15 21 7"/><polyline points="15 7 21 7 21 13"/></svg>
        <span class="cresc-card-lbl">${simulando ? "Crescimento (sim.)" : "Crescimento"}</span>
        <span class="cresc-card-val">${gDia > 0 ? formatarNumeroBR(gDia * 7, 2) + " g/sem" : "--"}</span>
      </div>
      <div class="cresc-card">
        <svg class="cresc-card-ico" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
        <span class="cresc-card-lbl">Dia de cultivo</span>
        <span class="cresc-card-val">${dataPovoamento ? "D" + ultimoDia : "--"}</span>
      </div>
    </div>
    <div class="grafico-container">
      <div class="grafico-legenda">
        <span class="grafico-leg-item"><i class="g-tra g-tra-cheio"></i>Medido</span>
        <span class="grafico-leg-item"><i class="g-tra g-tra-tracejado"></i>Projeção</span>
      </div>
      <div class="grafico-canvas-wrap">
        <canvas id="canvas-crescimento"></canvas>
      </div>
    </div>
    <div class="proj-alvo-row">
      <span class="proj-alvo-lbl">Peso-alvo</span>
      <div class="proj-alvo-ctrl">
        <button class="proj-alvo-btn" onclick="_projAjustarAlvo(${index}, ${direto}, -0.5)">−</button>
        <div class="proj-alvo-val-wrap">
          <input type="text" inputmode="decimal" id="proj-alvo" value="${_projAlvoTexto(alvo)}"
            onchange="verCurvaCrescimento(${index}, ${direto}, parseDecimalBR(this.value) || 20, _projGSemAtual())">
          <span>g</span>
        </div>
        <button class="proj-alvo-btn" onclick="_projAjustarAlvo(${index}, ${direto}, 0.5)">+</button>
      </div>
    </div>
    ${pesoAtual > 0 ? `
    <div class="proj-alvo-row${simulando ? " proj-row-sim" : ""}">
      <span class="proj-alvo-lbl">Crescimento${simulando ? `<small class="proj-sim-tag">simulado</small>` : ""}</span>
      <div class="proj-alvo-ctrl">
        <button class="proj-alvo-btn" onclick="_projAjustarCresc(${index}, ${direto}, -0.1)">−</button>
        <div class="proj-alvo-val-wrap proj-val-gsem">
          <input type="text" inputmode="decimal" id="proj-gsem" data-sim="${simulando ? 1 : 0}" value="${formatarNumeroBR(gSemCampo, 2)}"
            onchange="_projDefinirCresc(${index}, ${direto}, this.value)">
          <span>g/sem</span>
        </div>
        <button class="proj-alvo-btn" onclick="_projAjustarCresc(${index}, ${direto}, 0.1)">+</button>
      </div>
    </div>
    ${simulando && gDiaReal > 0 ? `
    <button class="proj-reset-cresc" onclick="_projResetCresc(${index}, ${direto})">
      <svg viewBox="0 0 24 24"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>
      Voltar ao medido (${formatarNumeroBR(gDiaReal * 7, 2)} g/sem)
    </button>` : ""}` : ""}
    ${cardProj}
    <h4 class="bio-hist-titulo">Histórico de biometrias</h4>
    <div class="bio-historico">
      ${biometrias.map((b, i) => {
        const dif = i > 0 ? b.gramatura - biometrias[i-1].gramatura : null;
        const ganho = dif !== null
          ? `<span class="bio-hist-ganho ${dif >= 0 ? "pos" : "neg"}">${dif >= 0
              ? `<svg class="bio-hist-seta" viewBox="0 0 24 24"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>`
              : `<svg class="bio-hist-seta" viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"/><polyline points="19 12 12 19 5 12"/></svg>`}${dif >= 0 ? "+" : ""}${fmtG(dif)}g</span>`
          : `<span class="bio-hist-ganho neutro">—</span>`;
        return `<div class="bio-hist-linha">
          <span class="bio-hist-dia">${labels[i]}</span>
          <span class="bio-hist-peso">${fmtG(b.gramatura)} g</span>
          ${ganho}
        </div>`;
      }).join("")}
    </div>
    <button class="botao-voltar-form" style="margin-top:12px" onclick="renderizarHistoricoBiometria(${index},'resultado-historico',${direto})">Voltar</button>
  `;

  setTimeout(() => {
    const canvas = document.getElementById("canvas-crescimento");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    _prepararCanvasGrafico(canvas);

    const linhaDespescaPlugin = {
      id: "linhaDespesca",
      afterDatasetsDraw(chart) {
        if (despescaIndex < 0) return;
        const xScale = chart.scales.x, yScale = chart.scales.y;
        const x = xScale.getPixelForValue(despescaIndex);
        const top = yScale.top, bottom = yScale.bottom;
        const c = chart.ctx;
        c.save();
        c.beginPath();
        c.setLineDash([4, 4]);
        c.moveTo(x, top);
        c.lineTo(x, bottom);
        c.lineWidth = 1.5;
        c.strokeStyle = "rgba(163,87,13,0.5)";
        c.stroke();
        c.setLineDash([]);
        c.fillStyle = "#a3570d";
        c.font = "700 10px Arial";
        // Encostado na borda direita, o rótulo caía em cima do próprio ponto
        // do alvo (os dois ficam no canto de cima). Alinhado à direita, ele
        // recua 12px e passa a ficar ao LADO do ponto, não por cima.
        const naBorda = x > xScale.right - 30;
        c.textAlign = naBorda ? "right" : "center";
        c.fillText("Alvo", naBorda ? x - 12 : x, top - 5);
        c.restore();
      }
    };

    new Chart(ctx, {
      type: "line",
      plugins: [linhaDespescaPlugin],
      data: {
        labels: chartLabels,
        datasets: [
          {
            label: "Peso real",
            data: realData,
            // #0e8a78 e não o rgb(6,107,99) da marca: aquele tem croma baixo
            // demais e, num traço fino sobre fundo claro, lê como cinza. Este
            // passa nos seis testes do validador, no tema claro e no escuro.
            borderColor: "#0e8a78",
            backgroundColor: "rgba(14,138,120,0.09)",
            pointBackgroundColor: "#0e8a78",
            pointRadius: ctx2 => {
              if (ctx2.dataIndex > junctionIndex) return 0;
              return actualBioIndices.has(ctx2.dataIndex) ? 5 : 3;
            },
            pointHoverRadius: 8,
            pointHitRadius: 14,
            tension: 0.3,
            fill: true,
            borderWidth: 2.5,
            spanGaps: false,
          },
          {
            label: "Projeção",
            data: projData,
            // MESMA cor da série medida, de propósito. Peso médio medido e
            // peso médio projetado são a MESMA grandeza, não duas: duas cores
            // dizem "duas coisas diferentes". Quem separa é o traço — cheio
            // para o que foi pesado, tracejado para o que é conta. E a laranja
            // que estava aqui é a cor que o app usa para "boleto vencendo";
            // cor de estado não serve de cor de série.
            borderColor: "rgba(14,138,120,0.55)",
            backgroundColor: "transparent",
            // Ponto SÓ no alvo. Os pontos no meio da projeção eram precisão
            // falsa: davam a cada passo da conta a mesma cara de uma biometria
            // que alguém foi lá pesar.
            pointBackgroundColor: "#a3570d",
            pointBorderColor: "#fff",
            pointBorderWidth: 2,
            pointRadius: ctx2 => (ctx2.dataIndex === projData.length - 1 && projData[ctx2.dataIndex] !== null) ? 7 : 0,
            pointHoverRadius: 8,
            pointHitRadius: 14,
            borderDash: [5, 5],
            tension: 0.2,
            fill: false,
            borderWidth: 2,
            spanGaps: false,
          }
        ]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { top: 18 } },
        plugins: {
          legend: { display: false },
          tooltip: {
            mode: "nearest",
            intersect: false,
            animation: { duration: 60 },
            callbacks: {
              title: ctx2 => ctx2[0]?.label || "",
              label: ctx2 => {
                if (ctx2.parsed.y === null) return null;
                const isProj = ctx2.dataset.label === "Projeção";
                const peso = ctx2.parsed.y;
                const lines = [isProj ? `Proj: ${fmtG(peso)} g` : `Peso: ${fmtG(peso)} g`];
                if (estimatedPopulation) {
                  const bio = Math.round(estimatedPopulation * peso / 1000);
                  lines.push(`Biomassa: ~${bio.toLocaleString("pt-BR")} kg`);
                }
                return lines;
              },
            }
          }
        },
        scales: {
          x: {
            title: { display: true, text: "Dia de cultivo", color: "#93a5a2", font: { size: 11 } },
            // Sem grade vertical: numa linha no tempo quem ajuda a ler o VALOR
            // é a grade horizontal. A vertical só picota o desenho.
            grid: { display: false },
            border: { color: "rgba(0,0,0,0.08)" },
            ticks: { color: "#93a5a2", font: { size: 10.5 }, maxTicksLimit: 5, autoSkip: true, maxRotation: 0 }
          },
          y: {
            // Sem título: os próprios valores já dizem "g". "Peso (g)" de pé
            // na lateral gastava largura do desenho pra repetir a unidade.
            grid: { color: "rgba(0,0,0,0.055)", drawTicks: false },
            border: { display: false },
            min: Math.max(0, Math.floor(Math.min(...pesos) * 0.8)),
            ticks: {
              color: "#93a5a2",
              font: { size: 10.5 },
              maxTicksLimit: 5,
              padding: 6,
              callback: v => fmtG(v) + " g"
            },
          }
        }
      }
    });
  }, 50);
}

// Soma a ração por SEMANA de cultivo (S1 = dias 1-7, S2 = 8-14…) para o gráfico
// de colunas. Depende da data de povoamento; sem ela, não há semana de cultivo.
function _racaoPorSemana(viveiro) {
  const povo = viveiro && viveiro.dataPovoamento;
  if (!povo) return [];
  const acc = new Map();
  for (const r of (viveiro.racoes || [])) {
    const dia = calcularDiasCultivo(povo, r.data); // inclui o dia do povoamento (=1)
    if (!dia || dia < 1) continue;
    const semana = Math.ceil(dia / 7);
    acc.set(semana, (acc.get(semana) || 0) + (Number(r.racao) || 0));
  }
  return [...acc.entries()].sort((a, b) => a[0] - b[0]).map(([semana, kg]) => ({ semana, kg }));
}

// Abre/fecha o detalhamento de um dia com 2+ rações (transição).
function _rhToggleDia(id) {
  const det = document.getElementById(id);
  if (!det) return;
  const aberto = det.style.display === "block";
  det.style.display = aberto ? "none" : "block";
  const row = det.previousElementSibling;
  if (row && row.classList) row.classList.toggle("aberto", !aberto);
}

function renderizarHistoricoRacao(index, elementoId, direto, pagina = 0, direcao = "") {
  const viveiro = viveiros[index];
  const resultado = document.getElementById(elementoId);
  const racoes = [...(viveiro.racoes || [])].sort((a, b) => a.data.localeCompare(b.data));

  // Agrupa por DIA: com a transição (2 rações no mesmo dia), o dia vira UM card
  // com o total, que abre mostrando cada ração separada. Assim "Média/dia" e
  // "Maior dia" passam a ser por dia de verdade, não por lançamento.
  const porDia = [];
  const _mapaDia = new Map();
  racoes.forEach(r => {
    const d = String(r.data).substring(0, 10);
    let g = _mapaDia.get(d);
    if (!g) { g = { data: d, itens: [], total: 0 }; _mapaDia.set(d, g); porDia.push(g); }
    g.itens.push(r);
    g.total += Number(r.racao) || 0;
  });

  const ITENS_POR_PAGINA = 30;
  const totalPaginas = Math.max(1, Math.ceil(porDia.length / ITENS_POR_PAGINA));
  pagina = Math.max(0, Math.min(pagina, totalPaginas - 1));

  const inicio = pagina * ITENS_POR_PAGINA;
  const diasPagina = porDia.slice(inicio, inicio + ITENS_POR_PAGINA);
  const totalRacao = racoes.reduce((total, item) => total + item.racao, 0);

  const navAnterior = pagina > 0
    ? `<button class="botao-nav-viveiro" onclick="renderizarHistoricoRacao(${index},'${elementoId}',${direto},${pagina - 1},'anterior')">Anterior</button>`
    : `<span class="botao-nav-viveiro" style="visibility:hidden">Anterior</span>`;

  const navProximo = pagina < totalPaginas - 1
    ? `<button class="botao-nav-viveiro" onclick="renderizarHistoricoRacao(${index},'${elementoId}',${direto},${pagina + 1},'proximo')">Próxima</button>`
    : `<span class="botao-nav-viveiro" style="visibility:hidden">Próxima</span>`;

  const nDias = porDia.length;
  const media = nDias > 0 ? totalRacao / nDias : 0;
  const maiorDia = porDia.reduce((m, g) => Math.max(m, g.total), 0);
  const semanas = _racaoPorSemana(viveiro);

  resultado.innerHTML = `
    <h3 class="titulo-secao">Ração - ${abreviarViveiro(viveiro.nome)}</h3>

    ${racoes.length === 0 ? "" : `
    <div class="rh-resumo">
      <div class="rh-rcard"><small>Média/dia</small><strong>${formatarNumeroBR(media, 1)}<span> kg</span></strong></div>
      <div class="rh-rcard"><small>Maior dia</small><strong>${formatarNumeroBR(maiorDia, 1)}<span> kg</span></strong></div>
      <div class="rh-rcard"><small>Dias</small><strong>${nDias}</strong></div>
    </div>`}

    ${semanas.length ? `
    <div class="rh-grafico-wrap">
      <div class="rh-grafico-tit">Consumo por semana</div>
      <div class="rh-grafico-canvas"><canvas id="canvas-racao-semana"></canvas></div>
    </div>` : ""}

    <div class="rh-lista">
      ${racoes.length === 0
        ? `<p class="sobrevivencia-texto">Nenhuma ração lançada.</p>`
        : diasPagina.map((g, gi) => {
            const dia = calcularDiasCultivo(viveiro.dataPovoamento, g.data);
            // Botões de editar/excluir de UM lançamento (stopPropagation para
            // não abrir/fechar o grupo ao tocar neles).
            const _btns = (it) => {
              const iO = viveiro.racoes.findIndex(r => r.id === it.id);
              return `<div class="rh-acoes">
                  <button class="rh-btn edit" aria-label="Editar" onclick="event.stopPropagation();abrirEdicaoRacao(${index},${iO},'${elementoId}',${direto},${pagina})"><svg viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></button>
                  <button class="rh-btn del" aria-label="Excluir" onclick="event.stopPropagation();confirmarExcluirRacao(${index},${iO},'${elementoId}',${direto},${pagina})"><svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
                </div>`;
            };

            // Dia com UMA ração: card normal (verde), como sempre foi.
            if (g.itens.length === 1) {
              const item = g.itens[0];
              const iO = viveiro.racoes.findIndex(r => r.id === item.id);
              return `
              <div class="rh-row" id="racao-row-${index}-${iO}">
                <div class="rh-dia"><b>${dia}</b><small>dia</small></div>
                <div class="rh-mid">
                  <div class="rh-mid-top">
                    <span class="rh-kg">${formatarNumeroBR(item.racao, 1)} kg</span>
                    ${item.nomeRacao ? `<span class="rh-tipo">${_esc(item.nomeRacao)}</span>` : ""}
                  </div>
                  <div class="rh-data">${formatarData(g.data)}</div>
                </div>
                ${_btns(item)}
              </div>`;
            }

            // Dia de TRANSIÇÃO (2+ rações): um card azul com o total, que abre.
            // Editar/Excluir valem para o DIA INTEIRO — mexer numa ração só
            // deixaria o dia pela metade (e a conta do dia errada).
            const idDet = `rh-det-${index}-${pagina}-${gi}`;
            const idGrp = `rh-grupo-${index}-${pagina}-${gi}`;
            const _args = `${index},'${g.data}','${elementoId}',${direto},${pagina}`;
            return `
              <div class="rh-grupo" id="${idGrp}">
                <div class="rh-row rh-row-multi" onclick="_rhToggleDia('${idDet}')">
                  <div class="rh-dia"><b>${dia}</b><small>dia</small></div>
                  <div class="rh-mid">
                    <div class="rh-mid-top">
                      <span class="rh-kg">${formatarNumeroBR(g.total, 1)} kg</span>
                      <span class="rh-tipo rh-multi-chip">${g.itens.length} rações</span>
                    </div>
                    <div class="rh-data">${formatarData(g.data)}</div>
                  </div>
                  <div class="rh-acoes">
                    <button class="rh-btn edit" aria-label="Editar o dia" onclick="event.stopPropagation();abrirEdicaoDiaRacao(${_args})"><svg viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></button>
                    <button class="rh-btn del" aria-label="Excluir o dia" onclick="event.stopPropagation();confirmarExcluirDiaRacao(${_args},'${idGrp}')"><svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
                  </div>
                  <span class="rh-chev"><svg viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"/></svg></span>
                </div>
                <div class="rh-det" id="${idDet}" style="display:none">
                  ${g.itens.map(it => `
                    <div class="rh-det-item">
                      <span class="rh-det-kg">${formatarNumeroBR(it.racao, 1)} kg</span>
                      <span class="rh-tipo">${it.nomeRacao ? _esc(it.nomeRacao) : "sem tipo"}</span>
                    </div>`).join("")}
                </div>
              </div>`;
          }).join("")
      }
    </div>

    ${totalPaginas > 1 ? `
      <div class="nav-viveiros">
        ${navAnterior}
        <span class="nav-viveiros-contador">Pág. ${pagina + 1} / ${totalPaginas}</span>
        ${navProximo}
      </div>
    ` : ""}

    <div class="total-chip">
      <span class="total-chip-label">Consumo total</span>
      <span class="total-chip-valor">${formatarNumeroBR(totalRacao, 1)} kg</span>
    </div>

    ${racoes.length ? `
    <button class="botao-voltar-form" style="margin-top:10px;display:flex;align-items:center;justify-content:center;gap:8px" onclick="imprimirHistoricoRacao(${index})">
      <svg viewBox="0 0 24 24" style="width:16px;height:16px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>
      Imprimir histórico
    </button>` : ""}

    <button class="botao-voltar-form" style="margin-top:10px" onclick="${direto ? `mostrarHistoricoDoViveiroDireto(${index})` : `voltarOpcoesHistorico()`}">Voltar</button>
  `;

  // Gráfico de colunas: consumo de ração por semana de cultivo.
  if (semanas.length) {
    setTimeout(() => {
      const cv = document.getElementById("canvas-racao-semana");
      if (!cv || typeof Chart === "undefined") return;
      _prepararCanvasGrafico(cv);
      new Chart(cv.getContext("2d"), {
        type: "bar",
        data: {
          labels: semanas.map(s => "S" + s.semana),
          datasets: [{
            data: semanas.map(s => Number(s.kg.toFixed(1))),
            backgroundColor: "rgba(6,107,99,0.85)",
            hoverBackgroundColor: "rgb(6,107,99)",
            borderRadius: 6,
            maxBarThickness: 44,
          }],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: { callbacks: { label: c => " " + formatarNumeroBR(c.parsed.y, 1) + " kg" } },
          },
          scales: {
            x: { grid: { display: false }, ticks: { color: "#6b7280", font: { size: 11, weight: "600" } } },
            y: { beginAtZero: true, grid: { color: "rgba(0,0,0,0.05)" }, ticks: { color: "#9ca3af", font: { size: 10 }, maxTicksLimit: 5 } },
          },
        },
      });
    }, 50);
  }

  // Animação de slide ao trocar página
  if (direcao) {
    const tabela = resultado.querySelector(".rh-lista");
    if (tabela) tabela.classList.add(direcao === "proximo" ? "slide-in-direita" : "slide-in-esquerda");
  }

  // Swipe para trocar página — cancela listeners anteriores para não acumular
  if (_swipeRacaoAbort) _swipeRacaoAbort.abort();
  if (totalPaginas > 1) {
    _swipeRacaoAbort = new AbortController();
    const _sig = _swipeRacaoAbort.signal;
    let touchStartX = 0;
    resultado.addEventListener("touchstart", e => { touchStartX = e.touches?.[0]?.clientX ?? 0; }, { passive: true, signal: _sig });
    resultado.addEventListener("touchend", e => {
      const endX = e.changedTouches?.[0]?.clientX;
      if (endX == null) return;
      const diff = touchStartX - endX;
      if (Math.abs(diff) > 50) {
        if (diff > 0 && pagina < totalPaginas - 1) renderizarHistoricoRacao(index, elementoId, direto, pagina + 1, "proximo");
        if (diff < 0 && pagina > 0) renderizarHistoricoRacao(index, elementoId, direto, pagina - 1, "anterior");
      }
    }, { passive: true, signal: _sig });
  }
}

// Impressão do histórico de ração: uma linha por DIA (data + kg), e nos dias de
// transição a linha abre o detalhe dos dois tipos logo abaixo. Imprime o ciclo
// inteiro, não só a página que está na tela.
function imprimirHistoricoRacao(index) {
  const viveiro = viveiros[index];
  if (!viveiro) return;
  _imprimirRacoesDe(viveiro.nome, viveiro.dataPovoamento, viveiro.racoes);
}

// Mesma impressão, só que do ciclo já encerrado que está aberto no relatório.
// O viveiro já foi despescado e repovoado, então as rações do ciclo ficam
// guardadas no próprio ciclo — não dá para ler de viveiros[index].
function imprimirHistoricoRacaoCiclo() {
  const c = _relImpCiclo;
  if (!c) { _toastErro("Abra o relatório do ciclo para imprimir."); return; }
  _imprimirRacoesDe(c.nomeViveiro, c.dataPovoamento, c.racoes, c.dataEncerramento);
}

function _imprimirRacoesDe(nomeViveiro, dataPovoamento, listaRacoes, dataEncerramento) {
  const racoes = [...(listaRacoes || [])].sort((a, b) => a.data.localeCompare(b.data));
  if (!racoes.length) { _toastErro("Nenhuma ração lançada para imprimir."); return; }
  const viveiro = { nome: nomeViveiro, dataPovoamento };

  // Mesmo agrupamento por dia usado na tela, para os números baterem.
  const porDia = [];
  const mapa = new Map();
  racoes.forEach(r => {
    const d = String(r.data).substring(0, 10);
    let g = mapa.get(d);
    if (!g) { g = { data: d, itens: [], total: 0 }; mapa.set(d, g); porDia.push(g); }
    g.itens.push(r);
    g.total += Number(r.racao) || 0;
  });

  const totalRacao = porDia.reduce((s, g) => s + g.total, 0);
  const media = porDia.length ? totalRacao / porDia.length : 0;
  const maiorDia = porDia.reduce((m, g) => Math.max(m, g.total), 0);
  const hoje = new Date().toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });

  const linhas = porDia.map(g => {
    const dia = calcularDiasCultivo(viveiro.dataPovoamento, g.data);
    const umTipo = g.itens.length === 1 ? (g.itens[0].nomeRacao || "-") : "";
    const detalhe = g.itens.length > 1
      ? `<tr class="det-row"><td></td><td colspan="3">${g.itens.map(it =>
          `<span class="det-item">${_esc(it.nomeRacao || "sem tipo")}: <b>${formatarNumeroBR(it.racao, 1)} kg</b></span>`
        ).join("")}</td></tr>`
      : "";
    return `<tr${g.itens.length > 1 ? ' class="dia-multi"' : ""}>
      <td style="text-align:center">${dia}</td>
      <td>${formatarData(g.data)}</td>
      <td>${g.itens.length > 1 ? `${g.itens.length} rações (transição)` : _esc(umTipo)}</td>
      <td style="text-align:right;font-weight:600">${formatarNumeroBR(g.total, 1)} kg</td>
    </tr>${detalhe}`;
  }).join("");

  const titulo = "Histórico de ração consumida";
  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${titulo}</title>
  <style>
    body{font-family:Arial,sans-serif;padding:24px;color:#222;max-width:760px;margin:0 auto}
    h1{font-size:20px;color:#066b63;margin:0 0 4px;text-align:center}
    .sub{text-align:center;color:#666;font-size:12px;margin:0 0 16px}
    .resumo{display:flex;gap:10px;margin:0 0 16px}
    .rbox{flex:1;border:1px solid #d6e6e4;border-radius:8px;padding:8px 10px;text-align:center}
    .rbox small{display:block;color:#777;font-size:10.5px;text-transform:uppercase;letter-spacing:.4px}
    .rbox b{font-size:14px;color:#066b63}
    table{width:100%;border-collapse:collapse;font-size:12.5px}
    th{background:#066b63;color:#fff;padding:9px 10px;text-align:left}
    td{padding:7px 10px;border-bottom:1px solid #e5e7eb}
    tr.dia-multi td{background:#eef5ff}
    .det-row td{background:#f8fbff;border-bottom:1px solid #e5e7eb;color:#555;font-size:11.5px;padding:4px 10px 6px}
    .det-item{display:inline-block;margin-right:14px}
    .total-row td{font-weight:700;font-size:14px;border-top:2px solid #066b63;border-bottom:none;color:#066b63;background:#fff}
    @media print{body{padding:0}}
  </style></head><body>
  <h1>${titulo}</h1>
  <p class="sub">${_esc(viveiro.nome || "Viveiro")}${dataEncerramento ? ` · ciclo de ${formatarData(dataPovoamento)} a ${formatarData(dataEncerramento)}` : ""} · emitido em ${hoje} · ${porDia.length} dia${porDia.length > 1 ? "s" : ""} com oferta</p>
  <div class="resumo">
    <div class="rbox"><small>Média/dia</small><b>${formatarNumeroBR(media, 1)} kg</b></div>
    <div class="rbox"><small>Maior dia</small><b>${formatarNumeroBR(maiorDia, 1)} kg</b></div>
    <div class="rbox"><small>Dias</small><b>${porDia.length}</b></div>
  </div>
  <table>
    <thead><tr><th style="text-align:center;width:46px">Dia</th><th style="width:110px">Data</th><th>Ração</th><th style="text-align:right;width:110px">Consumo</th></tr></thead>
    <tbody>
      ${linhas}
      <tr class="total-row"><td colspan="3">CONSUMO TOTAL</td><td style="text-align:right">${formatarNumeroBR(totalRacao, 1)} kg</td></tr>
    </tbody>
  </table>
  </body></html>`;

  _imprimirDoc(html);
}

function abrirEdicaoRacao(viveiroIndex, racaoIndex, elementoId, direto, paginaAtual = 0) {
  salvarScroll();
  const viveiro = viveiros[viveiroIndex];
  const racao = viveiro.racoes[racaoIndex];

  const alvo = direto
    ? document.getElementById("area-gestao")
    : document.getElementById(elementoId);

  const acaoVoltar = direto
    ? `voltarParaHistoricoRacaoDireto(${viveiroIndex},${paginaAtual})`
    : `renderizarHistoricoRacao(${viveiroIndex},'${elementoId}',${direto},${paginaAtual}); restaurarScroll()`;

  const tipoAtualIdx = racao.tipoRacaoId
    ? tiposRacao.findIndex(t => t.id === racao.tipoRacaoId) : -1;

  alvo.innerHTML = `
    <div class="form-lancamento">
      <div class="form-topo">
        <div class="form-icone-circulo">
          <svg viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
        </div>
        <span class="form-caption">${abreviarViveiro(viveiro.nome)}</span>
        <h2 class="form-titulo">Editar Ração</h2>
      </div>
      <div class="form-corpo">
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            <label>Data</label>
          </div>
          <input type="date" id="dataEdicaoRacao" value="${racao.data}">
        </div>
        ${tiposRacao.length > 0 ? `
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
            <label>Tipo de ração</label>
          </div>
          <select id="tipoRacaoEdicaoSelect">
            <option value="">— Não especificado —</option>
            ${tiposRacao.map((t, i) => `<option value="${i}" ${i === tipoAtualIdx ? "selected" : ""}>${_esc(t.nome)}</option>`).join("")}
          </select>
        </div>
        ` : ""}
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
            <label>Consumo de ração</label>
          </div>
          <div class="campo-input-unidade">
            <input type="text" inputmode="decimal" id="qtdEdicaoRacao" value="${racao.racao}" placeholder="Ex: 50">
            <span class="campo-unidade">kg</span>
          </div>
        </div>
        <button class="botao-salvar" onclick="_executarSalvamento(this, () => salvarEdicaoRacao(${viveiroIndex}, ${racaoIndex}, '${elementoId}', ${direto}, ${paginaAtual}))">
          <svg viewBox="0 0 24 24" style="width:18px;height:18px;stroke:white;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>
          Salvar
        </button>
        <div class="separador-ou"><span>ou</span></div>
        <button class="botao-voltar-form" onclick="${acaoVoltar}">Voltar</button>
      </div>
    </div>
  `;
}

// ─── EDIÇÃO E EXCLUSÃO DE BIOMETRIAS ──────────────────────────────────────────

function abrirEdicaoBiometria(viveiroIndex, bioIndex, elementoId, direto) {
  salvarScroll();
  const viveiro = viveiros[viveiroIndex];
  const bio = viveiro.biometrias[bioIndex];

  const alvo = direto
    ? document.getElementById("area-gestao")
    : document.getElementById(elementoId);

  const acaoVoltar = direto
    ? `mostrarHistoricoDoViveiroDireto(${viveiroIndex}); abrirHistoricoBiometriaDireto(${viveiroIndex}); restaurarScroll()`
    : `renderizarHistoricoBiometria(${viveiroIndex}, '${elementoId}', ${direto}); restaurarScroll()`;

  alvo.innerHTML = `
    <div class="form-lancamento">
      <div class="form-topo">
        <div class="form-icone-circulo">
          <svg viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="12" rx="2"/><line x1="6" y1="10" x2="6" y2="14"/><line x1="10" y1="10" x2="10" y2="12"/><line x1="14" y1="10" x2="14" y2="12"/><line x1="18" y1="10" x2="18" y2="14"/></svg>
        </div>
        <span class="form-caption">${abreviarViveiro(viveiro.nome)}</span>
        <h2 class="form-titulo">Editar Biometria</h2>
      </div>
      <div class="form-corpo">
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            <label>Data</label>
          </div>
          <input type="date" id="dataEdicaoBio" value="${bio.data}">
        </div>
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="12" rx="2"/><line x1="6" y1="10" x2="6" y2="14"/><line x1="10" y1="10" x2="10" y2="12"/><line x1="14" y1="10" x2="14" y2="12"/><line x1="18" y1="10" x2="18" y2="14"/></svg>
            <label>Gramatura média</label>
          </div>
          <div class="campo-input-unidade">
            <input type="text" inputmode="decimal" id="qtdEdicaoBio" value="${fmtG(bio.gramatura)}" placeholder="Ex: 10,5">
            <span class="campo-unidade">g</span>
          </div>
        </div>
        <button class="botao-salvar" onclick="_executarSalvamento(this, () => salvarEdicaoBiometria(${viveiroIndex}, ${bioIndex}, '${elementoId}', ${direto}))">
          <svg viewBox="0 0 24 24" style="width:18px;height:18px;stroke:white;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>
          Salvar
        </button>
        <div class="separador-ou"><span>ou</span></div>
        <button class="botao-voltar-form" onclick="${acaoVoltar}">Voltar</button>
      </div>
    </div>
  `;
}

async function salvarEdicaoBiometria(viveiroIndex, bioIndex, elementoId, direto) {
  if (_bloqueioViveiro(viveiroIndex)) return;
  const botao = document.querySelector(".botao-salvar");
  if (botao?.disabled) return; // trava contra duplo toque
  const novaData = document.getElementById("dataEdicaoBio").value;
  // parseDecimalBR e não um replace de vírgula na mão: é o mesmo leitor de
  // número usado nos outros 20 campos do app, e entende ponto de milhar também.
  const novaQtd = parseDecimalBR(document.getElementById("qtdEdicaoBio").value);

  if (!novaData || !(novaQtd > 0)) { _toastErro("Preencha a data e uma gramatura maior que zero."); return; }

  // Mesma validação de data do cadastro: não pode ser no futuro nem antes do
  // início do ciclo (a edição pulava essa checagem e deixava passar).
  const _eDataEditBio = _erroDataCiclo(viveiros[viveiroIndex], novaData, true);
  if (_eDataEditBio) { _toastErro(_eDataEditBio); return; }

  // Impede duas biometrias na mesma data (ignora a própria que está sendo editada)
  const dataDuplicada = (viveiros[viveiroIndex].biometrias || [])
    .some((b, idx) => idx !== bioIndex && b.data === novaData);
  if (dataDuplicada) {
    _toastErro("Já existe uma biometria nessa data. Edite ou exclua a existente.");
    return;
  }

  const restaurar = _travarBotao(botao, "Salvando...");
  const bio = viveiros[viveiroIndex].biometrias[bioIndex];
  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurar(); return; }

  // UPDATE de verdade. Antes daqui era DELETE + INSERT, porque a tabela não
  // tinha política de RLS para UPDATE e o banco recusava. O contorno tinha um
  // preço: entre apagar e inserir existia um instante em que a biometria não
  // existia em lugar nenhum — internet caindo ali, o dado do cliente sumia.
  // A política foi criada em 30/08/2026 e o contorno saiu.
  const { error } = await supabaseClient
    .from("biometrias")
    .update({ data: novaData, gramatura: novaQtd })
    .eq("id", bio.id)
    .eq("user_id", usuario.id);

  if (error) { console.log(error); restaurar(); _toastErro("Erro ao salvar: " + error.message); return; }

  // O id não muda mais: é a mesma linha, editada.
  viveiros[viveiroIndex].biometrias[bioIndex].data = novaData;
  viveiros[viveiroIndex].biometrias[bioIndex].gramatura = novaQtd;

  if (direto) {
    mostrarHistoricoDoViveiroDireto(viveiroIndex);
    abrirHistoricoBiometriaDireto(viveiroIndex);
  } else {
    mostrarHistoricoCultivo(viveiroIndex);
    abrirHistoricoBiometria();
  }
  restaurarScroll();
}

function confirmarExcluirBiometria(viveiroIndex, bioIndex, elementoId, direto) {
  const row = document.getElementById(`bio-row-${viveiroIndex}-${bioIndex}`);
  if (!row) return;
  row.innerHTML = `
    <div class="confirmar-exclusao-custo" style="grid-column:1/-1">
      <span>Excluir esta biometria?</span>
      <div style="display:flex;gap:8px;margin-top:8px">
        <button class="ciclo-btn-excluir" style="flex:1" onclick="excluirBiometria(${viveiroIndex}, ${bioIndex}, '${elementoId}', ${direto}, this)">Sim, excluir</button>
        <button class="ciclo-btn-relatorio" style="flex:1" onclick="renderizarHistoricoBiometria(${viveiroIndex}, '${elementoId}', ${direto})">Cancelar</button>
      </div>
    </div>
  `;
}

async function excluirBiometria(viveiroIndex, bioIndex, elementoId, direto, botao) {
  if (_bloqueioViveiro(viveiroIndex)) return;
  if (botao?.disabled) return;
  const restaurar = _travarBotao(botao, "Excluindo...");
  const bio = viveiros[viveiroIndex].biometrias[bioIndex];
  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurar(); return; }

  const { error } = await supabaseClient.from("biometrias").delete().eq("id", bio.id).eq("user_id", usuario.id);

  if (error) { console.log(error); restaurar(); _toastErro("Erro ao excluir."); return; }

  viveiros[viveiroIndex].biometrias.splice(bioIndex, 1);
  renderizarHistoricoBiometria(viveiroIndex, elementoId, direto);
  restaurarScroll();
}

// ─── EDIÇÃO E EXCLUSÃO DE DESPESCAS ───────────────────────────────────────────

function abrirEdicaoDespesca(viveiroIndex, despIndex, elementoId, direto) {
  salvarScroll();
  const viveiro = viveiros[viveiroIndex];
  const desp = viveiro.despescas[despIndex];

  const alvo = direto
    ? document.getElementById("area-gestao")
    : document.getElementById(elementoId);

  const acaoVoltar = direto
    ? `mostrarHistoricoDoViveiroDireto(${viveiroIndex}); abrirHistoricoDespescaDireto(${viveiroIndex}); restaurarScroll()`
    : `renderizarHistoricoDespesca(${viveiroIndex}, '${elementoId}', ${direto}); restaurarScroll()`;

  alvo.innerHTML = `
    <div class="form-lancamento">
      <div class="form-topo">
        <div class="form-icone-circulo">
          <svg viewBox="0 0 24 24"><path d="M21 12s-4 6-9 6-9-6-9-6 4-6 9-6 9 6 9 6"/><circle cx="17" cy="12" r="1.5"/><path d="M3 12l-2-3.5M3 12l-2 3.5"/></svg>
        </div>
        <span class="form-caption">${abreviarViveiro(viveiro.nome)}</span>
        <h2 class="form-titulo">Editar Despesca</h2>
      </div>
      <div class="form-corpo">
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            <label>Data</label>
          </div>
          <input type="date" id="dataEdicaoDesp" value="${desp.data}">
        </div>
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
            <label>Quantidade</label>
          </div>
          <div class="campo-input-unidade">
            <input type="text" inputmode="decimal" id="qtdEdicaoDesp" value="${desp.quantidadeKg}" placeholder="Ex: 500">
            <span class="campo-unidade">kg</span>
          </div>
        </div>
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="M7 21h10"/><path d="M12 3v18"/><path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/></svg>
            <label>Peso médio</label>
          </div>
          <div class="campo-input-unidade">
            <input type="text" inputmode="decimal" id="pesoEdicaoDesp" value="${desp.pesoMedio}" placeholder="Ex: 12">
            <span class="campo-unidade">g</span>
          </div>
        </div>
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
            <label>Preço de venda por kg</label>
          </div>
          <div class="campo-input-unidade">
            <input type="text" inputmode="decimal" id="precoEdicaoDesp" value="${desp.precoKg ? formatarNumeroBR(desp.precoKg, 2) : ""}" placeholder="Ex: 16,00" onblur="formatarMoedaBlur(this)">
            <span class="campo-unidade">R$</span>
          </div>
        </div>
        <button class="botao-salvar" onclick="_executarSalvamento(this, () => salvarEdicaoDespesca(${viveiroIndex}, ${despIndex}, '${elementoId}', ${direto}))">
          <svg viewBox="0 0 24 24" style="width:18px;height:18px;stroke:white;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>
          Salvar
        </button>
        <div class="separador-ou"><span>ou</span></div>
        <button class="botao-voltar-form" onclick="${acaoVoltar}">Voltar</button>
      </div>
    </div>
  `;
}

async function salvarEdicaoDespesca(viveiroIndex, despIndex, elementoId, direto) {
  if (_bloqueioViveiro(viveiroIndex)) return;
  const botao = document.querySelector(".botao-salvar");
  if (botao?.disabled) return; // trava contra duplo toque
  const novaData = document.getElementById("dataEdicaoDesp").value;
  const novaQtd = parseDecimalBR(document.getElementById("qtdEdicaoDesp").value);
  const novoPeso = parseDecimalBR(document.getElementById("pesoEdicaoDesp").value);
  const novoPreco = parseMoedaBR(document.getElementById("precoEdicaoDesp")?.value || "0") || null;

  // Preço também é obrigatório aqui: se fosse exigido só no lançamento, dava
  // para apagá-lo depois abrindo a edição — e a despesca voltaria a ser
  // valorizada pelo preço da despesca final.
  if (!novaData || !(novaQtd > 0) || !(novoPeso > 0) || !(novoPreco > 0)) { _toastErro("Preencha todos os campos com valores maiores que zero, inclusive o preço."); return; }

  const restaurar = _travarBotao(botao, "Salvando...");
  const desp = viveiros[viveiroIndex].despescas[despIndex];
  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurar(); return; }

  // UPDATE de verdade — ver a nota em salvarEdicaoBiometria. Aqui o contorno
  // era ainda mais arriscado: a despesca carrega quantidade, peso e preço, e
  // é dela que saem produção, FCA e receita do ciclo.
  const { error } = await supabaseClient
    .from("despescas")
    .update({
      data: novaData,
      quantidade_kg: novaQtd,
      peso_medio: novoPeso,
      preco_kg: novoPreco,
    })
    .eq("id", desp.id)
    .eq("user_id", usuario.id);

  if (error) { console.log(error); restaurar(); _toastErro("Erro ao salvar: " + error.message); return; }

  viveiros[viveiroIndex].despescas[despIndex].data = novaData;
  viveiros[viveiroIndex].despescas[despIndex].quantidadeKg = novaQtd;
  viveiros[viveiroIndex].despescas[despIndex].pesoMedio = novoPeso;
  viveiros[viveiroIndex].despescas[despIndex].precoKg = novoPreco;

  if (direto) {
    mostrarHistoricoDoViveiroDireto(viveiroIndex);
    abrirHistoricoDespescaDireto(viveiroIndex);
  } else {
    mostrarHistoricoCultivo(viveiroIndex);
    abrirHistoricoDespesca();
  }
  restaurarScroll();
}

function confirmarExcluirDespesca(viveiroIndex, despIndex, elementoId, direto) {
  const row = document.getElementById(`desp-row-${viveiroIndex}-${despIndex}`);
  if (!row) return;
  row.innerHTML = `
    <div class="confirmar-exclusao-custo" style="grid-column:1/-1">
      <span>Excluir esta despesca?</span>
      <div style="display:flex;gap:8px;margin-top:8px">
        <button class="ciclo-btn-excluir" style="flex:1" onclick="excluirDespesca(${viveiroIndex}, ${despIndex}, '${elementoId}', ${direto}, this)">Sim, excluir</button>
        <button class="ciclo-btn-relatorio" style="flex:1" onclick="renderizarHistoricoDespesca(${viveiroIndex}, '${elementoId}', ${direto})">Cancelar</button>
      </div>
    </div>
  `;
}

async function excluirDespesca(viveiroIndex, despIndex, elementoId, direto, botao) {
  if (_bloqueioViveiro(viveiroIndex)) return;
  if (botao?.disabled) return;
  const restaurar = _travarBotao(botao, "Excluindo...");
  const desp = viveiros[viveiroIndex].despescas[despIndex];
  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurar(); return; }

  const { error } = await supabaseClient.from("despescas").delete().eq("id", desp.id).eq("user_id", usuario.id);

  if (error) { console.log(error); restaurar(); _toastErro("Erro ao excluir."); return; }

  viveiros[viveiroIndex].despescas.splice(despIndex, 1);
  renderizarHistoricoDespesca(viveiroIndex, elementoId, direto);
  restaurarScroll();
}

function voltarParaHistoricoRacaoDireto(viveiroIndex, paginaAtual = 0) {
  mostrarHistoricoDoViveiroDireto(viveiroIndex);
  abrirHistoricoRacaoDireto(viveiroIndex, paginaAtual);
  restaurarScroll();
}

async function salvarEdicaoRacao(viveiroIndex, racaoIndex, elementoId, direto, paginaAtual = 0) {
  if (_bloqueioViveiro(viveiroIndex)) return;
  const botao = document.querySelector(".botao-salvar");
  if (botao?.disabled) return; // trava contra duplo toque
  const novaData = document.getElementById("dataEdicaoRacao").value;
  const novaQtd = parseDecimalBR(document.getElementById("qtdEdicaoRacao").value);

  if (!novaData || isNaN(novaQtd) || novaQtd < 0) {
    _toastErro("Preencha a data e a quantidade (pode ser 0).");
    return;
  }

  // Mesmas validações do cadastro (a edição pulava as duas): a data não pode
  // ser futura nem anterior ao início do ciclo, e não pode haver duas rações do
  // MESMO TIPO no mesmo dia (ignora a própria, que está sendo editada). Desde
  // a transição, dois lançamentos no mesmo dia são válidos — só não do mesmo tipo.
  const _eDataEditR = _erroDataCiclo(viveiros[viveiroIndex], novaData, true);
  if (_eDataEditR) { _toastErro(_eDataEditR); return; }
  const _tipoIdxDup = document.getElementById("tipoRacaoEdicaoSelect")?.value;
  const _tipoDup = (_tipoIdxDup !== "" && _tipoIdxDup !== undefined) ? tiposRacao[_tipoIdxDup] : null;
  const _tipoIdDup = _tipoDup ? _tipoDup.id : null;
  const _dupEditR = (viveiros[viveiroIndex].racoes || [])
    .some((r, idx) => idx !== racaoIndex
      && String(r.data).substring(0, 10) === novaData
      && (r.tipoRacaoId || null) === _tipoIdDup);
  if (_dupEditR) { _toastErro(`Já existe essa ração em ${formatarData(novaData)}.`); return; }

  const restaurar = _travarBotao(botao, "Salvando...");
  const racao = viveiros[viveiroIndex].racoes[racaoIndex];
  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurar(); return; }

  const novoTipoIdx = document.getElementById("tipoRacaoEdicaoSelect")?.value;
  const novoTipo = (novoTipoIdx !== "" && novoTipoIdx !== undefined)
    ? tiposRacao[novoTipoIdx] : null;

  // UPDATE de verdade — ver a nota em salvarEdicaoBiometria.
  const _campos = {
    data: novaData,
    racao: novaQtd,
    nome_racao: novoTipo ? novoTipo.nome : null,
    tipo_racao_id: novoTipo ? novoTipo.id : null,
    custo_por_kg: _precoEdicaoRacao(racao, novoTipo),
  };
  let { error } = await supabaseClient
    .from("racoes").update(_campos)
    .eq("id", racao.id).eq("user_id", usuario.id);

  // Banco ainda sem a coluna do preço: salva a edição sem ela.
  if (error && _erroColunaCustoRacao(error)) {
    ({ error } = await supabaseClient
      .from("racoes").update(_semCustoPorKg([_campos])[0])
      .eq("id", racao.id).eq("user_id", usuario.id));
  }

  if (error) { restaurar(); _toastErro("Erro ao salvar: " + error.message); return; }

  // A data antiga é lida ANTES de sobrescrever o objeto: é ela que diz de qual
  // dia os custos automáticos de protocolo precisam ser refeitos, logo abaixo.
  const dataAntiga = racao.data;
  viveiros[viveiroIndex].racoes[racaoIndex] = {
    id: racao.id, data: novaData, racao: novaQtd,
    nomeRacao: novoTipo ? novoTipo.nome : null,
    tipoRacaoId: novoTipo ? novoTipo.id : null,
    custoPorKg: _precoEdicaoRacao(racao, novoTipo),
  };

  // Os protocolos atrelados à ração dosam por kg lançado: ao corrigir o
  // lançamento, o custo automático precisa ser refeito, senão continua cobrando
  // pela quantidade antiga. Limpa a data antiga (e a nova, se mudou) e reaplica.
  let _protFalhasEd = [];
  try {
    await _removerCustosAutoRacao(viveiroIndex, dataAntiga);
    if (novaData !== dataAntiga) await _removerCustosAutoRacao(viveiroIndex, novaData);
    if (novaQtd > 0) {
      const _pr = await _aplicarProtocolosRacao(viveiroIndex, novaQtd, novaData);
      _protFalhasEd = _pr.falhas || [];
    }
  } catch (e) { console.log("Protocolo ração (edição):", e); _protFalhasEd = ["protocolo automático"]; }
  if (_protFalhasEd.length) {
    setTimeout(() => _toastErro("Ração atualizada, mas o custo automático de " + _protFalhasEd.join(", ") + " não entrou. Confira a conexão e relance o protocolo."), 900);
  }

  // Custo de ração derivado dos lançamentos — recalcula em memória
  _montarCustoRacaoVirtual();

  if (direto) {
    voltarParaHistoricoRacaoDireto(viveiroIndex, paginaAtual);
  } else {
    mostrarHistoricoCultivo(viveiroIndex);
    abrirHistoricoRacao(paginaAtual);
  }
  restaurarScroll();
}

// Preço por kg de UM lançamento de ração.
//
// Vale o preço gravado no dia do lançamento. Antes o custo saía sempre do
// preço ATUAL do catálogo, então reajustar uma ração no meio do ciclo
// reescrevia todos os lançamentos anteriores: a ração comprada a R$ 4,50 e já
// consumida virava R$ 4,80 no relatório, e o custo do ciclo mudava sozinho.
//
// Lançamento antigo (anterior a esta coluna) não tem preço gravado e continua
// usando o catálogo — é o melhor palpite disponível para ele, e nenhum número
// muda por causa da correção.
function _precoKgRacao(r) {
  const gravado = Number(r && r.custoPorKg);
  if (gravado > 0) return gravado;
  const t = tiposRacao.find(x => x.id === (r && r.tipoRacaoId));
  return t ? (Number(t.custoPorKg) || 0) : 0;
}

// A coluna custo_por_kg de "racoes" é nova e pode não existir ainda no banco
// de quem não rodou a migração. Sem esta rede, o lançamento de ração falha
// inteiro com "Could not find the 'custo_por_kg' column" — o app para de
// salvar ração por causa de um campo que é só um detalhe do custo.
// Tenta com a coluna; se o banco não a conhece, repete sem ela.
function _erroColunaCustoRacao(error) {
  const m = ((error && error.message) || "").toLowerCase();
  return m.includes("custo_por_kg");
}

function _semCustoPorKg(linhas) {
  return linhas.map(l => { const c = { ...l }; delete c.custo_por_kg; return c; });
}

// Preço de um lançamento ao EDITAR. Corrigir a quantidade ou a data não pode
// reprecificar o dia — o preço gravado fica. Trocar o TIPO é outra coisa: o
// lançamento passa a ser de outra ração, então vale o preço dessa ração.
function _precoEdicaoRacao(racaoAtual, novoTipo) {
  const mudouTipo = (novoTipo ? novoTipo.id : null) !== (racaoAtual.tipoRacaoId || null);
  if (mudouTipo) return novoTipo ? (Number(novoTipo.custoPorKg) || null) : null;
  return racaoAtual.custoPorKg != null ? racaoAtual.custoPorKg : null;
}

// Ração derivada de um viveiro: preço do catálogo × kg lançados no ciclo
// ativo. Fonte única usada pelo registro em memória E pelo congelamento no
// encerramento — os dois nunca podem divergir.
function _racaoDerivada(v) {
  const lancs = (v.racoes || []).filter(r => r.tipoRacaoId && r.racao > 0);
  if (!lancs.length) return null;
  const qtdG = lancs.reduce((s, r) => s + r.racao * 1000, 0);
  const valor = lancs.reduce((s, r) => s + r.racao * _precoKgRacao(r), 0);
  return { qtdG, valor, data: lancs.map(r => r.data).sort()[0] };
}

// Custo de "Ração" é sempre DERIVADO dos lançamentos. Este helper (re)monta um
// registro em memória por viveiro (marcado com `derivado: true` — a flag
// `virtual` é reservada ao rateio de custo fixo no financeiro) e descarta
// registros gravados de Ração do ciclo ativo (o modelo antigo acumulava no
// banco e divergia). Registros de ciclos ENCERRADOS permanecem como estão.
function _montarCustoRacaoVirtual() {
  for (const v of viveiros) {
    const cicloId = v.cicloId || null;
    const ini = v.dataPreparacao || v.dataPovoamento || null;
    v.custos = (v.custos || []).filter(c => {
      if (c.derivado) return false; // remonta sempre
      if (!(c.categoria === "Ração" && c.nomeProduto === "Ração")) return true;
      if (cicloId && (c.cicloId || null) === cicloId) return false;   // substituído pelo derivado
      if (!c.cicloId && ini && c.data >= ini) return false;           // cairia na janela do ciclo ativo
      return true;
    });
    const der = _racaoDerivada(v);
    if (!der) continue;
    v.custos.push({
      id: null, derivado: true, tipo: "produto", produtoId: null,
      nomeProduto: "Ração", quantidadeG: der.qtdG, valor: der.valor,
      categoria: "Ração", data: der.data,
      observacao: null, cicloId,
    });
  }
}

function confirmarExcluirRacao(viveiroIndex, racaoIndex, elementoId, direto, pagina = 0) {
  const row = document.getElementById(`racao-row-${viveiroIndex}-${racaoIndex}`);
  if (!row) return;
  row.innerHTML = `
    <div class="confirmar-exclusao-custo" style="grid-column:1/-1">
      <span>Excluir este lançamento de ração?</span>
      <div style="display:flex;gap:8px;margin-top:8px">
        <button class="ciclo-btn-excluir" style="flex:1" onclick="excluirRacao(${viveiroIndex},${racaoIndex},'${elementoId}',${direto},${pagina},this)">Sim, excluir</button>
        <button class="ciclo-btn-relatorio" style="flex:1" onclick="renderizarHistoricoRacao(${viveiroIndex},'${elementoId}',${direto},${pagina})">Cancelar</button>
      </div>
    </div>
  `;
}

async function excluirRacao(viveiroIndex, racaoIndex, elementoId, direto, pagina = 0, botao) {
  if (_bloqueioViveiro(viveiroIndex)) return;
  if (botao?.disabled) return;
  const racao = viveiros[viveiroIndex].racoes[racaoIndex];

  if (!racao || !racao.id) {
    _toastErro("Erro: lançamento sem ID.");
    return;
  }

  const restaurar = _travarBotao(botao, "Excluindo...");
  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurar(); return; }

  const { data: deletado, error } = await supabaseClient
    .from("racoes")
    .delete()
    .eq("id", racao.id)
    .eq("user_id", usuario.id)
    .select();

  if (error) {
    console.log(error);
    restaurar();
    _toastErro("Erro ao excluir lançamento.");
    return;
  }

  if (!deletado || deletado.length === 0) {
    restaurar();
    _toastErro("Não foi possível excluir. Verifique sua conexão ou permissão.");
    return;
  }

  const dataExcluida = racao.data;
  viveiros[viveiroIndex].racoes.splice(racaoIndex, 1);

  // Sem o lançamento de ração, o custo que os protocolos dosaram a partir dele
  // não tem mais razão de existir — ficaria órfão inflando o custo do ciclo.
  try { await _removerCustosAutoRacao(viveiroIndex, dataExcluida); }
  catch (e) { console.log("Protocolo ração (exclusão):", e); }

  // Custo de ração derivado dos lançamentos — recalcula em memória
  _montarCustoRacaoVirtual();

  const paginaAjustada = Math.min(pagina, Math.max(0, Math.ceil((viveiros[viveiroIndex].racoes.length) / 30) - 1));
  renderizarHistoricoRacao(viveiroIndex, elementoId, direto, paginaAjustada);
  restaurarScroll();
}

// ═══ DIA DE TRANSIÇÃO: EDITAR / EXCLUIR O DIA INTEIRO ═════════════════════════
// Num dia com 2 rações, mexer em uma só deixaria o dia pela metade (e o total
// do dia errado). Então o produtor edita as duas de uma vez — numa tela igual à
// de lançar — ou apaga o dia inteiro.

// Lançamentos de ração de um dia, com o índice original no array do viveiro.
function _racoesDoDia(viveiroIndex, dataYmd) {
  return (viveiros[viveiroIndex].racoes || [])
    .map((r, idx) => ({ r, idx }))
    .filter(x => String(x.r.data).substring(0, 10) === dataYmd);
}

const _SVG_SACO = `<path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/>`;
const _SVG_BALANCA = `<path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="M7 21h10"/><path d="M12 3v18"/><path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/>`;

function abrirEdicaoDiaRacao(viveiroIndex, dataYmd, elementoId, direto, pagina = 0) {
  if (_bloqueioViveiro(viveiroIndex)) return;
  const viveiro = viveiros[viveiroIndex];
  const itens = _racoesDoDia(viveiroIndex, dataYmd);
  if (!itens.length) return;
  // Mesmo alvo da edição de uma ração: na tela "direto" ocupa a área toda; no
  // histórico normal desenha DENTRO do container (senão o Voltar/Salvar perdem
  // o elemento para onde voltar).
  const alvo = direto
    ? document.getElementById("area-gestao")
    : document.getElementById(elementoId);
  if (!alvo) return;
  salvarScroll();

  const acaoVoltar = direto
    ? `voltarParaHistoricoRacaoDireto(${viveiroIndex},${pagina})`
    : `renderizarHistoricoRacao(${viveiroIndex},'${elementoId}',${direto},${pagina}); restaurarScroll()`;

  const blocos = itens.map((x, i) => {
    const idxTipo = tiposRacao.findIndex(t => t.id === x.r.tipoRacaoId);
    return `
      <div class="racao-2bloco" style="margin-top:${i === 0 ? "4px" : "12px"}">
        <div class="racao-2topo"><span class="racao-2tag"><i>${i + 1}</i> ${i + 1}ª ração</span></div>
        <div class="campo-form">
          <div class="campo-label"><svg class="campo-icone" viewBox="0 0 24 24">${_SVG_SACO}</svg><label>Tipo de ração</label></div>
          <select id="edDiaTipo${i}">
            <option value="">— Não especificado —</option>
            ${tiposRacao.map((t, k) => `<option value="${k}"${k === idxTipo ? " selected" : ""}>${_esc(t.nome)}</option>`).join("")}
          </select>
        </div>
        <div class="campo-form">
          <div class="campo-label"><svg class="campo-icone" viewBox="0 0 24 24">${_SVG_BALANCA}</svg><label>Consumo</label></div>
          <div class="campo-input-unidade"><input type="text" inputmode="decimal" id="edDiaQtd${i}" value="${formatarNumeroBR(x.r.racao, 2)}"><span class="campo-unidade">kg</span></div>
        </div>
      </div>`;
  }).join("");

  alvo.innerHTML = `
    <div class="form-lancamento">
      <div class="form-topo">
        <div class="form-icone-circulo"><svg viewBox="0 0 24 24">${_SVG_SACO}</svg></div>
        <span class="form-caption">${abreviarViveiro(viveiro.nome)}</span>
        <h2 class="form-titulo">Editar o dia</h2>
      </div>
      <div class="form-corpo">
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            <label>Data</label>
          </div>
          <input type="date" id="edDiaData" value="${dataYmd}">
        </div>
        ${blocos}
        <button class="botao-salvar" style="margin-top:14px" onclick="salvarEdicaoDiaRacao(${viveiroIndex},'${dataYmd}','${elementoId}',${direto},${pagina})">
          <svg viewBox="0 0 24 24" style="width:18px;height:18px;stroke:white;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>
          Salvar as ${itens.length} rações
        </button>
        <div class="separador-ou"><span>ou</span></div>
        <button class="botao-voltar-form" onclick="${acaoVoltar}">Voltar</button>
      </div>
    </div>`;
}

async function salvarEdicaoDiaRacao(viveiroIndex, dataYmd, elementoId, direto, pagina = 0) {
  if (_bloqueioViveiro(viveiroIndex)) return;
  const botao = document.querySelector(".botao-salvar");
  if (botao?.disabled) return; // trava contra duplo toque
  const itens = _racoesDoDia(viveiroIndex, dataYmd);
  if (!itens.length) return;

  const novaData = document.getElementById("edDiaData")?.value;
  if (!novaData) { _toastErro("Informe a data."); return; }
  const eData = _erroDataCiclo(viveiros[viveiroIndex], novaData, true);
  if (eData) { _toastErro(eData); return; }

  const novos = [];
  for (let i = 0; i < itens.length; i++) {
    const qtd = parseDecimalBR(document.getElementById("edDiaQtd" + i)?.value);
    if (isNaN(qtd) || qtd < 0) { _toastErro(`Preencha a quantidade da ${i + 1}ª ração.`); return; }
    const tIdx = document.getElementById("edDiaTipo" + i)?.value;
    const t = (tIdx !== "" && tIdx !== undefined) ? tiposRacao[tIdx] : null;
    novos.push({ idx: itens[i].idx, id: itens[i].r.id, qtd, tipo: t });
  }

  // As rações do dia têm que ser de tipos DIFERENTES entre si.
  const tiposIds = novos.map(n => (n.tipo ? n.tipo.id : null));
  if (new Set(tiposIds).size !== tiposIds.length) {
    _toastErro("As rações do dia precisam ser de tipos diferentes."); return;
  }
  // Mudou de data? Não pode colidir com uma ração do mesmo tipo já existente lá.
  if (novaData !== dataYmd) {
    const idsDoDia = new Set(itens.map(x => x.r.id));
    const conflito = (viveiros[viveiroIndex].racoes || []).some(r =>
      !idsDoDia.has(r.id)
      && String(r.data).substring(0, 10) === novaData
      && tiposIds.includes(r.tipoRacaoId || null));
    if (conflito) { _toastErro(`Já existe ração desse tipo em ${formatarData(novaData)}.`); return; }
  }

  const restaurar = _travarBotao(botao, "Salvando...");
  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurar(); return; }

  for (const n of novos) {
    const { error } = await supabaseClient
      .from("racoes")
      .update({
        data: novaData, racao: n.qtd,
        nome_racao: n.tipo ? n.tipo.nome : null,
        tipo_racao_id: n.tipo ? n.tipo.id : null,
      })
      .eq("id", n.id)
      .eq("user_id", usuario.id);
    if (error) { restaurar(); _toastErro("Erro ao salvar: " + error.message); return; }
    viveiros[viveiroIndex].racoes[n.idx] = {
      id: n.id, data: novaData, racao: n.qtd,
      nomeRacao: n.tipo ? n.tipo.nome : null,
      tipoRacaoId: n.tipo ? n.tipo.id : null,
    };
  }

  // Protocolos dosam por kg do dia: refaz o custo automático com o novo total.
  try {
    await _removerCustosAutoRacao(viveiroIndex, dataYmd);
    if (novaData !== dataYmd) await _removerCustosAutoRacao(viveiroIndex, novaData);
    const totalDia = novos.reduce((s, n) => s + n.qtd, 0);
    if (totalDia > 0) await _aplicarProtocolosRacao(viveiroIndex, totalDia, novaData);
  } catch (e) { console.log("Protocolo ração (edição do dia):", e); }

  _montarCustoRacaoVirtual();
  restaurar();
  _toastSucesso("Dia atualizado!");
  // Volta pelo mesmo caminho da edição de uma ração: reconstrói a tela do
  // histórico antes de desenhar a lista (o container pode ter sido substituído).
  if (direto) {
    voltarParaHistoricoRacaoDireto(viveiroIndex, pagina);
  } else {
    mostrarHistoricoCultivo(viveiroIndex);
    abrirHistoricoRacao(pagina);
    restaurarScroll();
  }
}

function confirmarExcluirDiaRacao(viveiroIndex, dataYmd, elementoId, direto, pagina, grupoId) {
  const box = document.getElementById(grupoId);
  if (!box) return;
  const n = _racoesDoDia(viveiroIndex, dataYmd).length;
  box.innerHTML = `
    <div class="confirmar-exclusao-custo">
      <span>Excluir as <b>${n} rações</b> de ${formatarData(dataYmd)}?</span>
      <div style="display:flex;gap:8px;margin-top:8px">
        <button class="ciclo-btn-excluir" style="flex:1" onclick="excluirDiaRacao(${viveiroIndex},'${dataYmd}','${elementoId}',${direto},${pagina},this)">Sim, excluir o dia</button>
        <button class="ciclo-btn-relatorio" style="flex:1" onclick="renderizarHistoricoRacao(${viveiroIndex},'${elementoId}',${direto},${pagina})">Cancelar</button>
      </div>
    </div>`;
}

async function excluirDiaRacao(viveiroIndex, dataYmd, elementoId, direto, pagina, botao) {
  if (_bloqueioViveiro(viveiroIndex)) return;
  if (botao?.disabled) return;
  const itens = _racoesDoDia(viveiroIndex, dataYmd);
  const ids = itens.map(x => x.r.id).filter(Boolean);
  if (!ids.length) { _toastErro("Erro: lançamentos sem ID."); return; }

  const restaurar = _travarBotao(botao, "Excluindo...");
  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurar(); return; }

  const { data: deletado, error } = await supabaseClient
    .from("racoes").delete().in("id", ids).eq("user_id", usuario.id).select();

  if (error) { console.log(error); restaurar(); _toastErro("Erro ao excluir o dia."); return; }
  if (!deletado || deletado.length === 0) {
    restaurar(); _toastErro("Não foi possível excluir. Verifique sua conexão ou permissão."); return;
  }

  // Remove do estado local de trás pra frente, para os índices não escorregarem.
  itens.map(x => x.idx).sort((a, b) => b - a)
    .forEach(i => viveiros[viveiroIndex].racoes.splice(i, 1));

  try { await _removerCustosAutoRacao(viveiroIndex, dataYmd); }
  catch (e) { console.log("Protocolo ração (exclusão do dia):", e); }

  _montarCustoRacaoVirtual();
  restaurar();
  _toastSucesso("Dia excluído.");
  const paginaAjustada = Math.min(pagina, Math.max(0, Math.ceil(viveiros[viveiroIndex].racoes.length / 30) - 1));
  renderizarHistoricoRacao(viveiroIndex, elementoId, direto, paginaAjustada);
  restaurarScroll();
}

// ═══ CICLOS ════════════════════════════════════════════════════════════════════

function reiniciarCiclo(index) {
  mostrarFormularioReinicio(index);
}

function mostrarFormularioReinicio(index, modo = "reiniciar") {
  const viveiro = viveiros[index];
  const area = document.getElementById("area-gestao");
  const hoje = _hojeLocal();
  const povoar = modo === "povoar";

  area.innerHTML = `
    <div class="form-lancamento">
      <div class="form-topo">
        <div class="form-icone-circulo" style="${povoar ? "" : "background:rgba(239,68,68,0.08);border-color:rgba(239,68,68,0.2)"}">
          ${povoar
            ? `<svg viewBox="0 0 24 24"><ellipse cx="12" cy="9" rx="9" ry="4"/><path d="M3 9v5c0 2.2 4 4 9 4s9-1.8 9-4V9"/></svg>`
            : `<svg viewBox="0 0 24 24" style="stroke:#ef4444"><polyline points="23 4 23 10 17 10"/><path d="M20.49 9A9 9 0 0 0 5.64 5.64L1 10m22 4l-4.64 4.36A9 9 0 0 1 3.51 15"/></svg>`}
        </div>
        <span class="form-caption">${abreviarViveiro(viveiro.nome)}</span>
        <h2 class="form-titulo">${povoar ? "Povoar Viveiro" : "Reiniciar Ciclo"}</h2>
      </div>
      ${povoar ? "" : `<div class="aviso-reinicio">
        <svg viewBox="0 0 24 24" style="width:16px;height:16px;stroke:#b45309;fill:none;stroke-width:2;flex-shrink:0"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
        <span>Todo o histórico de ração, biometrias e despescas será <strong>apagado</strong>.</span>
      </div>`}
      <div class="form-corpo">
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            <label>${povoar ? "Data de povoamento" : "Nova data de povoamento"}</label>
          </div>
          <input type="date" id="novoPovoamento" value="${hoje}">
        </div>
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
            <label>Novo total povoado</label>
          </div>
          <input type="text" id="novoTotal" placeholder="Ex: 50.000" oninput="formatarPopulacao(this);_previewCustoPL()">
        </div>
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
            <label>Valor do milheiro <span style="font-weight:400;color:#9ca3af">(opcional)</span></label>
          </div>
          <input type="text" inputmode="decimal" id="novoValorMilheiro" placeholder="Ex: 14,00" oninput="_previewCustoPL()">
          <div id="preview-custo-pl" style="display:none;margin-top:7px;padding:8px 11px;background:#ecfdf5;border-radius:9px;font-size:12.5px;color:rgb(6,107,99);font-weight:600;line-height:1.4"></div>
        </div>
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
            <label>Laboratório</label>
          </div>
          <input type="text" id="novoLaboratorio" placeholder="Nome do laboratório">
        </div>
        <div id="msg-reinicio-erro" style="display:none;color:#ef4444;font-size:13px;margin:4px 0 8px;text-align:center;font-weight:500"></div>
        <button class="botao-salvar ${povoar ? "" : "botao-alerta"}" onclick="salvarNovoCiclo(${index}, '${modo}')">
          ${povoar
            ? `<svg viewBox="0 0 24 24" style="width:18px;height:18px;stroke:white;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><ellipse cx="12" cy="9" rx="9" ry="4"/><path d="M3 9v5c0 2.2 4 4 9 4s9-1.8 9-4V9"/></svg> Povoar viveiro`
            : `<svg viewBox="0 0 24 24" style="width:18px;height:18px;stroke:white;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><polyline points="23 4 23 10 17 10"/><path d="M20.49 9A9 9 0 0 0 5.64 5.64L1 10m22 4l-4.64 4.36A9 9 0 0 1 3.51 15"/></svg> Confirmar reinício`}
        </button>
        <div class="separador-ou"><span>ou</span></div>
        <button class="botao-voltar-form" onclick="abrirViveiro(${index})">Cancelar</button>
      </div>
    </div>
  `;
}

// Mostra ao vivo o custo da pós-larva enquanto o usuário digita o total e o
// valor do milheiro: custo = (total ÷ 1000) × valor do milheiro. Fica só na
// tela; o lançamento de verdade acontece no salvarNovoCiclo.
function _previewCustoPL() {
  const box = document.getElementById("preview-custo-pl");
  if (!box) return;
  const totalEl = document.getElementById("novoTotal");
  const milEl = document.getElementById("novoValorMilheiro");
  const total = Number((totalEl?.value || "").replace(/\D/g, ""));
  const valMil = parseMoedaBR(milEl?.value || "");
  if (!(total > 0) || !(valMil > 0)) { box.style.display = "none"; return; }
  const milheiros = total / 1000;
  const custo = Math.round(milheiros * valMil * 100) / 100;
  const milTxt = formatarNumeroBR(milheiros, milheiros % 1 === 0 ? 0 : 2);
  box.innerHTML = `Custo da pós-larva: <b>R$ ${formatarNumeroBR(custo, 2)}</b><br>` +
    `<span style="font-weight:400;color:#4b8a85">${milTxt} milheiros × R$ ${formatarNumeroBR(valMil, 2)} — será lançado como custo automaticamente.</span>`;
  box.style.display = "block";
}

// CORREÇÃO: salvarNovoCiclo agora salva no banco de dados
async function salvarNovoCiclo(index, modo = "reiniciar") {
  if (_bloqueioViveiro(index)) return;
  const botao = document.querySelector(".botao-salvar");
  if (botao?.disabled) return; // trava contra duplo toque

  const novoPovoamento = document.getElementById("novoPovoamento").value;
  const novoTotal = document.getElementById("novoTotal").value.replace(/\D/g, "");
  const novoLaboratorio = document.getElementById("novoLaboratorio").value;

  const erroReinicio = document.getElementById("msg-reinicio-erro");
  const mostrarErroReinicio = (msg) => { if (erroReinicio) { erroReinicio.textContent = msg; erroReinicio.style.display = "block"; } };
  if (erroReinicio) erroReinicio.style.display = "none";

  if (!novoPovoamento || !novoTotal || !novoLaboratorio) {
    mostrarErroReinicio("Preencha todos os campos.");
    return;
  }

  const restaurar = _travarBotao(botao, "Salvando...");

  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurar(); return; }

  // Povoar (prep cultivo) continua o MESMO ciclo (mantém o ciclo_id da preparação,
  // para os custos de preparação seguirem no ciclo). Reiniciar começa um ciclo novo.
  const povoar = modo === "povoar";
  const novoCicloId = povoar ? (viveiros[index].cicloId || _novoCicloId()) : _novoCicloId();

  // Reinício ATÔMICO via RPC (função reiniciar_ciclo no Postgres): apagar os
  // registros do ciclo anterior e avançar o viveiro para o ciclo novo acontecem
  // na MESMA transação — ou tudo, ou nada. Assim uma queda de internet no meio
  // nunca deixa um ciclo novo convivendo com rações/biometrias velhas (que
  // voltariam "coladas" no ciclo atual, pois na abertura os lançamentos são lidos
  // por viveiro_id). Num erro, nada muda no banco e a tela não avança.
  const { error } = await supabaseClient.rpc("reiniciar_ciclo", {
    p_viveiro: viveiros[index].id,
    p_povoamento: novoPovoamento,
    p_total: novoTotal,
    p_laboratorio: novoLaboratorio,
    p_ciclo_id: novoCicloId,
  });

  if (error) {
    console.log(error);
    restaurar();
    mostrarErroReinicio("Erro ao salvar o novo ciclo. Tente novamente.");
    return;
  }

  // Atualizar estado local (só depois do sucesso completo no banco)
  viveiros[index].dataPovoamento = novoPovoamento;
  viveiros[index].totalPovoado = novoTotal;
  viveiros[index].laboratorio = novoLaboratorio;
  viveiros[index].cicloId = novoCicloId;
  // Espelha o que a RPC faz: reiniciar (ciclo novo) zera a data de preparação
  // pra o rateio começar no povoamento, não na preparação do ciclo anterior;
  // povoar (mesmo ciclo) mantém a preparação. Sem isto, o estado local ficaria
  // com a data antiga até um recarregar.
  if (!povoar) viveiros[index].dataPreparacao = null;
  viveiros[index].racoes = [];
  viveiros[index].biometrias = [];
  viveiros[index].despescas = [];
  _montarCustoRacaoVirtual(); // zera o custo de ração derivado do ciclo novo

  // Pós-larva: se o usuário informou o valor do milheiro, lança o custo da
  // compra das PLs automaticamente — (total ÷ 1000) × valor do milheiro.
  // Best-effort: o ciclo já foi criado; se o custo falhar, avisa mas não desfaz.
  const valorMilheiro = parseMoedaBR(document.getElementById("novoValorMilheiro")?.value || "");
  if (valorMilheiro > 0 && Number(novoTotal) > 0) {
    const milheiros = Number(novoTotal) / 1000;
    const custoPL = Math.round(milheiros * valorMilheiro * 100) / 100;
    const milTxt = formatarNumeroBR(milheiros, milheiros % 1 === 0 ? 0 : 2);
    const obs = `${milTxt} milheiros × R$ ${formatarNumeroBR(valorMilheiro, 2)}`;
    const { data: cpl, error: eCpl } = await supabaseClient
      .from("custos")
      .insert([{ user_id: usuario.id, viveiro_id: viveiros[index].id, tipo: "outro", nome_produto: "Pós-larva", valor: custoPL, categoria: "Pós-larva", data: novoPovoamento, ciclo_id: novoCicloId, observacao: obs }])
      .select();
    if (eCpl) {
      _toastErro("Ciclo criado, mas o custo da pós-larva não foi lançado. Lance em 'Outro custo'.");
    } else if (cpl && cpl[0]) {
      if (!viveiros[index].custos) viveiros[index].custos = [];
      viveiros[index].custos.push({ id: cpl[0].id, tipo: "outro", produtoId: null, nomeProduto: "Pós-larva", quantidadeG: null, valor: custoPL, categoria: "Pós-larva", data: novoPovoamento, observacao: obs, cicloId: novoCicloId });
      _toastSucesso(`Pós-larva lançada como custo: R$ ${formatarNumeroBR(custoPL, 2)}`);
    }
  }

  abrirViveiro(index);
}

function confirmarExcluirViveiro(index) {
  const painel = document.getElementById(`confirmar-excluir-viveiro-${index}`);
  if (painel) painel.style.display = painel.style.display === "none" ? "block" : "none";
}

async function excluirViveiro(index, botao) {
  if (_bloqueioEdicao()) return;
  if (botao?.disabled) return; // trava contra duplo toque
  const viveiro = viveiros[index];
  if (!viveiro) return;

  const restaurar = _travarBotao(botao, "Excluindo...");

  // Filtra também por user_id: cinto + suspensório com o RLS, pra ninguém
  // conseguir apagar viveiro de outra conta nem que a política falhe.
  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurar(); return; }

  const { error } = await supabaseClient
    .from("viveiros")
    .update({ ativo: false })
    .eq("id", viveiro.id)
    .eq("user_id", usuario.id);

  if (error) {
    console.log(error);
    restaurar();
    _toastErro("Erro ao excluir viveiro.");
    return;
  }

  // Remove do estado local em vez de recarregar tudo do banco
  const pos = viveiros.findIndex(v => v.id === viveiro.id);
  if (pos >= 0) viveiros.splice(pos, 1);

  if (viveiros.length === 0) {
    mostrarListaViveiros();
    _toastSucesso(`Viveiro "${viveiro.nome}" excluído.`);
    return;
  }
  mostrarListaViveiros(0, "", `Viveiro "${_esc(viveiro.nome)}" excluído com sucesso.`);
}

function renderizarHistoricoDespesca(index, elementoId, direto) {
  const viveiro = viveiros[index];
  const resultado = document.getElementById(elementoId);
  const despescas = [...(viveiro.despescas || [])].sort((a, b) => a.data.localeCompare(b.data));

  const totalDespescado = despescas.reduce((total, item) => {
    return total + item.quantidadeKg;
  }, 0);

  // Faturamento do que já saiu: só entra despesca COM preço informado.
  const faturado = despescas.reduce((t, d) => t + ((Number(d.precoKg) || 0) * (Number(d.quantidadeKg) || 0)), 0);
  const semPreco = despescas.filter(d => !(Number(d.precoKg) > 0)).length;

  resultado.innerHTML = `
        <h3 class="titulo-secao">Despesca - ${abreviarViveiro(viveiro.nome)}</h3>

        ${despescas.length === 0 ? "" : `
        <div class="rh-resumo">
          <div class="rh-rcard"><small>Despescado</small><strong>${formatarNumeroBR(totalDespescado, 1)}<span> kg</span></strong></div>
          <div class="rh-rcard"><small>Faturado</small><strong>${faturado > 0 ? "R$ " + formatarNumeroBR(faturado, 0) : "—"}</strong></div>
          <div class="rh-rcard"><small>Despescas</small><strong>${despescas.length}</strong></div>
        </div>`}

        <div class="rh-lista">
            ${
              despescas.length === 0
                ? `<p class="sobrevivencia-texto">Nenhuma despesca lançada.</p>`
                : despescas
                    .map((item) => {
                      // Mesmo cuidado da biometria: a tela ordena por data, mas
                      // editar/excluir/detalhe indexam viveiro.despescas, que está
                      // na ordem de cadastro.
                      const iOriginal = viveiro.despescas.findIndex(d => d.id === item.id);
                      const dia = calcularDiasCultivo(viveiro.dataPovoamento, item.data);
                      const kg = Number(item.quantidadeKg) || 0;
                      const preco = Number(item.precoKg) || 0;
                      return `
                    <div class="rh-grupo">
                      <div class="rh-row rh-row-desp" id="desp-row-${index}-${iOriginal}" onclick="_toggleDetalheDespesca(${index}, ${iOriginal})">
                        <div class="rh-dia"><b>${dia || "—"}</b><small>dia</small></div>
                        <div class="rh-mid">
                          <div class="rh-mid-top">
                            <span class="rh-kg">${formatarNumeroBR(kg, 1)} kg</span>
                            <span class="rh-tipo">${formatarNumeroBR(item.pesoMedio, 1)} g</span>
                            ${preco > 0 ? `<span class="rh-tipo desp-valor">R$ ${formatarNumeroBR(kg * preco, 0)}</span>` : ""}
                          </div>
                          <div class="rh-data">${formatarData(item.data)}</div>
                        </div>
                        <div class="rh-acoes">
                          <button class="rh-btn edit" aria-label="Editar" onclick="event.stopPropagation(); abrirEdicaoDespesca(${index}, ${iOriginal}, '${elementoId}', ${direto})"><svg viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></button>
                          <button class="rh-btn del" aria-label="Excluir" onclick="event.stopPropagation(); confirmarExcluirDespesca(${index}, ${iOriginal}, '${elementoId}', ${direto})"><svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
                        </div>
                        <span class="rh-chev"><svg viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"/></svg></span>
                      </div>
                    </div>
                `;
                    })
                    .join("")
            }
        </div>

    <button class="botao-voltar-form" style="margin-top:10px" onclick="${direto ? `mostrarHistoricoDoViveiroDireto(${index})` : `voltarOpcoesHistorico()`}">Voltar</button>
    `;
}

// Abre/fecha o detalhe de uma despesca ao tocar na linha
function _toggleDetalheDespesca(index, i) {
  const row = document.getElementById(`desp-row-${index}-${i}`);
  if (!row) return;
  const jaAberto = document.getElementById(`desp-det-${index}-${i}`);
  document.querySelectorAll(".despesca-detalhe").forEach(e => e.remove());
  document.querySelectorAll(".rh-row-desp.aberto").forEach(e => e.classList.remove("aberto"));
  if (jaAberto) return; // clicou no que já estava aberto só fecha
  row.classList.add("aberto");

  const viveiro = viveiros[index];
  // 'i' é o índice no array ORIGINAL (viveiro.despescas), o mesmo que a linha e
  // o botão de editar/excluir usam. NÃO reordenar aqui: se ordenasse por data,
  // este índice apontaria para outra despesca e o detalhe mostraria os números
  // de um registro diferente do que foi tocado.
  const d = (viveiro.despescas || [])[i];
  if (!d) return;
  const kg = Number(d.quantidadeKg) || 0;
  const peso = Number(d.pesoMedio) || 0;
  const preco = Number(d.precoKg) || 0;
  const animais = peso > 0 ? Math.round(kg / (peso / 1000)) : null;
  const total = preco > 0 ? kg * preco : null;

  const det = document.createElement("div");
  det.id = `desp-det-${index}-${i}`;
  det.className = "despesca-detalhe";
  det.innerHTML = `
    <div class="dd-row"><span>Data</span><b>${formatarData(d.data)}</b></div>
    <div class="dd-row"><span>Quantidade despescada</span><b>${formatarNumeroBR(kg, 1)} kg</b></div>
    <div class="dd-row"><span>Peso médio</span><b>${formatarNumeroBR(peso, 1)} g</b></div>
    <div class="dd-row"><span>Nº de camarões</span><b>${animais != null ? formatarNumeroBR(animais, 0) : "—"}</b></div>
    <div class="dd-row"><span>Preço de venda</span><b>${preco > 0 ? "R$ " + formatarNumeroBR(preco, 2) + "/kg" : "— não informado"}</b></div>
    <div class="dd-row dd-total"><span>Total faturado</span><b>${total != null ? "R$ " + formatarNumeroBR(total, 2) : "—"}</b></div>
    ${preco > 0 ? "" : `<p class="dd-sem-preco">Toque no lápis desta despesca e informe o preço por kg para ver o faturamento.</p>`}
  `;
  row.after(det);
}

function abrirHistoricoDespescaDireto(index) {
  document.getElementById("opcoes-historico").innerHTML = "";
  renderizarHistoricoDespesca(index, "resultado-historico", true);
}

function voltarOpcoesHistorico() {
  mostrarOpcoesHistorico();
  const voltarFixo = document.getElementById("voltar-menu-historico");
  if (voltarFixo) voltarFixo.style.display = "";
}

// ═══ NUMERAÇÃO DOS CICLOS (Ciclo 1, 2, 3… por viveiro) ═══════════════════════
// O número é a POSIÇÃO cronológica do ciclo na vida do viveiro. É calculado na
// hora a partir do histórico (não gravado): assim os ciclos que já existem ficam
// numerados de imediato e nada muda no banco. Quando os relatórios de comparação
// chegarem, aí vale congelar esse número numa coluna — esta ordem é a base.

// Ciclos ENCERRADOS do viveiro em ordem cronológica (do 1º ao mais recente).
function _ciclosEncerradosOrdenados(viveiro) {
  return [...((viveiro && viveiro.ciclosFinalizados) || [])].sort((a, b) =>
    (a.dataEncerramento || a.dataPovoamento || "").localeCompare(b.dataEncerramento || b.dataPovoamento || "")
    || (a.dataPovoamento || "").localeCompare(b.dataPovoamento || "")
  );
}

// Número (1-based) de um ciclo ENCERRADO. Casa por ciclo_id quando há; senão,
// pela identidade do objeto (ciclos legados sem id ainda ficam numerados).
function _numeroCicloEncerrado(viveiro, ciclo) {
  if (!viveiro || !ciclo) return null;
  const ord = _ciclosEncerradosOrdenados(viveiro);
  const i = ord.findIndex(c => (ciclo.cicloId && c.cicloId) ? c.cicloId === ciclo.cicloId : c === ciclo);
  return i >= 0 ? i + 1 : null;
}

// Número do ciclo ATUAL (em andamento) = quantos já encerraram + 1.
function _numeroCicloAtual(viveiro) {
  return (((viveiro && viveiro.ciclosFinalizados) || []).length) + 1;
}

// Histórico em DOIS níveis: primeiro os viveiros, depois os ciclos daquele
// viveiro. A lista plana (viveiro × ciclo) crescia sem limite — com alguns
// viveiros e vários ciclos cada, virava uma rolagem interminável.
const _SVG_CICLOS = `<polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/>`;

// Porta de entrada dos relatórios: o de ciclo (viveiro → ciclo → relatório,
// que já existia) e o geral, que compara todos os ciclos encerrados entre si.
const _SVG_TROFEU = `<path d="M8 21h8"/><path d="M12 17v4"/><path d="M7 4h10v5a5 5 0 0 1-10 0V4z"/><path d="M17 5h3v2a3 3 0 0 1-3 3"/><path d="M7 5H4v2a3 3 0 0 0 3 3"/>`;

function abrirRelatorios() {
  esconderMenu();
  const area = document.getElementById("area-gestao");
  const nCiclos = viveiros.reduce((s, v) => s + ((v && v.ciclosFinalizados) || []).length, 0);

  area.innerHTML = `
    <div class="form-topo rep-topo">
      <div class="form-icone-circulo">
        <img class="rep-arte" src="assets/rel-topo.webp?v=20261119" alt="" width="26" height="26">
      </div>
      <h2 class="form-titulo">Relatórios</h2>
    </div>

    <div class="rep-menu-opcoes"><button class="hc-viv-card" onclick="mostrarHistoricoCiclos()">
      <span class="hc-viv-ico"><img class="rep-arte" src="assets/rel-ciclo.webp?v=20261119" alt="" width="24" height="24"></span>
      <span class="hc-viv-txt">
        <b>Relatório de ciclo</b>
        <small>${nCiclos ? `${nCiclos} ciclo${nCiclos > 1 ? "s" : ""} encerrado${nCiclos > 1 ? "s" : ""}` : "Nenhum ciclo encerrado ainda"}</small>
      </span>
      <span class="hc-viv-seta">›</span>
    </button>

    <button class="hc-viv-card" onclick="mostrarRelatorioGeral()">
      <span class="hc-viv-ico"><img class="rep-arte" src="assets/rel-geral.webp?v=20261119" alt="" width="24" height="24"></span>
      <span class="hc-viv-txt">
        <b>Relatório geral</b>
        <small>Compare viveiros e laboratórios</small>
      </span>
      <span class="hc-viv-seta">›</span>
    </button>

    </div><button class="botao-voltar-form" style="margin-top:8px" onclick="voltarMenuGestao()">Voltar</button>`;
}

// ═══ RELATÓRIO GERAL ═══════════════════════════════════════════════════════
// Compara TODOS os ciclos encerrados entre si, agrupados por viveiro ou por
// laboratório. O lucro de cada ciclo é recalculado aqui pela mesma fonte do
// relatório individual (_custosCicloAtivo + preço das despescas), para os dois
// nunca divergirem.
let _rgAba = "viveiro";      // "viveiro" | "lab"
let _rgMetrica = "lucro";    // lucro | producao | cresc | sobr | fca

// As biometrias e as despescas de um ciclo encerrado NÃO vêm na abertura do
// app (ver o comentário da consulta de ciclos: economiza ~1 MB em quem tem 60
// ciclos). Sem elas, o ranking de crescimento sai vazio e o de lucro ignora a
// receita das despescas parciais. Então o relatório geral busca o que falta,
// de uma vez só, antes de calcular. Uma vez por ciclo: depois fica na memória.
async function _rgCarregarHistoricos() {
  const pendentes = [];
  viveiros.forEach(v => ((v && v.ciclosFinalizados) || []).forEach(c => {
    if (c && c.id && !c.historicoCarregado && !c.rgCarregado) pendentes.push(c);
  }));
  if (!pendentes.length) return true;

  const usuario = await pegarUsuarioLogado();
  if (!usuario) return false;

  // Só as duas colunas que o ranking usa. racoes_json é a mais pesada (uma
  // linha por dia de cultivo) e aqui não serve para nada.
  const { data, error } = await supabaseClient
    .from("ciclos")
    .select("id, biometrias_json, despescas_json")
    .in("id", pendentes.map(c => c.id))
    .eq("user_id", usuario.id);
  if (error) { console.log("histórico dos ciclos:", error); return false; }

  const porId = new Map((data || []).map(d => [d.id, d]));
  pendentes.forEach(c => {
    const d = porId.get(c.id) || {}; // ciclo antigo, sem esses campos
    c.biometrias = Array.isArray(d.biometrias_json)
      ? d.biometrias_json.map(b => ({ data: b.data, gramatura: Number(b.gramatura) })) : [];
    c.despescas = Array.isArray(d.despescas_json)
      ? d.despescas_json.map(x => ({
          data: x.data, tipo: x.tipo || "Parcial",
          quantidadeKg: Number(x.quantidadeKg), pesoMedio: Number(x.pesoMedio),
          precoKg: x.precoKg != null ? Number(x.precoKg) : null,
        })) : [];
    c.rgCarregado = true;
  });
  return true;
}

function _rgCiclosEncerrados() {
  const linhas = [];
  viveiros.forEach(v => {
    ((v && v.ciclosFinalizados) || []).forEach(c => {
      // Receita, custo e lucro pela fonte única — a mesma que o relatório do
      // ciclo usa, para o ranking nunca discordar dele.
      const r = _lucroDoCiclo(v, c);
      linhas.push({
        viveiro: (c.nomeViveiro || v.nome || "Viveiro").trim(),
        lab: (c.laboratorio || "").trim() || "Sem laboratório",
        producao: Number(c.producaoTotal) || 0,
        // Área do ciclo: é ela que torna justa a comparação entre um viveiro
        // de 0,5 ha e um de 3 ha. Sem área, o ciclo fica fora dos rankings
        // por hectare (não entra como zero, que o faria parecer o pior).
        ha: _tamanhoHa(c.tamanho) || null,
        // Sem preço de venda não há lucro — null, não zero. Zero entraria na
        // média e puxaria o ranking para baixo como se o ciclo tivesse
        // empatado, quando na verdade ele só não foi precificado.
        lucro: r.lucro,
        sobr: Number(c.sobrevivencia) > 0 ? Number(c.sobrevivencia) : null,
        fca: Number(c.fca) > 0 ? Number(c.fca) : null,
        cresc: _crescSemanalCiclo(c),
        fim: String(c.dataEncerramento || c.dataPovoamento || "").substring(0, 10),
        dias: _diasOcupado(c),
      });
    });
  });
  return linhas;
}

// Lucro e produção viram POR HECTARE. Um viveiro de 3 ha produz mais que um
// de 0,5 ha só por ser maior — comparar o total premiaria o tamanho, não o
// manejo. O divisor é a soma dos hectares de cada ciclo (2 ciclos de 1,5 ha =
// 3 ha-ciclo), então o número é "quanto cada hectare rendeu por ciclo".
function _rgAgrupar(linhas, chave) {
  const mapa = new Map();
  linhas.forEach(l => {
    const nome = chave === "lab" ? l.lab : l.viveiro;
    let g = mapa.get(nome);
    if (!g) { g = { nome, n: 0, producao: 0, lucro: 0, nLucro: 0, haProd: 0, prodComHa: 0, haLucro: 0, lucroComHa: 0, haDias: 0, lucroComDias: 0, sobr: [], fca: [], cresc: [], serie: [] }; mapa.set(nome, g); }
    // Um ponto por ciclo, para a seta de tendência comparar o último com o
    // anterior. Os nomes dos campos são os mesmos do grupo de propósito.
    g.serie.push({
      fim: l.fim,
      lucroHa: (l.ha > 0 && l.lucro !== null) ? l.lucro / l.ha : null,
      lucroHaDia: (l.ha > 0 && l.dias > 0 && l.lucro !== null) ? l.lucro / (l.ha * l.dias) : null,
      produtividade: l.ha > 0 ? l.producao / l.ha : null,
      crescMed: l.cresc, sobrMed: l.sobr, fcaMed: l.fca,
    });
    g.n++;
    g.producao += l.producao;
    if (l.lucro !== null) { g.lucro += l.lucro; g.nLucro++; }
    if (l.ha > 0) {
      g.haProd += l.ha;
      g.prodComHa += l.producao;
      if (l.lucro !== null) {
        g.haLucro += l.ha; g.lucroComHa += l.lucro;
        // hectare-DIA: um ciclo de 1,5 ha que durou 100 dias ocupou 150 ha-dia.
        // É esse o divisor justo do lucro por dia — senão o viveiro grande
        // ganha de novo só por ser grande.
        if (l.dias > 0) { g.haDias += l.ha * l.dias; g.lucroComDias += l.lucro; }
      }
    }
    if (l.sobr !== null) g.sobr.push(l.sobr);
    if (l.fca !== null) g.fca.push(l.fca);
    if (l.cresc !== null) g.cresc.push(l.cresc);
  });
  const med = a => a.length ? a.reduce((s, x) => s + x, 0) / a.length : null;
  return [...mapa.values()].map(g => ({
    ...g,
    lucroTotal: g.nLucro > 0 ? g.lucro : null,
    lucroHa: g.haLucro > 0 ? g.lucroComHa / g.haLucro : null,
    lucroHaDia: g.haDias > 0 ? g.lucroComDias / g.haDias : null,
    produtividade: g.haProd > 0 ? g.prodComHa / g.haProd : null,
    sobrMed: med(g.sobr), fcaMed: med(g.fca), crescMed: med(g.cresc),
  }));
}

// Cada métrica diz como se ordena, como se escreve e o que vem na linha de
// baixo. FCA é a única em que MENOR é melhor.
const _RG_METRICAS = {
  lucro:    { lbl: "Lucro/ha",      campo: "lucroHa",       maior: true,  fmt: v => "R$ " + formatarNumeroBR(v, 2) + "/ha" },
  lucrodia: { lbl: "Lucro/dia",     campo: "lucroHaDia",    maior: true,  fmt: v => "R$ " + formatarNumeroBR(v, 2) + "/ha·dia", dest: "lucro por dia" },
  producao: { lbl: "Produtividade", campo: "produtividade", maior: true,  fmt: v => formatarNumeroBR(v, 0) + " kg/ha" },
  cresc:    { lbl: "Crescimento",   campo: "crescMed",      maior: true,  fmt: v => formatarNumeroBR(v, 2) + " g/sem" },
  sobr:     { lbl: "Sobrevivência", campo: "sobrMed",       maior: true,  fmt: v => formatarNumeroBR(v, 1) + "%" },
  fca:      { lbl: "FCA",           campo: "fcaMed",        maior: false, fmt: v => formatarNumeroBR(v, 2), dest: "FCA" },
};

// Seta de tendência: o ÚLTIMO ciclo do grupo contra o anterior, na métrica que
// está na tela. Sobe verde quando melhorou, desce vermelha quando piorou — e em
// FCA é ao contrário, porque menor é melhor. Com um ciclo só não há seta: não
// existe "melhorou" sem algo anterior para comparar.
function _rgTendencia(g, m) {
  const vals = [...(g.serie || [])]
    .sort((a, b) => String(a.fim).localeCompare(String(b.fim)))
    .map(x => x[m.campo])
    .filter(v => v !== null && v !== undefined && isFinite(v));
  if (vals.length < 2) return null;

  const ult = vals[vals.length - 1], ant = vals[vals.length - 2];
  const delta = ult - ant;
  if (!delta) return null;
  return {
    melhorou: m.maior ? delta > 0 : delta < 0,
    pct: ant !== 0 ? Math.abs(delta / ant) * 100 : null,
  };
}

function _rgSetaHtml(g, m) {
  const t = _rgTendencia(g, m);
  if (!t) return "";
  const seta = t.melhorou
    ? `<svg viewBox="0 0 24 24"><line x1="12" y1="19" x2="12" y2="5"/><polyline points="5 12 12 5 19 12"/></svg>`
    : `<svg viewBox="0 0 24 24"><line x1="12" y1="5" x2="12" y2="19"/><polyline points="19 12 12 19 5 12"/></svg>`;
  const pct = t.pct !== null && t.pct < 1000 ? formatarNumeroBR(t.pct, 0) + "%" : "";
  return `<span class="rg-tend ${t.melhorou ? "sobe" : "desce"}" title="comparado ao ciclo anterior">${seta}${pct}</span>`;
}

function _rgTrocarAba(aba) { _rgAba = aba; mostrarRelatorioGeral(); }
function _rgTrocarMetrica(m) { _rgMetrica = m; mostrarRelatorioGeral(); }

async function mostrarRelatorioGeral() {
  esconderMenu();
  const area = document.getElementById("area-gestao");

  // Busca o que falta antes de desenhar: senão o ranking de crescimento sai
  // vazio e o de lucro ignora as despescas parciais. Depois da primeira vez é
  // instantâneo, então trocar de aba/métrica não pisca.
  const temPendente = viveiros.some(v => ((v && v.ciclosFinalizados) || [])
    .some(c => c && c.id && !c.historicoCarregado && !c.rgCarregado));
  if (temPendente) {
    if (area) area.innerHTML = `<p class="rel-carregando">Carregando os ciclos…</p>`;
    await _rgCarregarHistoricos();
  }

  const linhas = _rgCiclosEncerrados();

  const topo = `
    <div class="form-topo rep-topo">
      <div class="form-icone-circulo">
        <svg viewBox="0 0 24 24">${_SVG_TROFEU}</svg>
      </div>
      <h2 class="form-titulo">Relatório geral</h2>
    </div>`;

  if (!linhas.length) {
    area.innerHTML = topo + `
      <p style="text-align:center;color:#9ca3af;padding:16px 0;font-size:14px">Nenhum ciclo encerrado ainda — o relatório geral compara ciclos já fechados.</p>
      <button class="botao-voltar-form" onclick="abrirRelatorios()">Voltar</button>`;
    return;
  }

  const prodTotal = linhas.reduce((s, l) => s + l.producao, 0);
  const comLucro = linhas.filter(l => l.lucro !== null);
  const lucroTotal = comLucro.reduce((s, l) => s + l.lucro, 0);

  const grupos = _rgAgrupar(linhas, _rgAba);
  const m = _RG_METRICAS[_rgMetrica];
  const comValor = grupos.filter(g => g[m.campo] !== null && g[m.campo] !== undefined);
  const semValor = grupos.filter(g => g[m.campo] === null || g[m.campo] === undefined);
  comValor.sort((a, b) => m.maior ? b[m.campo] - a[m.campo] : a[m.campo] - b[m.campo]);

  const metricas = _rgAba === "lab"
    ? ["lucro", "lucrodia", "cresc", "sobr", "fca", "producao"]
    : ["lucro", "lucrodia", "producao", "sobr", "fca", "cresc"];

  const lider = comValor[0];
  const linhaDet = (g) => {
    const p = [g.n + " ciclo" + (g.n > 1 ? "s" : "")];
    if (_rgMetrica !== "producao") p.push(formatarNumeroBR(g.producao, 0) + " kg");
    if (_rgMetrica !== "sobr" && g.sobrMed !== null) p.push("sobrev. " + formatarNumeroBR(g.sobrMed, 1) + "%");
    if (_rgMetrica !== "fca" && g.fcaMed !== null) p.push("FCA " + formatarNumeroBR(g.fcaMed, 2));
    return p.slice(0, 2).join(" · ");
  };

  // Por que um ciclo pode ter ficado fora do ranking atual.
  const _semArea = linhas.filter(l => !(l.ha > 0)).length;
  const _semPreco = linhas.length - comLucro.length;
  const _pl = (n) => n > 1 ? "s" : "";
  let notaFora = "";
  if (_rgMetrica === "lucro" || _rgMetrica === "lucrodia") {
    const partes = [];
    if (_semPreco) partes.push(`${_semPreco} sem preço de venda`);
    if (_semArea) partes.push(`${_semArea} sem área cadastrada`);
    if (partes.length) notaFora = `Ciclos fora deste ranking: ${partes.join(" e ")}.`;
  } else if (_rgMetrica === "producao" && _semArea) {
    notaFora = `${_semArea} ciclo${_pl(_semArea)} sem área cadastrada ficaram de fora — a produtividade é por hectare.`;
  } else if (_rgMetrica === "cresc") {
    const semBio = linhas.filter(l => l.cresc === null).length;
    if (semBio) notaFora = `${semBio} ciclo${_pl(semBio)} ficaram de fora: o crescimento vem das biometrias, e ${semBio > 1 ? "esses ciclos não têm" : "esse ciclo não tem"} duas medições para comparar.`;
  }

  area.innerHTML = topo + `
    <div class="rg-resumo">
      <div class="rg-rbox"><small>Ciclos</small><b>${linhas.length}</b></div>
      <div class="rg-rbox"><small>Produção</small><b>${formatarNumeroBR(prodTotal, 0)} kg</b></div>
      <div class="rg-rbox"><small>Lucro</small><b class="${comLucro.length ? (lucroTotal < 0 ? "rg-neg" : "rg-pos") : ""}">${comLucro.length ? "R$ " + formatarNumeroBR(lucroTotal, 0) : "—"}</b></div>
    </div>

    <div class="rg-abas">
      <button class="rg-aba${_rgAba === "viveiro" ? " ativa" : ""}" onclick="_rgTrocarAba('viveiro')">Viveiros</button>
      <button class="rg-aba${_rgAba === "lab" ? " ativa" : ""}" onclick="_rgTrocarAba('lab')">Laboratórios</button>
    </div>

    <div class="rg-chips">
      ${metricas.map(k => `<button class="rg-chip${_rgMetrica === k ? " ativo" : ""}" onclick="_rgTrocarMetrica('${k}')">${_RG_METRICAS[k].lbl}</button>`).join("")}
    </div>

    ${lider ? `
    <div class="rg-destaque">
      <span class="rg-destaque-ico"><svg viewBox="0 0 24 24">${_SVG_TROFEU}</svg></span>
      <span class="rg-destaque-txt">
        <small>${m.maior ? "Melhor" : "Menor"} ${m.dest || m.lbl.toLowerCase()}</small>
        <b>${_esc(lider.nome)}</b>
      </span>
      <span class="rg-destaque-dir">
        <span class="rg-destaque-val">${m.fmt(lider[m.campo])}</span>
        ${_rgSetaHtml(lider, m)}
      </span>
    </div>` : `<p class="rg-vazio">Nenhum ciclo tem ${m.lbl.toLowerCase()} calculado ainda.</p>`}

    <div class="rg-lista">
      ${comValor.map((g, i) => `
        <div class="rg-linha${i === 0 ? " rg-linha-top" : ""}">
          <span class="rg-pos">${i + 1}º</span>
          <span class="rg-nome">
            <b>${_esc(g.nome)}</b>
            <small>${linhaDet(g)}</small>
          </span>
          <span class="rg-val${(_rgMetrica === "lucro" || _rgMetrica === "lucrodia") ? (g[m.campo] < 0 ? " rg-neg" : " rg-pos") : ""}">${m.fmt(g[m.campo])}</span>
          ${_rgSetaHtml(g, m)}
        </div>`).join("")}
      ${semValor.map(g => `
        <div class="rg-linha rg-linha-sem">
          <span class="rg-pos">—</span>
          <span class="rg-nome"><b>${_esc(g.nome)}</b><small>${g.n} ciclo${g.n > 1 ? "s" : ""} · sem ${m.lbl.toLowerCase()}</small></span>
          <span class="rg-val">—</span>
        </div>`).join("")}
    </div>

    ${notaFora ? `<p class="rg-nota">${notaFora}</p>` : ""}

    <button class="botao-voltar-form" style="margin-top:10px" onclick="abrirRelatorios()">Voltar</button>`;

  _rgCentralizarChip();
}

// A tela é redesenhada inteira a cada toque, e com isso a rolagem horizontal
// dos chips volta para o começo: quem escolhe "Produtividade", lá na ponta
// direita, fica vendo "Lucro/ha · Lucro/dia · ..." e não enxerga o que
// selecionou. Aqui a barra é reposicionada no chip ativo.
// Mexe só no scroll da própria barra (nada de scrollIntoView, que arrastaria
// a página inteira junto) e sem animação, para não aparecer o pulo.
function _rgCentralizarChip() {
  const barra = document.querySelector(".rg-chips");
  const ativo = barra && barra.querySelector(".rg-chip.ativo");
  if (!barra || !ativo) return;
  // Pelas posições de tela, e não por offsetLeft: offsetLeft é medido a partir
  // do ancestral POSICIONADO, que aqui não é a barra — a conta saía deslocada
  // e o chip continuava fora da vista.
  const rb = barra.getBoundingClientRect();
  const ra = ativo.getBoundingClientRect();
  const alvo = barra.scrollLeft + (ra.left - rb.left) - (rb.width - ra.width) / 2;
  barra.scrollLeft = Math.max(0, alvo);
}

function mostrarHistoricoCiclos() {
  esconderMenu();
  const area = document.getElementById("area-gestao");

  const comCiclos = viveiros
    .map((v, i) => ({ v, i, n: ((v && v.ciclosFinalizados) || []).length }))
    .filter(x => x.n > 0);

  const topo = `
    <div class="form-topo rep-topo">
      <div class="form-icone-circulo">
        <svg viewBox="0 0 24 24">${_SVG_CICLOS}</svg>
      </div>
      <h2 class="form-titulo">Relatório de ciclo</h2>
    </div>`;

  if (comCiclos.length === 0) {
    area.innerHTML = topo + `
      <p style="text-align:center;color:#9ca3af;padding:16px 0;font-size:14px">Nenhum ciclo encerrado ainda.</p>
      <button class="botao-voltar-form" onclick="abrirRelatorios()">Voltar</button>`;
    return;
  }

  area.innerHTML = topo + comCiclos.map(x => {
    const prod = (x.v.ciclosFinalizados || []).reduce((s, c) => s + (Number(c.producaoTotal) || 0), 0);
    return `
      <button class="hc-viv-card" onclick="mostrarCiclosDoViveiro(${x.i})">
        <span class="hc-viv-ico"><svg viewBox="0 0 24 24"><ellipse cx="12" cy="9" rx="9" ry="4"/><path d="M3 9v5c0 2.2 4 4 9 4s9-1.8 9-4V9"/></svg></span>
        <span class="hc-viv-txt">
          <b>${_esc(x.v.nome)}</b>
          <small>${x.n} ciclo${x.n > 1 ? "s" : ""} encerrado${x.n > 1 ? "s" : ""} · ${formatarNumeroBR(prod, 1)} kg no total</small>
        </span>
        <span class="hc-viv-seta">›</span>
      </button>`;
  }).join("") + `<button class="botao-voltar-form" style="margin-top:8px" onclick="abrirRelatorios()">Voltar</button>`;
}

function mostrarCiclosDoViveiro(viveiroIndex) {
  esconderMenu();
  const area = document.getElementById("area-gestao");
  const viveiro = viveiros[viveiroIndex];
  const lista = (viveiro && viveiro.ciclosFinalizados) || [];
  // Sem viveiro ou sem ciclos (ex.: excluiu o último), volta para a lista.
  if (!viveiro || lista.length === 0) { mostrarHistoricoCiclos(); return; }

  area.innerHTML = `
    <div class="form-topo rep-topo">
      <div class="form-icone-circulo">
        <svg viewBox="0 0 24 24">${_SVG_CICLOS}</svg>
      </div>
      <span class="form-caption">${abreviarViveiro(viveiro.nome)}</span>
      <h2 class="form-titulo">Ciclos encerrados</h2>
    </div>
  ` + lista.map((ciclo, cicloIndex) => {
    const n = _numeroCicloEncerrado(viveiro, ciclo);
    const sobr = Number(ciclo.sobrevivencia) || 0;
    const corSobr = sobr >= 70 ? "cc-ok" : sobr >= 50 ? "cc-med" : "cc-ruim";
    const idCorpo = `cc-corpo-${viveiroIndex}-${cicloIndex}`;
    return `
    <div class="ciclo-card ciclo-card-fino">
      <button class="cc-linha" aria-expanded="false" onclick="_toggleCicloCard('${idCorpo}', this)">
        <span class="cc-num">${n ? `Ciclo ${n}` : "Ciclo"}</span>
        <span class="cc-chip ${corSobr}">${formatarNumeroBR(sobr, 1)}%</span>
        <span class="cc-chip cc-kg">${formatarNumeroBR(ciclo.producaoTotal || 0, 1)} kg</span>
        <span class="cc-chev"><svg viewBox="0 0 24 24"><polyline points="6 9 12 15 18 9"/></svg></span>
      </button>
      <div class="cc-corpo" id="${idCorpo}" style="display:none">
        <div class="ciclo-card-infos">
          <div class="ciclo-info-item">
            <span class="ciclo-info-label">Povoamento</span>
            <span class="ciclo-info-valor">${formatarData(ciclo.dataPovoamento)}</span>
          </div>
          <div class="ciclo-info-item">
            <span class="ciclo-info-label">Encerramento</span>
            <span class="ciclo-info-valor">${formatarData(ciclo.dataEncerramento)}</span>
          </div>
          <div class="ciclo-info-item">
            <span class="ciclo-info-label">Dias</span>
            <span class="ciclo-info-valor">${ciclo.diasCultivo || "—"}</span>
          </div>
          <div class="ciclo-info-item">
            <span class="ciclo-info-label">Peso final</span>
            <span class="ciclo-info-valor">${ciclo.pesoFinal ? formatarNumeroBR(ciclo.pesoFinal, 1) + " g" : "—"}</span>
          </div>
          <div class="ciclo-info-item">
            <span class="ciclo-info-label">FCA</span>
            <span class="ciclo-info-valor">${ciclo.fca ? formatarNumeroBR(ciclo.fca, 2) : "—"}</span>
          </div>
          <div class="ciclo-info-item">
            <span class="ciclo-info-label">Produtividade</span>
            <span class="ciclo-info-valor">${ciclo.produtividade ? formatarNumeroBR(ciclo.produtividade, 0) + " kg/ha" : "—"}</span>
          </div>
        </div>
        <div class="ciclo-card-acoes">
          <button class="ciclo-btn-relatorio" onclick="mostrarRelatorioCiclo(${viveiroIndex}, viveiros[${viveiroIndex}].ciclosFinalizados[${cicloIndex}], 'historico')">
            📋 Ver relatório
          </button>
          <button class="ciclo-btn-excluir" onclick="confirmarExcluirCiclo(${viveiroIndex}, ${cicloIndex}, this)">
            🗑️ Excluir
          </button>
        </div>
        <div id="confirm-excluir-${viveiroIndex}-${cicloIndex}" style="display:none;margin-top:10px;padding:10px 12px;background:#fef2f2;border-radius:10px;border:1px solid #fecaca">
          <p style="margin:0 0 8px;font-size:13px;font-weight:600;color:#dc2626">Excluir este ciclo?</p>
          <p style="margin:0 0 10px;font-size:12px;color:#7f1d1d">Esta ação não pode ser desfeita.</p>
          <div style="display:flex;gap:8px">
            <button class="ciclo-btn-excluir" style="flex:1" onclick="excluirCiclo(${viveiroIndex}, ${cicloIndex}, this)">Sim, excluir</button>
            <button class="ciclo-btn-relatorio" style="flex:1" onclick="cancelarExcluirCiclo(${viveiroIndex}, ${cicloIndex})">Cancelar</button>
          </div>
        </div>
      </div>
    </div>`;
  }).join("") + `<button class="botao-voltar-form" style="margin-top:8px" onclick="mostrarHistoricoCiclos()">Voltar</button>`;
}

// Abre/fecha os detalhes de um ciclo encerrado. A lista fica só com o número,
// a sobrevivência e a produção; o resto aparece ao tocar no card.
function _toggleCicloCard(idCorpo, botao) {
  const corpo = document.getElementById(idCorpo);
  if (!corpo) return;
  const abrir = corpo.style.display === "none";
  corpo.style.display = abrir ? "block" : "none";
  if (botao) {
    botao.setAttribute("aria-expanded", abrir ? "true" : "false");
    botao.classList.toggle("cc-aberto", abrir);
  }
}

function confirmarExcluirCiclo(viveiroIndex, cicloIndex, btn) {
  document.getElementById(`confirm-excluir-${viveiroIndex}-${cicloIndex}`).style.display = "block";
  btn.style.display = "none";
}

function cancelarExcluirCiclo(viveiroIndex, cicloIndex) {
  const confirm = document.getElementById(`confirm-excluir-${viveiroIndex}-${cicloIndex}`);
  confirm.style.display = "none";
  confirm.previousElementSibling.querySelector(".ciclo-btn-excluir").style.display = "";
}

async function excluirCiclo(viveiroIndex, cicloIndex, botao) {
  if (_bloqueioEdicao()) return;
  if (botao?.disabled) return;
  const viveiro = viveiros[viveiroIndex];
  const ciclo = viveiro.ciclosFinalizados[cicloIndex];

  const restaurar = _travarBotao(botao, "Excluindo...");
  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurar(); return; }

  if (!ciclo.id) {
    viveiro.ciclosFinalizados.splice(cicloIndex, 1);
    mostrarCiclosDoViveiro(viveiroIndex);
    return;
  }

  const { data: deletado, error } = await supabaseClient
    .from("ciclos")
    .delete()
    .eq("id", ciclo.id)
    .eq("user_id", usuario.id)
    .select();

  if (error) {
    restaurar();
    const div = document.getElementById(`confirm-excluir-${viveiroIndex}-${cicloIndex}`);
    if (div) {
      const aviso = document.createElement("p");
      aviso.style.cssText = "color:#dc2626;font-size:13px;margin:0";
      aviso.textContent = "Erro: " + error.message;
      div.replaceChildren(aviso);
    }
    return;
  }

  if (!deletado || deletado.length === 0) {
    restaurar();
    const div = document.getElementById(`confirm-excluir-${viveiroIndex}-${cicloIndex}`);
    if (div) div.innerHTML = `<p style="color:#dc2626;font-size:13px;margin:0">Não foi possível excluir. Verifique as permissões no Supabase (RLS da tabela ciclos).</p>`;
    return;
  }

  viveiro.ciclosFinalizados.splice(cicloIndex, 1);
  mostrarCiclosDoViveiro(viveiroIndex);
}

// ═══ BOLETOS A VENCER ══════════════════════════════════════════════════════════

/*
 * O "hoje" ENTRA pela porta, não é lido do relógio aqui dentro.
 *
 * Esta função decidia o vencimento com um new Date() interno, enquanto quem a
 * chama — _resumoBoletos, _finPortaBoletos — já recebia um hojeYmd e o passava
 * adiante. O parâmetro atravessava duas funções sem fazer nada: era uma
 * mentira, e o cálculo que parecia conferível na verdade dependia do calendário
 * da máquina.
 *
 * O preço disso apareceu sozinho: os testes da porta de boletos fixam "hoje"
 * em 17/11, passaram a semana inteira verdes e quebraram no dia 23 — o boleto
 * que vencia em 5 dias tinha virado vencido há 1. Teste que muda de resposta
 * conforme o dia não guarda nada; só avisa, tarde, que o relógio andou.
 *
 * Sem hojeYmd, continua valendo o dia de hoje: as três telas que chamam esta
 * função não precisaram mudar.
 */
function _statusBoleto(dataCompra, prazoDias, hojeYmd) {
  let hojeZerado;
  if (hojeYmd) {
    const [ha, hm, hd] = String(hojeYmd).split("-").map(Number);
    hojeZerado = new Date(ha, hm - 1, hd);
  } else {
    const hoje = new Date();
    hojeZerado = new Date(hoje.getFullYear(), hoje.getMonth(), hoje.getDate());
  }
  const [ano, mes, dia] = dataCompra.split("-").map(Number);
  const venc = new Date(ano, mes - 1, dia);
  venc.setDate(venc.getDate() + prazoDias);
  const diff = Math.round((venc - hojeZerado) / 86400000);
  const dataFmt = venc.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
  if (diff < 0) return { tipo: "vencido", dias: Math.abs(diff), diff, label: `Vencido há ${Math.abs(diff)} dias`, dataFmt };
  if (diff === 0) return { tipo: "hoje", dias: 0, diff, label: "Vence hoje!", dataFmt };
  if (diff <= 10) return { tipo: "proximo", dias: diff, diff, label: `Vence em ${diff} dias`, dataFmt };
  return { tipo: "ok", dias: diff, diff, label: `Vence em ${diff} dias`, dataFmt };
}

/*
 * Resumo dos boletos que pedem atenção. Separado do desenho porque é a parte
 * que erra calada: um aviso que conta errado ou soma errado parece
 * perfeitamente normal na tela. Função pura -> tem teste.
 *
 * O aviso antigo listava o nome de cada boleto, um por um. Quem compra sempre
 * do mesmo fornecedor via "Agromar, Agromar, Agromar, Agromar, Agromar,
 * Agromar, Agromar, Agromar" — oito vezes a mesma palavra, nenhuma informação.
 * Agora o nome só aparece quando identifica algo (um ou dois fornecedores), e
 * o espaço vai para o que decide: quanto, e há quanto tempo.
 */
function _resumoBoletos(lista, hojeYmd) {
  const abertos = (lista || [])
    .filter(b => b && !b.pago && b.dataCompra)
    .map(b => ({ b, st: _statusBoleto(b.dataCompra, b.prazoDias, hojeYmd) }))
    .filter(x => x.st.tipo !== "ok");

  const vencidos = abertos.filter(x => x.st.tipo === "vencido");
  const vencendo = abertos.filter(x => x.st.tipo === "hoje" || x.st.tipo === "proximo");

  // O que ainda falta pagar: um boleto pago pela metade não deve entrar pelo
  // valor cheio, senão o total do aviso fica maior que a dívida real.
  const falta = (x) => Math.max(0, (Number(x.b.valor) || 0) - (Number(x.b.valorPago) || 0));
  const total = abertos.reduce((soma, x) => soma + falta(x), 0);

  // Nomes SEM repetir, na ordem em que aparecem.
  const nomes = [];
  abertos.forEach(x => {
    const n = String(x.b.nome || "").trim();
    if (n && !nomes.includes(n)) nomes.push(n);
  });

  return {
    total,
    n: abertos.length,
    nVencidos: vencidos.length,
    nVencendo: vencendo.length,
    // Há quantos dias está o mais atrasado — é o que diz a gravidade.
    maisAtrasado: vencidos.reduce((m, x) => Math.max(m, x.st.dias), 0),
    nomes,
    // Para onde o toque leva, já filtrado pelo que precisa de atenção.
    filtro: vencidos.length && vencendo.length ? "todos" : (vencidos.length ? "vencidos" : "vencendo"),
  };
}

// Frase de fornecedores: um nome informa, dois informam, oito viram ruído.
function _fornecedoresBoletos(nomes) {
  if (!nomes || !nomes.length) return "";
  if (nomes.length === 1) return nomes[0];
  if (nomes.length === 2) return `${nomes[0]} e ${nomes[1]}`;
  return `${nomes[0]} e mais ${nomes.length - 1} fornecedores`;
}

function verificarBoletosVencendo() {
  if (!boletos.length) return;
  const r = _resumoBoletos(boletos, _hojeLocal());
  if (!r.n) return;

  // Na tela inicial do celular o aviso tem âncora própria, logo abaixo da
  // ação do dia.
  // O ".ativo" no seletor não é zelo à toa: #home-mobile existe no HTML
  // sempre, mas só aparece nessa tela e nunca no computador (lá o espaço é da
  // barra lateral). Sem ele, o aviso seria enfiado num elemento escondido e
  // simplesmente não apareceria pra quem usa no computador. Fora da tela
  // inicial cai no #area-gestao, como era antes.
  const area = document.querySelector("#home-mobile.ativo #aviso-boletos")
            || document.getElementById("area-gestao");
  const existente = document.getElementById("banner-boletos-alerta");
  if (existente) existente.remove();

  // Título: o vencido manda, porque é o que já está custando juros. Sem
  // vencido, o aviso fala do que está chegando.
  const titulo = r.nVencidos
    ? `${r.nVencidos} boleto${r.nVencidos > 1 ? "s" : ""} vencido${r.nVencidos > 1 ? "s" : ""}` +
      (r.nVencendo ? ` e ${r.nVencendo} vencendo` : "")
    : `${r.nVencendo} boleto${r.nVencendo > 1 ? "s" : ""} vencendo`;

  // No máximo DUAS informações na legenda, em ordem de quem decide primeiro:
  // quanto, há quanto tempo, de quem. Com as três o texto quebrava em duas
  // linhas e o aviso ficava mais alto que os cartões ao redor — era isso que
  // deixava ele desproporcional na tela.
  const partes = [];
  if (r.total > 0) partes.push(`R$ ${formatarNumeroBR(r.total, 2)}`);
  if (r.maisAtrasado > 0) {
    partes.push(r.maisAtrasado === 1 ? "o mais antigo há 1 dia" : `o mais antigo há ${r.maisAtrasado} dias`);
  }
  const forn = _fornecedoresBoletos(r.nomes);
  if (forn && partes.length < 2) partes.push(forn);
  partes.length = Math.min(partes.length, 2);

  const div = document.createElement("div");
  div.id = "banner-boletos-alerta";
  div.innerHTML = `
    <div class="boleto-banner${r.nVencidos ? " boleto-banner-vencido" : ""}" onclick="abrirBoletos('${r.filtro}')">
      <div class="boleto-banner-icone">
        <svg viewBox="0 0 24 24"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
      </div>
      <div class="boleto-banner-texto">
        <strong>${titulo}</strong>
        <span>${_esc(partes.join(" · "))}</span>
      </div>
      <span class="boleto-banner-seta">›</span>
    </div>
  `;
  area.insertBefore(div, area.firstChild);
}

// ── AVISO DE VENCIMENTO DO PLANO ────────────────────────────────────────────
// Banner no topo do painel quando o plano PAGO está perto de vencer (até 3 dias
// antes) ou já venceu mas ainda dentro da carência. Toca → abre "Minha conta".
function verificarVencimentoPlano() {
  const a = assinatura;
  if (!a || !a.plano || a.plano === "gratis") return;   // só plano pago
  const venc = _parseVenc(a.proximo_vencimento);
  if (!venc) return;
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const diff = Math.round((venc - hoje) / 86400000);     // dias até vencer (negativo = já venceu)
  const AVISAR_ANTES = 3;
  if (diff > AVISAR_ANTES) return;                       // ainda longe, não avisa
  if (diff < -_DIAS_CARENCIA) return;                    // já passou da carência (outra trava cuida)

  let titulo, sub;
  if (diff > 0) {
    titulo = `Seu plano vence em ${diff} dia${diff > 1 ? "s" : ""}`;
    sub = "Realize o pagamento para continuar sem interrupção.";
  } else if (diff === 0) {
    titulo = "Seu plano vence hoje";
    sub = "Realize o pagamento para não bloquear o acesso.";
  } else {
    const restam = _DIAS_CARENCIA + diff;                // dias restantes antes do bloqueio
    titulo = `Seu plano venceu há ${Math.abs(diff)} dia${Math.abs(diff) > 1 ? "s" : ""}`;
    sub = restam > 0
      ? `Pague em até ${restam} dia${restam > 1 ? "s" : ""} para não bloquear o acesso.`
      : "Regularize o pagamento para reativar o acesso.";
  }

  const area = document.getElementById("area-gestao");
  if (!area) return;
  const ex = document.getElementById("banner-plano-vence");
  if (ex) ex.remove();
  const div = document.createElement("div");
  div.id = "banner-plano-vence";
  div.innerHTML = `
    <div class="boleto-banner" onclick="abrirMinhaConta()">
      <div class="boleto-banner-icone">
        <svg viewBox="0 0 24 24"><rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>
      </div>
      <div class="boleto-banner-texto">
        <strong>${titulo}</strong>
        <span>${sub}</span>
      </div>
      <span class="boleto-banner-seta">›</span>
    </div>`;
  area.insertBefore(div, area.firstChild);
}
// Menu "Lançar custo" (antigo botao Insumos). Reune Energia e Custos fixos
// (que sairam do Financeiro). Produto cadastrado / Outro custo entram na 3b.
function abrirMenuCusto() {
  esconderMenu();
  const area = document.getElementById("area-gestao");
  area.innerHTML = `
    <div class="form-lancamento">
      <div class="form-topo">
        <div class="form-icone-circulo">
          <svg viewBox="0 0 24 24"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
        </div>
        <h2 class="form-titulo">Lançar Custo</h2>
      </div>
      <div class="form-corpo">
        <div class="historico-opcoes-grid">
          <button class="botao-historico-opcao" onclick="abrirLancarCustoProduto()">
            <svg viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>
            Lançar insumos
          </button>
          <button class="botao-historico-opcao" onclick="abrirCustosFixos()">
            <svg viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/></svg>
            Custos fixos
          </button>
          <button class="botao-historico-opcao" onclick="abrirEnergia()">
            <svg viewBox="0 0 24 24"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>
            Energia
          </button>
          <button class="botao-historico-opcao" onclick="abrirLancarOutroCusto()">
            <svg viewBox="0 0 24 24"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
            Outro custo
          </button>
        </div>
        <div class="separador-ou"><span>ou</span></div>
        <button class="botao-voltar-form" onclick="voltarMenuGestao()">Voltar</button>
      </div>
    </div>
  `;
}

/* Custo da fazenda inteira no mês corrente. Sai da MESMA função que monta o
   relatório, e não de uma conta paralela: duas contas para o mesmo número é
   como o "% do total" chegou a anunciar 1117%. */
function _finCustoDoMes(hojeYmd) {
  const mes = String(hojeYmd).substring(0, 7);
  const dentro = (c) => String(c.data || "").substring(0, 7) === mes;
  const lista = viveiros.flatMap(_finCustosDoViveiro).filter(dentro);
  return {
    total: lista.reduce((s, c) => s + Number(c.valor), 0),
    n: lista.length,
  };
}

/*
 * O que a porta dos Boletos diz, e de que cor.
 *
 * VENCIDO MANDA. É o que já está custando multa, então ele vem primeiro e
 * pinta a porta de vermelho mesmo que haja vencendo junto — "3 vencendo" em
 * âmbar ao lado de um vencido esconderia a urgência atrás da cor mais calma.
 *
 * Separado do desenho porque é regra, não enfeite: a porta errada manda o
 * produtor pagar multa, e isso falha calado.
 */
function _finPortaBoletos(lista, hojeYmd) {
  if (!(lista || []).length) return { texto: "Nenhum boleto cadastrado", classe: "" };
  const r = _resumoBoletos(lista, hojeYmd);
  if (r.nVencidos) {
    return {
      texto: `${r.nVencidos} vencido${r.nVencidos !== 1 ? "s" : ""}`
           + (r.nVencendo ? ` · ${r.nVencendo} vencendo` : "")
           + ` · ${_reaisCurto(r.total)}`,
      classe: " fin-porta-vencido",
    };
  }
  if (r.nVencendo) {
    return { texto: `${r.nVencendo} vencendo · ${_reaisCurto(r.total)}`, classe: " fin-porta-atencao" };
  }
  return { texto: "Nenhum boleto em aberto", classe: "" };
}

/*
 * O menu do Financeiro.
 *
 * Tinha um cartão verde de 360px no topo para escrever "Financeiro" — palavra
 * que já está no cabeçalho da tela e no botão que trouxe a pessoa até aqui —
 * mais uma frase explicando o que é o financeiro para quem acabou de tocar em
 * Financeiro. Era um terço da tela sem um número dentro.
 *
 * No lugar, as duas portas CARREGAM O ESTADO. Um menu que diz "R$ 4.200 neste
 * mês" e "3 boletos vencendo" responde a pergunta antes de a pessoa entrar; o
 * antigo só dizia que as portas existiam.
 */
function abrirMenuFinanceiro() {
  esconderMenu();
  const area = document.getElementById("area-gestao");
  const hoje = _hojeLocal();
  const mes = _finCustoDoMes(hoje);
  const rb = _resumoBoletos(boletos, hoje);

  const mesNome = new Date(hoje + "T12:00:00").toLocaleDateString("pt-BR", { month: "long" });
  const subCustos = mes.n
    ? `${_reaisCurto(mes.total)} em ${mesNome} · ${mes.n} lançamento${mes.n !== 1 ? "s" : ""}`
    : `Nenhum custo lançado em ${mesNome}`;

  const pb = _finPortaBoletos(boletos, hoje);
  const subBoletos = pb.texto;
  const classeBoletos = pb.classe;

  area.innerHTML = `
    <h3 class="titulo-secao">Financeiro</h3>
    <div class="cfg-wrap">
      <div class="fin-portas">
        <button class="fin-porta" onclick="abrirFluxoDireto('caixa')">
          <span class="fin-porta-ico"><svg viewBox="0 0 24 24"><rect x="2" y="4" width="20" height="16" rx="2"/><path d="M2 10h20m-5 5h2"/></svg></span>
          <span class="fin-porta-txt"><b>Fluxo de caixa</b><small>Pagamentos e recebimentos</small></span>
          <svg class="fin-porta-seta" viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>
        </button>
        <button class="fin-porta" onclick="abrirFluxoDireto('competencia')">
          <span class="fin-porta-ico"><svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 2v6m10-6v6M3 11h18"/></svg></span>
          <span class="fin-porta-txt"><b>Fluxo de competência</b><small>Custos consolidados da fazenda</small></span>
          <svg class="fin-porta-seta" viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>
        </button>
        <button class="fin-porta${classeBoletos}" onclick="abrirBoletos()">
          <span class="fin-porta-ico"><svg viewBox="0 0 24 24"><rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg></span>
          <span class="fin-porta-txt"><b>Contas a pagar e receber</b><small>${_esc(subBoletos)}</small></span>
          <svg class="fin-porta-seta" viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>
        </button>
        <button class="fin-porta" disabled aria-disabled="true" style="opacity:.65;cursor:default">
          <span class="fin-porta-ico"><svg viewBox="0 0 24 24"><path d="M3 7l9-5 9 5v10l-9 5-9-5zM3 7l9 5 9-5m-9 5v10"/></svg></span>
          <span class="fin-porta-txt"><b>Estoque</b><small>Em desenvolvimento</small></span>
          <svg class="fin-porta-seta" viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>
        </button>
        <button class="fin-porta" disabled aria-disabled="true" style="opacity:.65;cursor:default">
          <span class="fin-porta-ico"><svg viewBox="0 0 24 24"><path d="M4 20h16M6 16v-5m6 5V5m6 11V8"/></svg></span>
          <span class="fin-porta-txt"><b>DRE</b><small>Em desenvolvimento</small></span>
          <svg class="fin-porta-seta" viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>
        </button>
        <button class="fin-porta" disabled aria-disabled="true" style="opacity:.65;cursor:default">
          <span class="fin-porta-ico"><svg viewBox="0 0 24 24"><path d="M12 3v17M5 21h14M3 7h18M6 7l-4 8h8zm12 0l-4 8h8z"/></svg></span>
          <span class="fin-porta-txt"><b>Balanço patrimonial</b><small>Em desenvolvimento</small></span>
          <svg class="fin-porta-seta" viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>
        </button>
        <button class="fin-porta" onclick="abrirFinanceiro()">
          <span class="fin-porta-ico"><svg viewBox="0 0 24 24"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg></span>
          <span class="fin-porta-txt"><b>Relatórios dos viveiros</b><small>${_esc(subCustos)}</small></span>
          <svg class="fin-porta-seta" viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>
        </button>
      </div>
      <button class="botao-voltar-form" style="margin-top:14px" onclick="voltarMenuGestao()">Voltar</button>
    </div>
  `;
}

// ═══ ASSINATURA E PLANOS ═══════════════════════════════════════════════════════
// Contratação manual via WhatsApp: cliente chama, paga por Pix e o admin
// libera pelo painel /admin. Número obrigatório (DDI+DDD+número).
const _WHATSAPP_COMERCIAL = "5588992498067";

// Link único de contratação — mensagem e número num lugar só.
function _linkWhatsAppPlano(nomePlano, ciclo) {
  const msg = encodeURIComponent(`Olá! Quero assinar o plano ${nomePlano} (${ciclo || "mensal"}) do WA Aqua Gestão. 🦐`);
  return `https://wa.me/${_WHATSAPP_COMERCIAL}?text=${msg}`;
}

/* O CATÁLOGO VEM DO BANCO, NÃO DAQUI.
 *
 * Esta lista já foi escrita à mão, e em 24/11/2026 o sistema tinha TRÊS
 * tabelas de preço que discordavam entre si: esta, a da Edge Function que
 * cobra, e a tabela oficial do dono. O cliente veria um valor na tela e
 * seria cobrado outro no cartão.
 *
 * Agora quem manda é public.planos, e a função de cobrança lê a MESMA linha.
 *
 * SEM VALOR DE RESERVA, de propósito: se a leitura falhar, a tela diz que
 * não conseguiu carregar em vez de mostrar um preço velho. Preço errado na
 * tela é pior que tela sem preço — um faz o cliente desistir, o outro faz
 * ele ser cobrado a mais.
 */
let _planosCatalogo = [];
let _planosErro = false;
let _planosTentou = false;    // já fomos ao banco nesta sessão?
let _planosPromessa = null;   // busca em voo, compartilhada entre quem pedir

/* Quem precisa de preço chama isto e espera. Guarda o resultado na sessão:
 * a tela de planos se redesenha a cada toque no ciclo (mensal/6 meses/anual)
 * e seria uma consulta ao banco por toque.
 *
 * O `_planosTentou` existe porque "catálogo vazio" e "ainda não perguntei"
 * são coisas diferentes. Sem ele, uma tela que recarrega quando o catálogo
 * está vazio ficaria pedindo para sempre. */
function carregarPlanos(forcar = false) {
  if (!forcar && _planosTentou) return Promise.resolve();
  if (_planosPromessa) return _planosPromessa;
  _planosPromessa = _buscarPlanos().finally(() => {
    _planosPromessa = null;
    _planosTentou = true;
  });
  return _planosPromessa;
}

async function _buscarPlanos() {
  const { data, error } = await supabaseClient
    .from("planos")
    .select("chave, nome, viveiros_label, limite_viveiros, mensal, semestral, anual, permite_cartao")
    .eq("ativo", true)
    .order("ordem", { ascending: true });
  if (error) { console.log("planos:", error); _planosErro = true; _planosCatalogo = []; return; }
  _planosErro = false;
  _planosCatalogo = (data || []).map(p => ({
    key: p.chave,
    nome: p.nome,
    viveiros: p.viveiros_label,
    limite: p.limite_viveiros,
    mensal: Number(p.mensal) || 0,
    semestral: Number(p.semestral) || 0,
    anual: Number(p.anual) || 0,
    permiteCartao: p.permite_cartao !== false,
    // O de 1 viveiro é o que todo mundo tem sem pagar nada.
    liberado: p.limite_viveiros === 1,
  }));
}

function _planoLabel(key) {
  const p = _planosCatalogo.find(x => x.key === key);
  return p ? p.nome : "Grátis";
}

// ─── CONTROLE DO MODO SOMENTE LEITURA ─────────────────────────────────────────
// Regra do produto:
//  • 1 viveiro é grátis para sempre. A partir do 2º, precisa de um plano.
//  • Se o pagamento de um plano pago parar, a conta entra em "somente leitura":
//    a pessoa continua vendo TUDO (relatórios, ração, biometria, histórico),
//    mas não consegue lançar nem editar até regularizar.
//  • Há uma carência de alguns dias após o vencimento antes de travar.
const _DIAS_CARENCIA = 5;

// Limite de viveiros de cada plano (espelha a Edge Function admin-clientes)
const _LIMITES_PLANO = { gratis: 1, basico: 5, intermediario: 10, avancado: 20, pro: 999999 };

// Converte "YYYY-MM-DD" (ou timestamp) numa Data local à meia-noite, ou null.
function _parseVenc(str) {
  if (!str) return null;
  const d = _parseDataLocal(str);
  return isNaN(d.getTime()) ? null : d;
}

// Pagamento pendente ainda dentro da carência? (não pune enquanto o
// vencimento não passou de _DIAS_CARENCIA; sem vencimento conhecido, não pune)
function _dentroDaCarencia(a) {
  if (!a || a.status !== "pendente") return false;
  const venc = _parseVenc(a.proximo_vencimento);
  if (!venc) return true;
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  return Math.floor((hoje - venc) / 86400000) <= _DIAS_CARENCIA;
}

// O plano venceu e já passou da carência?
//
// Olha a DATA, não o campo "status". O painel mostrava "Ativo" e "Vencido há
// 8 dias" no mesmo cartão: o selo de vencido vem da data, mas o status tinha
// ficado para trás — e a trava, que só lia o status, deixava a conta aberta.
// Quem manda é a data do vencimento, que é o que o painel de fato controla.
//
// Sem data gravada, devolve false: não dá para afirmar que venceu, e travar
// quem está pagando é pior do que deixar passar quem não está.
function _planoVencido(a) {
  const venc = _parseVenc(a && a.proximo_vencimento);
  if (!venc) return false;
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  return Math.floor((hoje - venc) / 86400000) > _DIAS_CARENCIA;
}

// Limite de viveiros do plano vigente. Grátis / plano pago bloqueado = 1.
// O plano pago vale enquanto está ativo OU pendente dentro da carência
// (a carência protege o limite por viveiro igual protege a trava geral).
// Se o campo limite_viveiros vier vazio (linhas antigas), usa o limite
// padrão do plano — nunca rebaixa um pagante em dia para o grátis.
function _planoLimiteEfetivo() {
  if (_planoEfetivo) return Number(_planoEfetivo.limite_viveiros) || 1;
  const a = assinatura;
  if (a && a.plano && a.plano !== "gratis" && !_planoVencido(a)
      && (a.status === "ativo" || _dentroDaCarencia(a))) {
    const lim = Number(a.limite_viveiros);
    if (lim > 0) return lim;
    return _LIMITES_PLANO[a.plano] || 1;
  }
  return 1; // free tier
}

// A conta está em modo somente leitura?
// Só trava plano PAGO cujo pagamento parou (pendente/cancelado) e que já
// passou da carência. Nunca trava quem está no grátis nem quem está em dia.
// A conta foi bloqueada pelo suporte? Nada a ver com plano ou vencimento.
function _bloqueioAdministrativo() {
  return !!(_planoEfetivo?.bloqueio_admin ?? assinatura?.bloqueio_admin_em);
}

// O aviso certo para cada caso. Mandar "regularize o pagamento" para quem foi
// bloqueado pelo suporte faz a pessoa pagar achando que resolve — e não
// resolve: o desbloqueio é outra coisa, e só o suporte faz.
function _avisoBloqueio() {
  if (_bloqueioAdministrativo()) {
    const m = _planoEfetivo?.bloqueio_admin_motivo ?? assinatura?.bloqueio_admin_motivo;
    return "Conta bloqueada pelo suporte." + (m ? " Motivo: " + m : "") + " Fale com a gente para resolver.";
  }
  return "Conta em modo somente leitura. Regularize o pagamento para lançar ou editar.";
}

function _contaBloqueada() {
  // Bloqueio administrativo vem primeiro e não tem relação com pagamento:
  // o suporte travou a conta, e pagar não destrava. Vem do servidor, em
  // meu_plano_efetivo, e as políticas do banco barram a escrita de todo jeito
  // — isto aqui é só para a tela avisar em vez de deixar o lançamento falhar.
  if (_bloqueioAdministrativo()) return true;
  if (_planoEfetivo?.plano && !["gratis", "gratis1"].includes(_planoEfetivo.plano)) return false;
  const a = assinatura;
  if (!a) return false;                                // sem assinatura não trava
  if (!a.plano || a.plano === "gratis") return false;  // grátis não trava
  if (viveiros.length <= 1) return false;              // dentro do grátis (1 viveiro)
  if (a.status === "cancelado") return true;           // assinatura cancelada só leitura
  // A data vem ANTES do status: um plano com vencimento vencido há mais que a
  // carência trava mesmo que o status ainda diga "ativo". Era por aqui que o
  // cliente bloqueado continuava usando tudo normalmente.
  if (_planoVencido(a)) return true;
  if (a.status === "ativo") return false;              // em dia de verdade
  return !_dentroDaCarencia(a);                        // pendente: trava só após a carência
}

// Guarda de escrita GLOBAL: retorna true (e avisa) quando a conta inteira
// está travada (plano pago vencido). Usado em funções que não são de um
// viveiro específico (catálogos, boletos, custos fixos, produtos).
function _bloqueioEdicao() {
  if (_contaBloqueada()) {
    _toastErro(_avisoBloqueio());
    return true;
  }
  return false;
}

// Um viveiro (pela POSIÇÃO na lista ordenada) está fora do limite do plano?
// Ex.: no grátis (limite 1), só o 1º viveiro fica liberado; do 2º em diante
// fica em modo leitura, mesmo já estando cadastrado.
// Quais viveiros ficam liberados quando o plano não cobre todos.
//
// Antes era a POSIÇÃO no array: liberava os primeiros e travava o resto. A
// posição vem da ordem de cadastro, que não tem nada a ver com o que está
// acontecendo no campo — podia travar justamente o viveiro com cultivo em
// andamento e liberar um vazio.
//
// Agora a ordem é a do produtor: primeiro os que estão EM CULTIVO, do mais
// antigo para o mais novo; depois os vazios. Bloqueado com um viveiro só, o
// que sobra é o cultivo mais velho — o que está mais perto da despesca e não
// pode ficar sem lançamento.
function _viveirosLiberados() {
  const lim = _planoLimiteEfetivo();
  const ordem = viveiros
    .map((v, i) => ({ i, v }))
    .sort((a, b) => {
      const emCultivoA = a.v && a.v.dataPovoamento ? 0 : 1;
      const emCultivoB = b.v && b.v.dataPovoamento ? 0 : 1;
      if (emCultivoA !== emCultivoB) return emCultivoA - emCultivoB;
      if (emCultivoA === 0) {
        const r = String(a.v.dataPovoamento).localeCompare(String(b.v.dataPovoamento));
        if (r !== 0) return r;   // povoado há mais tempo primeiro
      }
      return a.i - b.i;          // desempate estável
    });
  if (_planoEfetivo?.plano === 'gratis' && _planoEfetivo.viveiro_escolhido) {
    const i = viveiros.findIndex(v => v.id === _planoEfetivo.viveiro_escolhido);
    if (i >= 0) return new Set([i]);
  }
  return new Set(ordem.slice(0, lim).map(x => x.i));
}

function _viveiroForaDoLimite(idx) {
  const i = Number(idx);
  if (!Number.isFinite(i) || i < 0 || i >= viveiros.length) return false;
  return !_viveirosLiberados().has(i);
}

// Guarda de escrita POR VIVEIRO: bloqueia se a conta está travada OU se este
// viveiro específico está além do limite do plano.
function _bloqueioViveiro(idx) {
  if (_bloqueioAdministrativo() || (!_planoEfetivo && _contaBloqueada())) {
    _toastErro(_avisoBloqueio());
    return true;
  }
  if (_viveiroForaDoLimite(idx)) {
    _toastErro(`Viveiro bloqueado no seu plano. Assine um plano em "Meu plano" para liberar este viveiro.`);
    return true;
  }
  return false;
}

// Banner de aviso no menu quando a conta está em somente leitura.
function _mostrarBannerLeitura() {
  const area = document.getElementById("area-gestao");
  if (!area) return;
  const existente = document.getElementById("banner-leitura");
  if (existente) existente.remove();
  if (!_contaBloqueada()) return;
  const div = document.createElement("div");
  div.id = "banner-leitura";
  div.innerHTML = `
    <div class="leitura-banner" ${_bloqueioAdministrativo() ? '' : 'onclick="abrirAssinatura()"'}>
      <div class="leitura-banner-icone">
        <svg viewBox="0 0 24 24"><rect x="3" y="11" width="18" height="11" rx="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/></svg>
      </div>
      <div class="leitura-banner-texto">
        <strong>Modo somente leitura</strong>
        <span>${_esc(_avisoBloqueio())}</span>
      </div>
      <span class="leitura-banner-seta">›</span>
    </div>`;
  area.insertBefore(div, area.firstChild);
}

async function _escolherViveiroGratis(id) {
  if (_bloqueioAdministrativo()) { _toastErro(_avisoBloqueio()); return; }
  const r = await supabaseClient.rpc('escolher_viveiro_gratuito', {p_viveiro:id});
  if (r.error) { _toastErro('Não foi possível escolher o viveiro.'); return; }
  const efetivo = await supabaseClient.rpc('meu_plano_efetivo');
  if (efetivo.error) { _toastErro('Atualize o aplicativo para confirmar a escolha.'); return; }
  _planoEfetivo = efetivo.data;
  abrirAssinatura();
}
async function abrirAssinatura() {
  esconderMenu();
  const area = document.getElementById("area-gestao");
  area.innerHTML = '<section class="wa-billing"><h3>Plano e cobrança</h3><p role="status">Carregando planos…</p></section>';
  const painel = area.firstElementChild;
  await carregarPlanos();
  if (!painel.isConnected) return;

  const a = assinatura || {plano:"gratis", status:"ativo"};
  const gratis = !a.plano || a.plano === "gratis";
  const venc = !gratis && _parseVenc(a.proximo_vencimento);
  const hoje = new Date(); hoje.setHours(0,0,0,0);
  const dias = venc ? Math.round((venc-hoje)/86400000) : null;
  const sit = _contaSituacao(a,dias);
  const vigente = !gratis && (_planoEfetivo ? _planoEfetivo.plano !== "gratis" : a.status === "ativo" && (dias === null || dias >= 0));
  const nome = gratis ? "Grátis" : (_planosCatalogo.find(p=>p.key===a.plano)?.nome || a.plano);
  const opcoes = _planosCatalogo.filter(p=>!p.liberado);
  const ciclos = {mensal:"Mensal",semestral:"Semestral",anual:"Anual"};
  const dinheiro = v => v.toLocaleString("pt-BR",{style:"currency",currency:"BRL"});
  const limite = _planoLimiteEfetivo();
  painel.innerHTML = `
    <header><small>MINHA CONTA</small><h3>Plano e cobrança</h3></header>
    <div class="wb-current" style="display:block;background:linear-gradient(135deg,#073e39,#12675c);color:white;padding:22px;border-radius:20px"><div style="display:flex;justify-content:space-between;align-items:center"><small style="color:#b5dcd5">WA AQUA GESTÃO</small><span>${_esc(sit.txt)}</span></div><div style="margin-top:18px"><small style="color:#b5dcd5">${vigente||gratis?"Seu plano atual":"Último plano contratado"}</small><strong style="display:block;font-size:30px;color:white">${_esc(nome)}</strong></div><div style="margin-top:18px;font-size:14px">Viveiros utilizados: <b>${viveiros.length} / ${limite>=999999?"Ilimitados":limite}</b></div><div style="height:6px;background:#ffffff30;border-radius:8px;margin-top:8px;overflow:hidden"><div style="height:100%;background:#8dd9bf;width:${limite>=999999?100:Math.min(100,viveiros.length/Math.max(1,limite)*100)}%"></div></div></div><h4 style="margin:20px 0 8px">Informações da assinatura</h4>
    <dl><div><dt>Viveiros liberados</dt><dd>${limite >= 999999 ? "Ilimitados" : limite}</dd></div><div><dt>Vencimento</dt><dd>${venc ? _fmtDataISO(_dataLocalISO(venc)) : gratis ? "Sem cobrança" : "Não informado"}</dd></div><div><dt>Periodicidade</dt><dd>${_esc(ciclos[a.ciclo] || "Não informado")}</dd></div><div><dt>Validade restante</dt><dd>${dias===null?"—":Math.max(0,dias)+" dias"}</dd></div></dl>
    ${_planoEfetivo?.plano === "gratis" && viveiros.length > 1 ? `<label>Viveiro do plano grátis<select onchange="_escolherViveiroGratis(this.value)">${viveiros.map((v,i)=>`<option value="${_esc(v.id)}" ${_viveirosLiberados().has(i)?"selected":""}>${_esc(v.nome)}</option>`).join("")}</select></label>` : ""}
    ${opcoes.length ? `<details class="wb-options" ${vigente?"":"open"}><summary>${vigente?"Alterar meu plano":gratis?"Escolher plano":"Renovar ou trocar plano"}</summary>
    <div class="wb-fields"><label>Plano<select data-plano>${opcoes.map(p=>`<option value="${_esc(p.key)}" ${p.key===a.plano?"selected":""}>${_esc(p.nome)} · ${_esc(p.viveiros)}</option>`).join("")}</select></label>
    <label>Período<select data-ciclo>${Object.entries(ciclos).map(([k,v])=>`<option value="${k}" ${k===(a.ciclo||"mensal")?"selected":""}>${v}</option>`).join("")}</select></label></div>
    <div data-revisao aria-live="polite"></div></details>` :
    '<p>Planos indisponíveis no momento.</p><button type="button" onclick="carregarPlanos(true).then(abrirAssinatura)">Tentar novamente</button>'}
    <button type="button" class="botao-voltar-form" onclick="voltarMenuGestao()">Voltar</button>`;
  if (!opcoes.length) return;
  const escolha = painel.querySelector("[data-plano]"), periodo = painel.querySelector("[data-ciclo]"), revisao = painel.querySelector("[data-revisao]");
  let revisaoSeq=0;
  async function atualizar() {
    const seq=++revisaoSeq;
    const p = opcoes.find(x=>x.key===escolha.value), ciclo = periodo.value;
    _planosCiclo = ciclo;
    const valor = p[ciclo], troca = vigente && (a.plano !== p.key || a.ciclo !== ciclo);
    const suporte = !p.permiteCartao;
    if(vigente && a.plano!==p.key && dias>0 && !suporte && (a.ciclo in ciclos)){
      periodo.value=a.ciclo; periodo.disabled=true; _planosCiclo=a.ciclo;
      revisao.textContent="Consultando o valor da troca…";
      try {
        const {data:q,error}=await supabaseClient.rpc("cotar_troca_plano",{p_plano:p.key});
        if(seq!==revisaoSeq)return;
        if(error||!q){revisao.textContent=error?.message||"Não foi possível calcular a troca.";return}
        revisao.innerHTML='<div class="wb-total"><div><small>Diferença a pagar agora</small><strong>'+dinheiro(Number(q.valor))+'</strong></div></div><p>O plano '+_esc(p.nome)+' é liberado após a confirmação do Pix. O valor considera os '+Number(q.dias)+' dias restantes. Seu vencimento continua em '+_esc(_fmtDataISO(q.validade))+'.</p><div class="wb-payments"><button type="button">Trocar de plano com Pix</button></div>';
        const btn=revisao.querySelector("button");
        btn.onclick=async()=>{escolha.disabled=true;try{await assinarNoCartao(_encArg(p.key),btn,"pix",q)}finally{escolha.disabled=false}};
      }catch{if(seq===revisaoSeq)revisao.textContent="Não foi possível consultar a troca. Tente novamente."}
      return;
    }
    periodo.disabled=false;
    const mensagem = `Olá! Quero ${troca?"trocar meu plano "+nome+" para":"contratar o plano"} ${p.nome} (${ciclos[ciclo]}) no WA Aqua Gestão.`;
    revisao.innerHTML = `<div class="wb-total"><div><small>Total do período</small><strong>${valor ? dinheiro(valor) : "Sob consulta"}</strong></div><span>${_esc(ciclos[ciclo])}</span></div>
      ${troca ? '<p>Seu plano permanece válido até o vencimento. A troca estará disponível após esse período.</p>' :
      !valor ? '<p>Não há preço cadastrado para este período.</p>' :
      suporte ? '<p>A contratação deste plano é feita pelo atendimento.</p>' :
      vigente ? '<p>O Pix renova este plano por mais um período após a confirmação. Se já houver cartão recorrente ativo, não será gerado outro pagamento.</p>' :
      '<p>O Pix paga um período. No cartão, a cobrança é recorrente. O acesso é atualizado após a confirmação do pagamento.</p>'}
      ${troca ? `<button type="button" disabled style="width:100%;padding:14px;border:0;border-radius:12px;opacity:.65">Disponível após o vencimento</button>` : suporte ? `<a class="wb-pay" href="https://wa.me/${_WHATSAPP_COMERCIAL}?text=${encodeURIComponent(mensagem)}" target="_blank" rel="noopener">${troca?"Solicitar troca pelo WhatsApp":"Consultar atendimento"}</a>` :
      valor ? `<div class="wb-payments"><button type="button" data-metodo="pix">Pagar com Pix</button>${vigente ? "" : '<button type="button" data-metodo="cartao">Assinar no cartão</button>'}</div>` : ""}`;
    revisao.querySelectorAll("[data-metodo]").forEach(btn=>btn.onclick=async()=>{
      escolha.disabled=periodo.disabled=true;
      const botoes=Array.from(revisao.querySelectorAll("button"));
      botoes.forEach(b=>b.disabled=true);
      try { await assinarNoCartao(_encArg(p.key),btn,btn.dataset.metodo); }
      finally { escolha.disabled=periodo.disabled=false; botoes.forEach(b=>b.disabled=false); }
    });
  }
  escolha.onchange=periodo.onchange=atualizar;
  atualizar();
}

/* ───────────────────────────────────────────────────────────────────────────
   ASSINAR NO CARTÃO

   Pede o CPF/CNPJ (o Asaas exige), chama a Edge Function e manda a pessoa
   para a página do Asaas. O cartão é digitado LÁ — nunca aqui.

   O VALOR NÃO VIAJA DAQUI. Mandamos só o plano e o ciclo; quem decide quanto
   cobrar é a função, lendo public.planos com a chave de serviço. Se o preço
   saísse do celular, bastaria mexer na requisição para assinar o Pro por
   R$ 1.

   Quem libera o acesso também não é esta tela: é o webhook, quando o
   dinheiro entra. Voltar da página do Asaas não ativa nada por si só.
   ─────────────────────────────────────────────────────────────────────────── */
async function assinarNoCartao(chaveEnc, botao, metodo = 'cartao', troca = null) {
  const chave = decodeURIComponent(String(chaveEnc || ""));
  const p = _planosCatalogo.find(x => x.key === chave);
  if (!p) { _toastErro("Plano não encontrado. Recarregue a tela."); return; }

  if(metodo==='pix' && await waRetornoPix(false))return;
  const ciclo = _planosCiclo;
  const valor = p[ciclo] || 0;
  if (!valor) { _toastErro(`O plano ${p.nome} não tem ${ciclo}.`); return; }


  // O próprio botão vira o aviso de "estou trabalhando": é onde o olho já
  // está, e evita inventar um toast de carregamento que não existe na casa.
  const rotulo = botao ? botao.textContent : "";
  if (botao) { botao.disabled = true; botao.textContent = "Abrindo…"; }
  const restaurar = () => { if (botao) { botao.disabled = false; botao.textContent = rotulo; } };

  try {
    const { data: ses } = await supabaseClient.auth.getSession();
    const token = ses?.session?.access_token;
    if (!token) { restaurar(); _toastErro("Sua sessão expirou. Entre de novo."); return; }

    const resp = await fetch(`${SUPABASE_URL}/functions/v1/${metodo === 'pix' ? 'assinar-pix' : 'assinar-cartao'}`, {
      method: "POST",
      headers: { "content-type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        plano: p.key,
        ciclo,
        ...(troca ? {troca} : {}),
      }),
    });
    const r = await resp.json().catch(() => ({}));
    restaurar();

    if (!resp.ok || !r.url) {
      const aviso = document.querySelector('#bloqueio-cobranca [role="status"]');
      if (aviso) aviso.textContent = r.error || "Não foi possível abrir o pagamento. Fale no WhatsApp.";
      else _toastErro(r.error || "Não consegui abrir o pagamento. Tente de novo.");
      return;
    }
    // Navegação na mesma aba também funciona no Safari após o fetch.
    if(metodo!=='pix'){try{sessionStorage.removeItem('wa-pix:'+ses.session.user.id)}catch{}}
    if(metodo==='pix' && !r.fatura_existente){try{sessionStorage.setItem('wa-pix:'+ses.session.user.id,new URL(r.url).searchParams.get('id')||'')}catch{}}
    window.location.assign(r.url);
  } catch (e) {
    restaurar();
    console.log("assinar:", e);
    _toastErro("Não consegui falar com o servidor. Confira a internet.");
  }
}

// Porta de entrada legada: qualquer botão antigo "Assinar" cai no WhatsApp.

// ═══ SIMULAÇÃO DE VENDA ════════════════════════════════════════════════════════
// Estima a biomassa produzida (atual + despescada) e o custo total do ciclo,
// reaproveitando exatamente as mesmas contas da tela do viveiro.
function _simularDadosViveiro(viveiro) {
  if (!viveiro || !viveiro.dataPovoamento) return null;
  const hoje = _hojeLocal();
  const inicio = viveiro.dataPreparacao || viveiro.dataPovoamento;
  const cc = _custosCicloAtivo(viveiro, viveiro.cicloId, inicio, hoje);
  const custoTotal = cc.total;

  const racoesSorted = [...(viveiro.racoes || [])].sort((a, b) => a.data.localeCompare(b.data));
  const ultimaRacaoNaoZero = [...racoesSorted].reverse().find(r => r.racao > 0);
  const populacaoNum = viveiro.totalPovoado ? Number(String(viveiro.totalPovoado).replace(/\./g, "")) : null;
  const bios = [...(viveiro.biometrias || [])].sort((a, b) => a.data.localeCompare(b.data));
  const pesoUltimaBio = bios.length ? bios[bios.length - 1].gramatura : null;
  const despKgTotal = (viveiro.despescas || []).reduce((s, d) => s + (Number(d.quantidadeKg) || 0), 0);

  // Biomassa EM PÉ (só o que ainda está no viveiro) — a despesca já vendida
  // entra depois pelo seu preço real, não é revalorizada pelo preço simulado.
  let biomassaAtual = null;
  if (populacaoNum && ultimaRacaoNaoZero && pesoUltimaBio) {
    const res = _calcularBiomassa(populacaoNum, _consumoUltimoDia(racoesSorted).total, pesoUltimaBio);
    if (res && res.biomassa > 0) biomassaAtual = res.biomassa;
  }
  // Animais já despescados — cada despesca com o SEU peso médio. Entram na
  // conta de sobrevivência: quem saiu estava vivo, não morreu.
  const despQtd = (viveiro.despescas || []).reduce((s, d) => {
    const pm = Number(d.pesoMedio || d.gramatura) || 0;
    return s + (pm > 0 ? (Number(d.quantidadeKg) || 0) / (pm / 1000) : 0);
  }, 0);

  const dias = calcularDiasCultivo(viveiro.dataPovoamento) || 0;
  return { biomassaAtual, custoTotal, pesoUltimaBio, despKgTotal, despQtd, populacaoNum, dias };
}

// Custos que ainda vão acontecer (despesca, frete, gelo…). Opcional: quem não
// preencher simula só com o que já foi lançado, como antes.
function _simVendaCustosFuturos() {
  const v = parseMoedaBR(document.getElementById("simVenda-futuros")?.value || "");
  return isNaN(v) || v < 0 ? 0 : v;
}

let _simSobrAberto = false;

// ─── SIMULAÇÃO FUTURA (até a despesca) ─────────────────────────────────────
// A simulação normal responde "e se eu vender hoje". Esta responde "e se eu
// levar até X gramas": projeta o peso pelo ganho semanal, pergunta quanta
// ração vai em cada semana que falta e devolve biomassa, FCA e lucro por faixa
// de sobrevivência.
let _simFutRacao = [];        // kg planejados por semana (índice = semana)
let _simFutEditado = new Set();   // semanas que a pessoa digitou à mão
let _simFutDomingo = false;       // oferta ração no domingo? (padrão: não)
// "projecao" = só o resultado no peso-alvo. "comparativo" = o mesmo, mais a
// coluna do que se ganha por esperar e o campo de mortalidade do período.
// As duas telas compartilham o painel: mudam o título e o que é exclusivo.
let _simFutModo = "projecao";

// Opções de 20% a 100%, de 5 em 5 — mesma escala nas duas telas.
function _simFaixaOpcoes(padrao) {
  let html = "";
  for (let p = 20; p <= 100; p += 5) html += `<option value="${p}"${p === padrao ? " selected" : ""}>${p}%</option>`;
  return html;
}

// Quantos dias de oferta cada semana tem DE VERDADE, andando no calendário a
// partir de amanhã até a data da despesca. Resolve duas coisas que a conta
// "× 6" escondia:
//   • a última semana quase nunca é completa (17 dias = 2 semanas + 3 dias);
//   • os domingos caem onde caem — não é um a cada sete em toda janela.
// Conta a partir de AMANHÃ porque a ração de hoje já é decisão de hoje.
// Ganho semanal em uso: o digitado, senão o medido pelas biometrias, senão um
// palpite. Vive aqui porque o painel e o resultado PRECISAM concordar — com o
// campo vazio por um instante (apagando para redigitar), um lia 0 e zerava a
// ração futura enquanto o outro continuava mostrando as semanas.
function _simFutGSem(viveiro) {
  const lido = parseDecimalBR(document.getElementById("simFut-cresc")?.value);
  if (!isNaN(lido) && lido > 0) return lido;
  return _simFutCrescMedido(viveiro) || 1.5;
}

// Ajuda em "?": a explicação fica guardada atrás do ícone, em vez de ocupar
// quatro linhas de texto em cada campo. Quem já sabe não lê; quem não sabe
// toca e lê. A tela de projeção tinha mais texto do que número.
function _ajudaBtn(id) {
  return `<button type="button" class="ajuda-btn" aria-label="O que é isso?" onclick="_ajudaToggle('${id}')">?</button>`;
}

function _ajudaTxt(id, html) {
  return `<div class="ajuda-txt" id="ajuda-${id}" style="display:none">${html}</div>`;
}

function _ajudaToggle(id) {
  const el = document.getElementById("ajuda-" + id);
  if (el) el.style.display = el.style.display === "none" ? "block" : "none";
}

// Semanas de oferta até a despesca — pelo CALENDÁRIO, não em blocos de 7.
//
// Antes eram blocos de 7 dias corridos a partir de amanhã. Numa quarta-feira,
// a "Semana 1" ia de quinta a quarta, pegava um domingo e aparecia com 6 dias
// — como se fosse uma semana cheia. Mas quem planeja ração pensa na semana do
// calendário: o que falta DESTA semana (quarta, quinta, sexta, sábado = 4
// dias), depois as semanas inteiras, e no fim outra quebrada até a despesca.
// A primeira e a última são quase sempre parciais; as do meio é que são
// cheias.
//
// O começo também mudou: conta a partir de HOJE quando a ração de hoje ainda
// não foi lançada, e só a partir de amanhã quando já foi. Antes começava
// sempre amanhã e perdia um dia de ração de quem ainda ia lançar.
function _simFutInicioOferta(viveiro) {
  const hojeStr = _hojeLocal();
  const jaLancou = (viveiro.racoes || []).some(r =>
    String(r.data).substring(0, 10) === hojeStr && Number(r.racao) > 0);
  const hoje = _parseDataLocal(hojeStr);
  return new Date(hoje.getTime() + (jaLancou ? 86400000 : 0));
}

// Devolve uma entrada por semana do calendário: { dias, de, ate }.
// Semana sem nenhum dia de oferta (ex.: sobra só o domingo com a folga
// ligada) não entra — não faz sentido pedir a ração de uma semana vazia.
function _simFutSemanasOferta(viveiro, dataAlvo, domingo) {
  const out = [];
  const fim = _parseDataLocal(dataAlvo);
  let cursor = _simFutInicioOferta(viveiro);
  if (!fim || cursor > fim) return out;

  let guarda = 0;
  while (cursor <= fim && guarda++ < 60) {
    // A semana fecha no domingo; o resto do período entra na próxima volta.
    const ateDomingo = (7 - cursor.getDay()) % 7;
    let fimSemana = new Date(cursor.getTime() + ateDomingo * 86400000);
    if (fimSemana > fim) fimSemana = fim;

    // de/ate são o primeiro e o último dia COM OFERTA, não as bordas do
    // calendário: com a folga ligada a semana fecha no domingo, mas o rótulo
    // precisa dizer sábado — é o último dia em que a ração vai de fato.
    let dias = 0, primeiro = null, ultimo = null;
    for (let d = new Date(cursor); d <= fimSemana; d = new Date(d.getTime() + 86400000)) {
      if (domingo || d.getDay() !== 0) {
        dias++;
        if (!primeiro) primeiro = new Date(d);
        ultimo = new Date(d);
      }
    }
    if (dias > 0) out.push({ dias, de: primeiro, ate: ultimo });
    cursor = new Date(fimSemana.getTime() + 86400000);
  }
  return out;
}

function abrirProjetarDespesca() { _simFutAbrir("projecao", "Projetar despesca"); }
function abrirComparativo()      { _simFutAbrir("comparativo", "Comparativo"); }

function _simFutAbrir(modo, titulo) {
  esconderMenu();
  _simFutModo = modo;
  _simFutRacao = []; _simFutEditado = new Set();   // planejamento começa limpo
  const area = document.getElementById("area-gestao");
  const ativos = viveiros.map((v, i) => ({ v, i })).filter(o => o.v.dataPovoamento);

  area.innerHTML = `
    <div class="comparativo-v2 sim-padrao ${modo === "comparativo" ? "" : "projecao-v2"}">
    ${_simTopoPadrao(titulo, modo === "comparativo" ? "Compare vender hoje com esperar crescer." : "Planeje o peso, a alimentação e a despesca.")}
    <div class="cfg-wrap">
      <div class="campo-form">
        <div class="campo-label">
          <svg class="campo-icone" viewBox="0 0 24 24"><ellipse cx="12" cy="9" rx="9" ry="4"/><path d="M3 9v5c0 2.2 4 4 9 4s9-1.8 9-4V9"/></svg>
          <label>Viveiro</label>
        </div>
        <select id="simVenda-viveiro" onchange="_projDespRender()">
          <option value="">Selecione o viveiro</option>
          ${ativos.map(o => `<option value="${o.i}">${_esc(o.v.nome)}</option>`).join("")}
        </select>
      </div>

      ${modo === "comparativo" ? "" : `
      <div class="campo-form">
        <div class="campo-label">
          <svg class="campo-icone" viewBox="0 0 24 24"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
          <label>Preço de venda (R$/kg)</label>
        </div>
        <input type="text" inputmode="decimal" id="simVenda-preco" placeholder="Ex.: 23,00" oninput="_simFutCalcular()">
      </div>`}

      <div id="projDesp-painel"></div>
      <button class="botao-voltar-form" style="margin-top:14px" onclick="abrirSimularVenda()">Voltar</button>
    </div></div>`;
  _simPreSelecionar(ativos, _projDespRender);
}

// Redesenha o painel inteiro: usado quando muda o viveiro, o peso-alvo ou o
// crescimento — tudo que altera o NÚMERO de semanas de ração.
function _projDespRender() {
  const alvo = document.getElementById("projDesp-painel");
  if (!alvo) return;
  const sel = document.getElementById("simVenda-viveiro");
  if (!sel || sel.value === "") { alvo.innerHTML = ""; return; }
  const viveiro = viveiros[sel.value];
  const dados = _simularDadosViveiro(viveiro);
  if (!dados) { alvo.innerHTML = ""; return; }
  alvo.innerHTML = _simFutPainel(viveiro, dados);
  _simFutCalcular();
}

// Ganho semanal medido no ciclo EM ANDAMENTO: entre a 1ª e a última biometria.
// Mesma régua do relatório e do ranking — não é peso ÷ dias de cultivo.
function _simFutCrescMedido(viveiro) {
  const bios = [...(viveiro.biometrias || [])]
    .filter(b => Number(b.gramatura) > 0 && b.data)
    .sort((a, b) => String(a.data).localeCompare(String(b.data)));
  if (bios.length < 2) return null;
  const pri = bios[0], ult = bios[bios.length - 1];
  const dias = Math.round((_parseDataLocal(ult.data) - _parseDataLocal(pri.data)) / 86400000);
  if (!(dias > 0)) return null;
  const gSem = ((Number(ult.gramatura) - Number(pri.gramatura)) / dias) * 7;
  return gSem > 0 ? gSem : null;
}

// Quanto se oferta POR DIA DE OFERTA, olhando os últimos 7 dias lançados.
// Dividir pelos 7 dias do calendário estaria errado para quem já folga no
// domingo: a média sairia menor do que o que realmente se dá por dia.
function _simFutRacaoPorDia(viveiro) {
  const rs = [...(viveiro.racoes || [])].sort((a, b) => String(a.data).localeCompare(String(b.data)));
  if (!rs.length) return 0;
  const fim = _parseDataLocal(rs[rs.length - 1].data);
  const ini = new Date(fim.getTime() - 6 * 86400000);
  const janela = rs.filter(r => {
    const d = _parseDataLocal(r.data);
    return d >= ini && d <= fim;
  });
  // Dias DISTINTOS com oferta: dois lançamentos no mesmo dia (transição de
  // ração) são um dia só, senão a média cairia pela metade.
  const dias = new Set(janela.filter(r => Number(r.racao) > 0).map(r => String(r.data).substring(0, 10)));
  const total = janela.reduce((s, r) => s + (Number(r.racao) || 0), 0);
  return dias.size > 0 ? total / dias.size : 0;
}

// Projeção do peso: parte da ÚLTIMA biometria, cresce no ritmo informado e
// chega até hoje — por isso os dias já passados desde a pesagem não são
// cobrados de novo. Daí calcula quanto falta até o peso-alvo.
function _simFutProjecao(viveiro, alvoG, gSem) {
  const bios = [...(viveiro.biometrias || [])]
    .filter(b => Number(b.gramatura) > 0 && b.data)
    .sort((a, b) => String(a.data).localeCompare(String(b.data)));
  if (!bios.length || !(gSem > 0) || !(alvoG > 0)) return null;

  const ultBio = bios[bios.length - 1];
  const gDia = gSem / 7;
  const hoje = _parseDataLocal(_hojeLocal());
  const diasDesdeBio = Math.max(0, Math.round((hoje - _parseDataLocal(ultBio.data)) / 86400000));
  const pesoHoje = Number(ultBio.gramatura) + gDia * diasDesdeBio;

  if (pesoHoje >= alvoG) {
    return { pesoHoje, diasFalta: 0, semanas: 0, dataAlvo: _hojeLocal(), diasDesdeBio, pesoUltBio: Number(ultBio.gramatura), dataUltBio: ultBio.data };
  }
  const diasFalta = Math.ceil((alvoG - pesoHoje) / gDia);
  const dAlvo = new Date(hoje.getTime() + diasFalta * 86400000);
  const dataAlvo = `${dAlvo.getFullYear()}-${String(dAlvo.getMonth() + 1).padStart(2, "0")}-${String(dAlvo.getDate()).padStart(2, "0")}`;
  return {
    pesoHoje, diasFalta, semanas: Math.ceil(diasFalta / 7), dataAlvo,
    diasDesdeBio, pesoUltBio: Number(ultBio.gramatura), dataUltBio: ultBio.data,
  };
}

// Duas perguntas diferentes, duas telas: "quanto dá se eu vender hoje" e
// "quanto dá se eu levar até X gramas". Empilhadas na mesma tela viravam uma
// rolagem longa; aqui a pessoa escolhe antes de entrar.
function abrirSimularVenda() {
  esconderMenu();
  const area = document.getElementById("area-gestao");
  const ativos = viveiros.map((v, i) => ({ v, i })).filter(o => o.v.dataPovoamento);

  /* Só o nome. Antes havia um círculo de 110px com um cifrão — 360px para
     escrever "Simular venda" numa tela aberta pelo botão "Simular venda" — e
     depois uma tira verde com a biomassa da fazenda. A tira saiu a pedido do
     dono: a biomassa já está no painel da tela inicial, e repetida aqui ela
     empurrava as três portas para baixo sem mudar nenhuma decisão. */
  const topo = `<div class="comparativo-v2 sim-padrao sim-menu-v2">${_simTopoPadrao("Simular venda", "Escolha como deseja planejar sua venda.")}`;

  if (!ativos.length) {
    area.innerHTML = topo + `
      <p style="text-align:center;color:#9ca3af;padding:16px 0;font-size:14px">Nenhum viveiro em cultivo ativo para simular.<br><small>Cadastre um ciclo e lance ração/biometria primeiro.</small></p>
      <button class="botao-voltar-form" onclick="voltarMenuGestao()">Voltar</button></div>`;
    return;
  }

  /* Os desenhos vieram do dono, e cada um foi para a porta que ele ILUSTRA,
     não para a que chegou junto: a etiqueta de R$ é vender agora, a seta
     subindo é engordar até o peso, e o relógio contra o cifrão é exatamente a
     pergunta do comparativo — tempo ou dinheiro. */
  const porta = (acao, titulo, sub, arte) => `
    <button class="simv-porta" onclick="${acao}">
      <span class="simv-porta-ico"><img src="assets/${arte}?v=20261117" alt="" width="34" height="34"></span>
      <span class="simv-porta-txt"><b>${titulo}</b><small>${sub}</small></span>
      <svg class="simv-porta-seta" viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>
    </button>`;

  area.innerHTML = topo + `
    <div class="simv-portas">
      ${porta("abrirVenderHoje()", "Vender hoje", "Com o que está no viveiro agora", "sim-vender.webp")}
      ${porta("abrirProjetarDespesca()", "Projetar despesca", "Levando até o peso que você escolher", "sim-projetar.webp")}
      ${porta("abrirComparativo()", "Comparativo", "Vender agora ou esperar?", "sim-comparativo.webp")}
    </div>
    <button class="botao-voltar-form" style="margin-top:12px" onclick="voltarMenuGestao()">Voltar</button>`;
}

function abrirVenderHoje() {
  esconderMenu();
  const area = document.getElementById("area-gestao");
  const ativos = viveiros.map((v, i) => ({ v, i })).filter(o => o.v.dataPovoamento);
  area.innerHTML = `
    <div class="comparativo-v2 sim-padrao venda-hoje-v2">${_simTopoPadrao("Vender hoje", "Estime o resultado com o que está no viveiro agora.")}
    <div class="cfg-wrap">
      <div class="campo-form">
        <div class="campo-label">
          <svg class="campo-icone" viewBox="0 0 24 24"><ellipse cx="12" cy="9" rx="9" ry="4"/><path d="M3 9v5c0 2.2 4 4 9 4s9-1.8 9-4V9"/></svg>
          <label>Viveiro</label>
        </div>
        <select id="simVenda-viveiro" onchange="_simVendaTrocouViveiro()">
          <option value="">Selecione o viveiro</option>
          ${ativos.map(o => `<option value="${o.i}">${_esc(o.v.nome)}</option>`).join("")}
        </select>
      </div>

      <!-- Biomassa editável: vem preenchida com a estimativa, mas o produtor
           pode trocar para simular cenários ("e se der 5 toneladas?"). -->
      <div class="campo-form" id="simVenda-campo-bio" style="display:none">
        <div class="campo-label">
          <svg class="campo-icone" viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="M3.27 6.96 12 12.01l8.73-5.05"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>
          <label>Biomassa a vender</label>
        </div>
        <div class="campo-input-unidade">
          <input type="text" inputmode="decimal" id="simVenda-biomassa" oninput="_simVendaCalcular()" onblur="_simVendaFormatarBio(this)">
          <span class="campo-unidade">kg</span>
        </div>
        <p class="sim-hint" id="simVenda-bio-nota" style="margin-top:6px"></p>
      </div>

      <div class="campo-form">
        <div class="campo-label">
          <svg class="campo-icone" viewBox="0 0 24 24"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
          <label>Preço de venda (R$/kg)</label>
        </div>
        <input type="text" inputmode="decimal" step="0.01" id="simVenda-preco" placeholder="Ex.: 15,00" oninput="_simVendaCalcular()">
      </div>

      <!-- Custos que ainda não foram lançados porque ainda não aconteceram:
           a despesca em si, frete, gelo. Sem eles o lucro simulado sai alto
           demais justamente no fim do ciclo, que é quando a conta importa. -->
      <div class="campo-form">
        <div class="campo-label">
          <svg class="campo-icone" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/></svg>
          <label>Custos futuros (opcional)</label>
        </div>
        <input type="text" inputmode="decimal" id="simVenda-futuros" placeholder="Ex.: 2.500,00" oninput="_simVendaCalcular()">
        <p class="sim-hint" style="margin-top:6px">O que ainda vai gastar e não foi lançado: despesca, frete, gelo. Entra no custo da simulação.</p>
      </div>

      <div id="simVenda-resultado"></div>
      <button class="botao-voltar-form" style="margin-top:14px" onclick="abrirSimularVenda()">Voltar</button>
    </div></div>
  `;
  _simPreSelecionar(ativos, _simVendaTrocouViveiro);
}

/*
 * Com UM viveiro em cultivo, "Selecione o viveiro" é uma pergunta de resposta
 * única: a tela abria vazia esperando a pessoa escolher a única opção que
 * existe. Agora já abre com ele escolhido e os números na tela.
 *
 * Com dois ou mais NÃO escolhe nada, de propósito. Chutar o primeiro faria a
 * tela mostrar números de um viveiro que ninguém pediu, e esse é o tipo de
 * engano que passa despercebido — a pessoa lê o lucro do V1 achando que é o
 * do V3.
 */
function _simPreSelecionar(ativos, aoTrocar) {
  if (!ativos || ativos.length !== 1) return;
  const sel = document.getElementById("simVenda-viveiro");
  if (!sel) return;
  sel.value = String(ativos[0].i);
  try { aoTrocar(); } catch (e) { /* a tela abre mesmo se o cálculo falhar */ }
}

// Troca de viveiro: a biomassa digitada era do viveiro anterior, então volta
// para a estimativa do novo. Sem isso, escolher outro viveiro simularia com um
// número que não tem nada a ver com ele.
function _simVendaTrocouViveiro() {
  const sel = document.getElementById("simVenda-viveiro");
  const campo = document.getElementById("simVenda-campo-bio");
  const input = document.getElementById("simVenda-biomassa");
  const idx = sel ? sel.value : "";

  if (idx === "") {
    if (campo) campo.style.display = "none";
    _simVendaCalcular();
    return;
  }
  const dados = _simularDadosViveiro(viveiros[idx]);
  const estimada = dados && dados.biomassaAtual ? dados.biomassaAtual : 0;
  if (campo) campo.style.display = estimada > 0 ? "block" : "none";
  if (input) input.value = estimada > 0 ? formatarNumeroBR(estimada, 0) : "";
  _simVendaCalcular();
}

function _simVendaFormatarBio(input) {
  const n = parseDecimalBR(input.value);
  if (!isNaN(n) && n > 0) input.value = formatarNumeroBR(n, 0);
  _simVendaCalcular();
}

// Volta a biomassa para o valor que o app estimou.
function _simVendaUsarEstimada() {
  const sel = document.getElementById("simVenda-viveiro");
  const input = document.getElementById("simVenda-biomassa");
  if (!sel || sel.value === "" || !input) return;
  const dados = _simularDadosViveiro(viveiros[sel.value]);
  if (dados && dados.biomassaAtual) input.value = formatarNumeroBR(dados.biomassaAtual, 0);
  _simVendaCalcular();
}

function _simVendaCalcular() {
  const resultado = document.getElementById("simVenda-resultado");
  if (!resultado) return;
  const sel = document.getElementById("simVenda-viveiro");
  const idx = sel ? sel.value : "";
  if (idx === "") { resultado.innerHTML = ""; return; }

  const viveiro = viveiros[idx];
  const dados = _simularDadosViveiro(viveiro);
  if (!dados || !dados.biomassaAtual) {
    resultado.innerHTML = `<div class="sim-aviso">Ainda não dá pra estimar a biomassa deste viveiro. É preciso ter pelo menos uma <b>biometria</b> e <b>ração</b> lançada.</div>`;
    return;
  }

  // A biomassa a vender pode ter sido digitada pelo produtor. parseDecimalBR e
  // não parseFloat: "5.000" tem que virar 5000, e não 5.
  const estimada = dados.biomassaAtual;
  const digitada = parseDecimalBR(document.getElementById("simVenda-biomassa")?.value);
  const editada = !isNaN(digitada) && digitada > 0 && Math.abs(digitada - estimada) >= 1;
  const biomassaAtual = editada ? digitada : estimada;    // o que ainda está no viveiro (a vender)

  const nota = document.getElementById("simVenda-bio-nota");
  if (nota) {
    // Só reescreve quando o texto REALMENTE muda. Sem esta trava, tocar em
    // "usar o estimado" não funcionava: o toque tira o foco do campo, o onblur
    // redesenha a nota, o botão é destruído e recriado no meio do toque, e o
    // dedo levanta sobre um elemento que já não é o mesmo — o clique se perde.
    // dados.despKgTotal e não a const despKgTotal: ela só é declarada abaixo,
    // e uma const antes da declaração estoura (zona morta temporal).
    const jaDespescado = dados.despKgTotal || 0;
    const extra = jaDespescado > 0
      ? ` Os <b>${formatarNumeroBR(jaDespescado, 0)} kg</b> já despescados entram à parte, pelo preço real de venda.`
      : "";
    const estado = (editada ? "editada:" + Math.round(estimada) : "estimada") + "|" + Math.round(jaDespescado);
    if (nota.dataset.estado !== estado) {
      nota.dataset.estado = estado;
      nota.innerHTML = (editada
        ? `Simulando com um valor seu. O app estimou <b>${formatarNumeroBR(estimada, 0)} kg</b>.
           <button type="button" class="sim-voltar-est" onclick="_simVendaUsarEstimada()">usar o estimado</button>`
        : `Estimado pela última biometria${dados.pesoUltimaBio ? ` (peso médio ${formatarNumeroBR(dados.pesoUltimaBio, 1)} g)` : ""} e pela ração. <b>Pode mudar</b> para simular outro cenário.`
      ) + extra;
    }
  }
  const despKgTotal = dados.despKgTotal;                  // o que já foi despescado
  const biomassaTotal = biomassaAtual + despKgTotal;      // produção total (base do custo/kg e lucro/kg)
  const custosFuturos = _simVendaCustosFuturos();
  const custoTotal = dados.custoTotal + custosFuturos;
  const custoKg = biomassaTotal > 0 ? custoTotal / biomassaTotal : 0;
  // parseDecimalBR: o replace de vírgula na mão lia "1.234,50" como 1,234.
  const precoLido = parseDecimalBR(document.getElementById("simVenda-preco").value);
  const preco = isNaN(precoLido) || precoLido < 0 ? 0 : precoLido;

  if (preco <= 0) {
    resultado.innerHTML = `
      <div class="sim-cards">
        <div class="sim-card"><small>Custo total</small><strong>R$ ${formatarNumeroBR(custoTotal, 2)}</strong></div>
        <div class="sim-card"><small>Custo por kg</small><strong>R$ ${formatarNumeroBR(custoKg, 2)}</strong></div>
      </div>
      <div class="sim-hint">Digite o preço por kg acima para ver faturamento e lucro.</div>`;
    return;
  }

  // Receita das despescas JÁ VENDIDAS: usa o preço REAL de cada despesca.
  // Se alguma despesca não tiver preço salvo, cai no preço simulado (aproximação).
  let kgSemPreco = 0;
  const receitaDespesca = (viveiro.despescas || []).reduce((s, d) => {
    const kg = Number(d.quantidadeKg) || 0;
    const pk = Number(d.precoKg) || 0;
    if (kg <= 0) return s;
    if (pk > 0) return s + kg * pk;
    kgSemPreco += kg;
    return s + kg * preco;
  }, 0);

  const faturamento = biomassaAtual * preco + receitaDespesca;
  const lucro = faturamento - custoTotal;
  const lucroKg = biomassaTotal > 0 ? lucro / biomassaTotal : 0;
  const meses = dados.dias > 0 ? dados.dias / 30 : 1;
  const lucroMes = meses > 0 ? lucro / meses : lucro;
  const ok = lucro >= 0;

  const avisoSemPreco = kgSemPreco > 0
    ? `<div class="sim-hint" style="color:#92400e">⚠️ ${formatarNumeroBR(kgSemPreco, 0)} kg de despesca sem preço de venda salvo — usei o preço simulado como aproximação. Informe o preço na despesca para o cálculo exato.</div>`
    : "";

  resultado.innerHTML = `
    <div class="sim-cards">
      <div class="sim-card"><small>Faturamento</small><strong>R$ ${formatarNumeroBR(faturamento, 2)}</strong></div>
      <div class="sim-card"><small>Custo total</small><strong>R$ ${formatarNumeroBR(custoTotal, 2)}</strong></div>
      <div class="sim-card ${ok ? "sim-ok" : "sim-neg"}"><small>Lucro</small><strong>R$ ${formatarNumeroBR(lucro, 2)}</strong></div>
      <div class="sim-card"><small>Custo por kg</small><strong>R$ ${formatarNumeroBR(custoKg, 2)}</strong></div>
      <div class="sim-card ${ok ? "sim-ok" : "sim-neg"}"><small>Lucro por kg</small><strong>R$ ${formatarNumeroBR(lucroKg, 2)}</strong></div>
      <div class="sim-card ${ok ? "sim-ok" : "sim-neg"}"><small>Lucro por mês</small><strong>R$ ${formatarNumeroBR(lucroMes, 2)}</strong></div>
    </div>
    <div class="sim-hint">Faturamento = biomassa em pé × preço simulado + receita real das despescas já vendidas. Lucro/mês = lucro ÷ ${formatarNumeroBR(meses, 1)} ${meses >= 2 ? "meses" : "mês"}.${custosFuturos > 0 ? ` Inclui <b>R$ ${formatarNumeroBR(custosFuturos, 2)}</b> de custos futuros.` : ""}</div>
    ${avisoSemPreco}

    <button type="button" class="sim-sobr-btn${_simSobrAberto ? " aberto" : ""}" onclick="_simSobrToggle()">
      <svg viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>
      Simular por sobrevivência
      <span class="sim-sobr-chev">${_simSobrAberto ? "⌃" : "⌄"}</span>
    </button>
    ${_simSobrAberto ? _simSobrTabela(dados, preco, custoTotal, receitaDespesca, custosFuturos) : ""}`;
}

function _simSobrToggle() { _simSobrAberto = !_simSobrAberto; _simVendaCalcular(); }


// Guarda o que foi digitado numa semana SEM redesenhar os campos — redesenhar
// a cada tecla tiraria o foco e o teclado do celular fecharia sozinho.
function _simFutSetSemana(i, valor) {
  const n = parseDecimalBR(valor);
  _simFutRacao[i] = isNaN(n) || n < 0 ? 0 : n;
  _simFutEditado.add(i);
  // Atualiza só o "= X kg" ao lado, nunca o próprio campo: reescrever o input
  // enquanto se digita joga o cursor para o fim e trava o teclado do celular.
  const tot = document.getElementById(`simfut-tot-${i}`);
  if (tot) {
    const nd = Number(tot.dataset.dias) || 0;
    tot.textContent = formatarNumeroBR(_simFutRacao[i] * nd, 0) + " kg";
  }
  _simFutCalcular();
}

function _simFutToggleDomingo() {
  _simFutDomingo = !_simFutDomingo;
  _projDespRender();
}

// Peso-alvo e crescimento mudam o NÚMERO de semanas, então aí o painel inteiro
// é redesenhado (onchange, não oninput: só ao sair do campo).
function _simFutRedesenhar() { _projDespRender(); }

function _simFutCalcular() {
  const alvoRes = document.getElementById("simFut-resultado");
  if (alvoRes) alvoRes.innerHTML = _simFutResultadoHtml();
}

// Resultado da projeção: uma linha por faixa de sobrevivência, com a biomassa
// no peso-alvo, o FCA estimado do ciclo inteiro e o lucro.
// Só esta parte é redesenhada quando se digita — os campos de entrada ficam
// de pé, senão o foco se perderia a cada tecla.
function _simFutResultadoHtml() {
  const sel = document.getElementById("simVenda-viveiro");
  if (!sel || sel.value === "") return "";
  const viveiro = viveiros[sel.value];
  const dados = _simularDadosViveiro(viveiro);
  if (!dados) return "";

  const pop = dados.populacaoNum || 0;
  if (!(pop > 0)) return `<div class="sim-aviso" style="margin-top:12px">Informe o <b>total povoado</b> do viveiro para projetar a biomassa.</div>`;

  const alvo = parseDecimalBR(document.getElementById("simFut-alvo")?.value) || 15;
  const preco = parseDecimalBR(document.getElementById("simVenda-preco")?.value) || 0;
  if (!(preco > 0)) return `<div class="sim-aviso" style="margin-top:12px">Informe o <b>preço por kg</b> lá em cima para ver o lucro de cada cenário.</div>`;

  // Ração que ainda vai ser dada e o que ela custa.
  // _simFutRacao guarda kg por DIA de cada semana. Os dias de cada semana vêm
  // da MESMA função que desenhou os campos — se as duas contas divergissem, o
  // total do custo não bateria com a soma que a pessoa vê nos campos.
  const projCalc = _simFutProjecao(viveiro, alvo, _simFutGSem(viveiro));
  const semanasOferta = projCalc ? _simFutSemanasOferta(viveiro, projCalc.dataAlvo, _simFutDomingo) : [];
  const racaoFutura = _simFutRacao.reduce((s, v, i) => s + (Number(v) || 0) * ((semanasOferta[i] || {}).dias || 0), 0);
  // Se o select ainda não respondeu (primeiro desenho), cai no último tipo
  // usado no viveiro e, por fim, no primeiro cadastrado — nunca em custo zero
  // sem avisar, que faria o lucro parecer bem maior do que é.
  const tipoId = document.getElementById("simFut-tipo")?.value || "";
  const ultUsado = [...(viveiro.racoes || [])].reverse().find(r => r.tipoRacaoId);
  const tipo = tiposRacao.find(t => t.id === tipoId)
    || tiposRacao.find(t => ultUsado && t.id === ultUsado.tipoRacaoId)
    || tiposRacao[0];
  const custoKgRacao = tipo ? Number(tipo.custoPorKg) || 0 : 0;
  const custoRacaoFutura = racaoFutura * custoKgRacao;

  const extra = parseMoedaBR(document.getElementById("simFut-extra")?.value || "");
  const custoExtra = isNaN(extra) || extra < 0 ? 0 : extra;

  // Custos que acontecem NOS DOIS casos — despesca, técnico, gelo. Cobrá-los
  // só de quem espera fazia a comparação mentir: o valor aparecia inteiro como
  // desvantagem de esperar, quando vendendo hoje ele seria pago do mesmo jeito.
  const ambosLido = parseMoedaBR(document.getElementById("simFut-ambos")?.value || "");
  const custoAmbos = isNaN(ambosLido) || ambosLido < 0 ? 0 : ambosLido;

  const custoTotal = dados.custoTotal + custoRacaoFutura + custoExtra + custoAmbos;
  const custoHoje = dados.custoTotal + custoAmbos;

  // Ração já consumida no ciclo — base do FCA junto com a futura.
  const racaoJa = (viveiro.racoes || []).reduce((s, r) => s + (Number(r.racao) || 0), 0);
  const racaoTotal = racaoJa + racaoFutura;

  // Receita das despescas já feitas, pelo preço real de cada uma.
  const receitaDesp = (viveiro.despescas || []).reduce((s, d) => {
    const kg = Number(d.quantidadeKg) || 0;
    const pk = Number(d.precoKg) || 0;
    return s + kg * (pk > 0 ? pk : preco);
  }, 0);

  // Os mesmos padrões do painel (50–80): se divergirem, a tabela mostra uma
  // faixa diferente da que o seletor exibe.
  const de = Number(document.getElementById("simSobr-de")?.value) || 50;
  const ate = Number(document.getElementById("simSobr-ate")?.value) || 80;
  const ini = Math.min(de, ate), fim = Math.max(de, ate);

  // Mortalidade do período: incide sobre quem está VIVO hoje. 5% = 5 de cada
  // 100 que estão no viveiro não chegam na despesca.
  const comparar = _simFutModo === "comparativo";
  const mortLida = comparar ? parseDecimalBR(document.getElementById("simFut-mort")?.value) : 0;
  const mort = isNaN(mortLida) || mortLida < 0 ? 0 : Math.min(mortLida, 100);

  // Preço do camarão no peso-alvo. Camarão maior costuma valer mais por kg, e
  // usar um preço só nos dois cenários esconderia parte do ganho de esperar.
  // Em branco = mesmo preço de hoje.
  const preco2Lido = comparar ? parseDecimalBR(document.getElementById("simFut-preco2")?.value) : NaN;
  const precoAlvo = !isNaN(preco2Lido) && preco2Lido > 0 ? preco2Lido : preco;
  const sobrevive = 1 - mort / 100;

  // Peso de hoje: o cenário "vender agora", para comparar com o de esperar.
  const pesoHoje = projCalc ? projCalc.pesoHoje : 0;

  const linhas = [];
  const ganhos = [];   // alimenta o veredito acima da tabela
  for (let p = ini; p <= fim; p += 5) {
    const emPe = pop * (p / 100) - (dados.despQtd || 0);
    if (emPe <= 0) {
      linhas.push(comparar
        ? `<div class="sim-sobr-linha sim-sobr-na"><span class="ss-pct">${p}%</span><span class="ss-hoje">—</span><span class="ss-lucro">—</span><span class="ss-ganho">—</span></div>`
        : `<div class="sim-sobr-linha sim-sobr-na"><span class="ss-pct">${p}%</span><span class="ss-kg">—</span><span class="ss-fca">—</span><span class="ss-lucro ss-nota">abaixo do já despescado</span></div>`);
      continue;
    }

    // Esperar: os mesmos animais, menos a mortalidade do período, no peso-alvo.
    const emPeAlvo = emPe * sobrevive;
    const kg = emPeAlvo * alvo / 1000;
    const produzido = kg + (dados.despKgTotal || 0);
    const fca = produzido > 0 ? racaoTotal / produzido : 0;
    const lucro = kg * precoAlvo + receitaDesp - custoTotal;

    // Vender hoje: MESMA sobrevivência, peso de hoje, e sem os custos futuros
    // — quem vende agora não vai gastar a ração que ainda nem comprou.
    const kgHoje = emPe * pesoHoje / 1000;
    const lucroHoje = kgHoje * preco + receitaDesp - custoHoje;
    const ganho = lucro - lucroHoje;

    // Na comparação vão os DOIS lucros e a diferença: com um número só
    // ("Lucro R$") não dava para saber de qual cenário ele era.
    if (comparar) {
      ganhos.push(ganho);
      linhas.push(`
        <div class="sim-sobr-linha">
          <span class="ss-pct">${p}%</span>
          <span class="ss-hoje">${formatarNumeroBR(lucroHoje, 0)}</span>
          <span class="ss-lucro ${lucro >= 0 ? "ss-pos" : "ss-neg"}">${formatarNumeroBR(lucro, 0)}</span>
          <span class="ss-ganho ${ganho >= 0 ? "ss-pos" : "ss-neg"}">${ganho >= 0 ? "+" : "−"}${formatarNumeroBR(Math.abs(ganho), 0)}</span>
        </div>`);
    } else {
      linhas.push(`
        <div class="sim-sobr-linha">
          <span class="ss-pct">${p}%</span>
          <span class="ss-kg">${formatarNumeroBR(kg, 0)} kg</span>
          <span class="ss-fca ${fca > 0 && fca <= 1.5 ? "ss-pos" : fca <= 2 ? "" : "ss-neg"}">${fca > 0 ? formatarNumeroBR(fca, 2) : "—"}</span>
          <span class="ss-lucro ${lucro >= 0 ? "ss-pos" : "ss-neg"}">R$ ${formatarNumeroBR(lucro, 2)}</span>
        </div>`);
    }
  }

  // Veredito: a resposta da pergunta que a tela existe para responder.
  const todosPos = ganhos.length && ganhos.every(g => g > 0);
  const todosNeg = ganhos.length && ganhos.every(g => g < 0);
  const viraEm = (() => {
    for (let i = 0; i < ganhos.length; i++) if (ganhos[i] > 0) return ini + i * 5;
    return null;
  })();
  const veredito = !comparar || !ganhos.length ? "" : `
    <div class="simfut-veredito ${todosPos ? "bom" : todosNeg ? "ruim" : "misto"}">
      ${todosPos
        ? `<b>Esperar compensa</b> em toda a faixa — de +R$ ${formatarNumeroBR(Math.min(...ganhos), 0)} a +R$ ${formatarNumeroBR(Math.max(...ganhos), 0)}.`
        : todosNeg
          ? `<b>Vender hoje é melhor</b> em toda a faixa — esperar custaria de R$ ${formatarNumeroBR(Math.abs(Math.max(...ganhos)), 0)} a R$ ${formatarNumeroBR(Math.abs(Math.min(...ganhos)), 0)}.`
          : `<b>Esperar só compensa</b> se a sobrevivência ficar em ${viraEm}% ou mais. Abaixo disso, vale vender hoje.`}
    </div>`;

  return `
    <div class="simfut-sec">${comparar
      ? `Vender hoje (${formatarNumeroBR(pesoHoje, 1)} g · R$ ${formatarNumeroBR(preco, 2)}) ou esperar até ${formatarNumeroBR(alvo, 1)} g (R$ ${formatarNumeroBR(precoAlvo, 2)})?`
      : `Resultado no peso-alvo de ${formatarNumeroBR(alvo, 1)} g`}${_ajudaBtn("tabela")}</div>
    ${veredito}
    <div class="sim-sobr-tab${comparar ? " comparar" : ""}">
      ${comparar
        ? `<div class="sim-sobr-cab"><span class="ss-pct">Sobrev.</span><span class="ss-hoje">Vender hoje</span><span class="ss-lucro">Esperando</span><span class="ss-ganho">Diferença</span></div>`
        : `<div class="sim-sobr-cab"><span class="ss-pct">Sobrev.</span><span class="ss-kg">Biomassa</span><span class="ss-fca">FCA</span><span class="ss-lucro">Lucro</span></div>`}
      ${linhas.join("")}
    </div>
    <div class="sim-sobr-custo"><span>Custo já lançado</span><b>R$ ${formatarNumeroBR(dados.custoTotal, 2)}</b></div>
    <div class="sim-sobr-custo"><span>Ração futura (${formatarNumeroBR(racaoFutura, 0)} kg${custoKgRacao > 0 ? " × R$ " + formatarNumeroBR(custoKgRacao, 2) : ""})</span><b>+ R$ ${formatarNumeroBR(custoRacaoFutura, 2)}</b></div>
    ${racaoFutura > 0 && custoKgRacao <= 0 ? `<div class="sim-sobr-custo" style="color:#92400e"><span>⚠️ Ração sem preço cadastrado — o custo dela ficou de fora</span><b></b></div>` : ""}
    ${custoAmbos > 0 ? `<div class="sim-sobr-custo"><span>Custos da despesca (nos dois casos)</span><b>+ R$ ${formatarNumeroBR(custoAmbos, 2)}</b></div>` : ""}
    ${custoExtra > 0 ? `<div class="sim-sobr-custo"><span>${comparar ? "Custos só de esperar" : "Outros custos futuros"}</span><b>+ R$ ${formatarNumeroBR(custoExtra, 2)}</b></div>` : ""}
    <div class="sim-sobr-custo sim-sobr-custo-total"><span>Custo total${comparar ? " esperando" : ""}</span><b>R$ ${formatarNumeroBR(custoTotal, 2)}</b></div>
    ${comparar ? `<div class="sim-sobr-custo"><span>Custo se vender hoje</span><b>R$ ${formatarNumeroBR(custoHoje, 2)}</b></div>` : ""}
    ${_ajudaTxt("tabela", `${comparar ? `<b>vs hoje</b> = o que você ganha a mais (ou a menos) por esperar, na MESMA sobrevivência. Já desconta a ração futura, os custos só de esperar${mort > 0 ? `, os ${formatarNumeroBR(mort, 1)}% de mortalidade` : ""}${precoAlvo !== preco ? ` e a diferença de preço (R$ ${formatarNumeroBR(preco, 2)} hoje contra R$ ${formatarNumeroBR(precoAlvo, 2)} no peso-alvo)` : ""}. Os custos da despesca entram nos dois lados, então não mexem na diferença.<br>` : ""}
      <b>FCA</b> = ${formatarNumeroBR(racaoJa, 0)} kg já dados + ${formatarNumeroBR(racaoFutura, 0)} kg planejados, sobre a produção de cada cenário.`)}`;
}

function _simFutPainel(viveiro, dados) {
  const medido = _simFutCrescMedido(viveiro);
  const alvoAtual = parseDecimalBR(document.getElementById("simFut-alvo")?.value);
  const alvo = !isNaN(alvoAtual) && alvoAtual > 0 ? alvoAtual : 15;
  const gSem = _simFutGSem(viveiro);

  const proj = _simFutProjecao(viveiro, alvo, gSem);
  if (!proj) {
    return `<div class="sim-aviso">Para projetar é preciso ter pelo menos uma <b>biometria</b> lançada neste viveiro.</div>`;
  }

  // Tipos de ração para o custo do que ainda vai ser dado.
  const ultTipo = [...(viveiro.racoes || [])].reverse().find(r => r.tipoRacaoId);
  const tipoSel = document.getElementById("simFut-tipo")?.value
    ?? (ultTipo ? ultTipo.tipoRacaoId : (tiposRacao[0] && tiposRacao[0].id) || "");

  // O painel é redesenhado quando muda o peso-alvo ou o crescimento. Tudo que
  // já foi digitado precisa ser lido ANTES e devolvido nos campos novos —
  // senão custos, mortalidade, preços e faixa somem no meio do ajuste.
  const fDe  = Number(document.getElementById("simSobr-de")?.value)  || 50;
  const fAte = Number(document.getElementById("simSobr-ate")?.value) || 80;
  const _v = (id) => (document.getElementById(id)?.value || "").replace(/"/g, "&quot;");
  const vExtra  = _v("simFut-extra");
  const vAmbos  = _v("simFut-ambos");
  const vMort   = _v("simFut-mort");
  const vPreco2 = _v("simFut-preco2");

  const porDia = _simFutRacaoPorDia(viveiro);
  const padraoDia = Math.round(porDia);
  const semanasOferta = _simFutSemanasOferta(viveiro, proj.dataAlvo, _simFutDomingo);
  const totalDiasOferta = semanasOferta.reduce((a, w) => a + w.dias, 0);

  // O campo é a oferta DIÁRIA daquela semana — é assim que se planeja ração
  // ("essa semana vou dar 45, na outra 50"). O total da semana sai da conta.
  const campos = [];
  const _dm = (d) => `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
  semanasOferta.forEach((w, i) => {
    // Só sugere nas semanas que a pessoa ainda não mexeu: mudar o domingo ou
    // o peso-alvo não pode apagar o que ela já planejou à mão.
    if (!_simFutEditado.has(i) || _simFutRacao[i] === undefined) _simFutRacao[i] = padraoDia;
    const totalSem = (Number(_simFutRacao[i]) || 0) * w.dias;
    campos.push(`
      <div class="simfut-semana">
        <label>
          <span class="simfut-semana-nome">Semana ${i + 1}</span>
          <span class="simfut-semana-tot" id="simfut-tot-${i}" data-dias="${w.dias}">${formatarNumeroBR(totalSem, 0)} kg</span>
          <span class="simfut-semana-dias">${_dm(w.de)} a ${_dm(w.ate)} · ${w.dias} dia${w.dias === 1 ? "" : "s"}</span>
        </label>
        <div class="campo-input-unidade">
          <input type="text" inputmode="decimal" value="${formatarNumeroBR(_simFutRacao[i], 0)}"
                 oninput="_simFutSetSemana(${i}, this.value)">
          <span class="campo-unidade">kg/dia</span>
        </div>
      </div>`);
  });
  _simFutRacao.length = semanasOferta.length;

  return `
    <div class="simfut-bloco">
      ${_simFutModo === "comparativo" ? '<div class="cmp-etapa"><span>01</span><div><h4>Meta de crescimento</h4><p>Ajuste o peso e o ritmo esperado.</p></div></div>' : ""}
      <div class="simfut-linha2">
        <div class="campo-form" style="margin:0">
          <div class="campo-label"><label>Peso-alvo</label></div>
          <div class="campo-input-unidade">
            <input type="text" inputmode="decimal" id="simFut-alvo" value="${formatarNumeroBR(alvo, 1)}" onchange="_simFutRedesenhar()">
            <span class="campo-unidade">g</span>
          </div>
        </div>
        <div class="campo-form" style="margin:0">
          <div class="campo-label"><label>Crescimento</label></div>
          <div class="campo-input-unidade">
            <input type="text" inputmode="decimal" id="simFut-cresc" value="${formatarNumeroBR(gSem, 2)}" onchange="_simFutRedesenhar()">
            <span class="campo-unidade">g/sem</span>
          </div>
        </div>
      </div>
      <div class="simfut-nota">
        Peso hoje <b>${formatarNumeroBR(proj.pesoHoje, 2)} g</b>${_ajudaBtn("peso")}
      </div>
      ${_ajudaTxt("peso", `${medido ? `Crescimento medido pelas biometrias: <b>${formatarNumeroBR(medido, 2)} g/sem</b>. ` : ""}
        O peso de hoje é estimado: parte da última biometria (${formatarNumeroBR(proj.pesoUltBio, 2)} g, há ${proj.diasDesdeBio} dia${proj.diasDesdeBio === 1 ? "" : "s"}) e cresce no ritmo acima até hoje.`)}

      ${proj.diasFalta <= 0
        ? `<div class="sim-aviso" style="margin-top:10px">O camarão já estaria com ${formatarNumeroBR(proj.pesoHoje, 2)} g, no peso-alvo ou acima. Aumente o peso-alvo para projetar.</div>`
        : `
      <div class="simfut-resumo">
        <div><small>Faltam</small><b>${proj.diasFalta} dias</b></div>
        <div><small>Semanas</small><b>${semanasOferta.length}</b></div>
        <div><small>Despesca em</small><b>${formatarData(proj.dataAlvo)}</b></div>
      </div>

      ${_simFutModo === "comparativo" ? '<div class="cmp-etapa"><span>02</span><div><h4>Plano de alimentação</h4><p>Defina a oferta diária de cada semana.</p></div></div>' : ""}
      <div class="simfut-sec">Ração planejada por semana${_ajudaBtn("racao")}</div>
      ${_ajudaTxt("racao", porDia > 0
        ? `Hoje você dá cerca de <b>${formatarNumeroBR(porDia, 0)} kg</b> por dia de oferta, e é esse o valor sugerido.
           Digite a oferta diária de cada semana — os dias de cada uma vêm do calendário até ${formatarData(proj.dataAlvo)}, somando <b>${totalDiasOferta}</b> dias de oferta.
           A chave do domingo muda esses dias.`
        : `Sem ração lançada ainda para sugerir um valor. Digite a oferta diária de cada semana.`)}
      <button type="button" class="simfut-domingo${_simFutDomingo ? " ligado" : ""}" role="switch" aria-checked="${_simFutDomingo}" onclick="_simFutToggleDomingo()">
        <span class="simfut-switch"><span></span></span>
        <span class="simfut-domingo-txt">
          <b>Ofertar no domingo</b>
          <small>${_simFutDomingo ? "7 dias por semana" : "6 dias por semana — folga no domingo"}</small>
        </span>
      </button>

      <div class="simfut-semanas">${campos.join("")}</div>

      ${tiposRacao.length ? `
      <div class="campo-form" style="margin-top:10px">
        <div class="campo-label"><label>Ração usada (para o custo)</label></div>
        <select id="simFut-tipo" onchange="_simFutCalcular()">
          ${tiposRacao.map(t => `<option value="${t.id}"${t.id === tipoSel ? " selected" : ""}>${_esc(t.nome)} — R$ ${formatarNumeroBR(t.custoPorKg, 2)}/kg</option>`).join("")}
        </select>
      </div>` : `<div class="sim-aviso" style="margin-top:10px">Cadastre um <b>tipo de ração</b> com preço para o custo da ração futura entrar na conta.</div>`}

      ${_simFutModo === "comparativo" ? `
      <div class="cmp-etapa"><span>03</span><div><h4>Preços e custos</h4><p>Compare os dois cenários com seus valores.</p></div></div>
      <div class="simfut-linha2" style="margin-top:10px">
        <div class="campo-form" style="margin:0">
          <div class="campo-label"><label>Custos da despesca</label>${_ajudaBtn("custos")}</div>
          <input type="text" inputmode="decimal" id="simFut-ambos" value="${vAmbos}" placeholder="Ex.: 2.500,00" oninput="_simFutCalcular()">
        </div>
        <div class="campo-form" style="margin:0">
          <div class="campo-label"><label>Custos só de esperar</label></div>
          <input type="text" inputmode="decimal" id="simFut-extra" value="${vExtra}" placeholder="Ex.: 1.200,00" oninput="_simFutCalcular()">
        </div>
      </div>
      ${_ajudaTxt("custos", `<b>Custos da despesca</b> são os que você paga nos DOIS casos — despesca, técnico, gelo. Entram nos dois lados, então não pesam a favor nem contra esperar.<br>
        <b>Custos só de esperar</b> são os que só existem se você segurar o camarão. A ração futura já é contada à parte.`)}
      <div class="simfut-linha2" style="margin-top:10px">
        <div class="campo-form" style="margin:0">
          <div class="campo-label"><label>Preço hoje</label>${_ajudaBtn("preco")}</div>
          <div class="campo-input-unidade">
            <input type="text" inputmode="decimal" id="simVenda-preco" value="${_v("simVenda-preco")}" placeholder="Ex.: 23,00" oninput="_simFutCalcular()">
            <span class="campo-unidade">R$/kg</span>
          </div>
        </div>
        <div class="campo-form" style="margin:0">
          <div class="campo-label"><label>Preço no peso-alvo</label></div>
          <div class="campo-input-unidade">
            <input type="text" inputmode="decimal" id="simFut-preco2" value="${vPreco2}" placeholder="igual a hoje" oninput="_simFutCalcular()">
            <span class="campo-unidade">R$/kg</span>
          </div>
        </div>
      </div>
      ${_ajudaTxt("preco", `O <b>preço no peso-alvo</b> costuma ser maior, porque camarão graúdo vale mais por kg. Em branco, usa o mesmo preço de hoje.`)}

      <div class="simfut-linha2" style="margin-top:10px">
        <div class="campo-form" style="margin:0">
          <div class="campo-label"><label>Mortalidade até lá</label>${_ajudaBtn("mort")}</div>
          <div class="campo-input-unidade">
            <input type="text" inputmode="decimal" id="simFut-mort" value="${vMort}" placeholder="0" oninput="_simFutCalcular()">
            <span class="campo-unidade">%</span>
          </div>
        </div>
        <div class="campo-form simfut-faixa-inline" style="margin:0">
          <div class="campo-label"><label>Sobrevivência</label></div>
          <div class="simfut-faixa2">
            <select id="simSobr-de" onchange="_simFutCalcular()">${_simFaixaOpcoes(fDe)}</select>
            <span>a</span>
            <select id="simSobr-ate" onchange="_simFutCalcular()">${_simFaixaOpcoes(fAte)}</select>
          </div>
        </div>
      </div>
      ${_ajudaTxt("mort", `A <b>mortalidade</b> vale sobre os camarões vivos hoje: 5% quer dizer que 5 de cada 100 que estão no viveiro não chegam na despesca.`)}`
      : `
      <div class="simfut-linha2" style="margin-top:10px">
        <div class="campo-form" style="margin:0">
          <div class="campo-label"><label>Outros custos futuros</label></div>
          <input type="text" inputmode="decimal" id="simFut-extra" value="${vExtra}" placeholder="Ex.: 1.200,00" oninput="_simFutCalcular()">
        </div>
        <div class="campo-form simfut-faixa-inline" style="margin:0">
          <div class="campo-label"><label>Sobrevivência</label></div>
          <div class="simfut-faixa2">
            <select id="simSobr-de" onchange="_simFutCalcular()">${_simFaixaOpcoes(fDe)}</select>
            <span>a</span>
            <select id="simSobr-ate" onchange="_simFutCalcular()">${_simFaixaOpcoes(fAte)}</select>
          </div>
        </div>
      </div>`}

      ${_simFutModo === "comparativo" ? '<div class="cmp-etapa"><span>04</span><div><h4>Resultado da comparação</h4><p>Estimativas conforme os dados informados. Valores em R$.</p></div></div>' : ""}
      <div id="simFut-resultado" aria-live="polite"></div>`}
    </div>`;
}
function _simSobrFaixa() { _simVendaCalcular(); }

// Tabela "e se a sobrevivência for X%": para cada faixa, quantos animais ficam
// em pé, quanto isso dá em kg no peso médio de hoje, e qual seria o lucro.
// Os já despescados contam como sobreviventes (saíram vivos) e a receita deles
// é a real, não revalorizada — por isso entram como parcela fixa.
function _simSobrTabela(dados, preco, custoTotal, receitaDespesca, custosFuturos) {
  const pop = dados.populacaoNum || 0;
  const peso = dados.pesoUltimaBio || 0;
  if (!(pop > 0) || !(peso > 0)) {
    return `<div class="sim-aviso">Para simular por sobrevivência é preciso ter o <b>total povoado</b> e pelo menos uma <b>biometria</b>.</div>`;
  }
  if (!(preco > 0)) {
    return `<div class="sim-aviso">Informe o <b>preço por kg</b> acima para ver o lucro de cada sobrevivência.</div>`;
  }

  const de  = Number(document.getElementById("simSobr-de")?.value)  || 50;
  const ate = Number(document.getElementById("simSobr-ate")?.value) || 90;
  const ini = Math.min(de, ate), fim = Math.max(de, ate);

  const opcoes = [];
  for (let p = 20; p <= 100; p += 5) opcoes.push(p);
  const sel = (id, val, rot) => `
    <label class="sim-sobr-sel">${rot}
      <select id="${id}" onchange="_simSobrFaixa()">
        ${opcoes.map(p => `<option value="${p}"${p === val ? " selected" : ""}>${p}%</option>`).join("")}
      </select>
    </label>`;

  const linhas = [];
  for (let p = ini; p <= fim; p += 5) {
    const vivos = pop * (p / 100);
    const emPe = vivos - (dados.despQtd || 0);     // já despescados saíram vivos
    if (emPe <= 0) {
      linhas.push(`<div class="sim-sobr-linha sim-sobr-na"><span class="ss-pct">${p}%</span><span class="ss-kg">—</span><span class="ss-lucro">abaixo do já despescado</span></div>`);
      continue;
    }
    const kg = emPe * peso / 1000;
    const lucro = kg * preco + receitaDespesca - custoTotal;
    linhas.push(`
      <div class="sim-sobr-linha">
        <span class="ss-pct">${p}%</span>
        <span class="ss-kg">${formatarNumeroBR(kg, 0)} kg</span>
        <span class="ss-lucro ${lucro >= 0 ? "ss-pos" : "ss-neg"}">R$ ${formatarNumeroBR(lucro, 2)}</span>
      </div>`);
  }

  return `
    <div class="sim-sobr-bloco">
      <div class="sim-sobr-faixa">
        ${sel("simSobr-de", de, "De")}
        ${sel("simSobr-ate", ate, "até")}
      </div>
      <div class="sim-sobr-tab sem-fca">
        <div class="sim-sobr-cab"><span class="ss-pct">Sobrev.</span><span class="ss-kg">Biomassa</span><span class="ss-lucro">Lucro</span></div>
        ${linhas.join("")}
      </div>
      <div class="sim-sobr-custo">
        <span>Custo lançado</span><b>R$ ${formatarNumeroBR(custoTotal - (custosFuturos || 0), 2)}</b>
      </div>
      ${custosFuturos > 0 ? `
      <div class="sim-sobr-custo">
        <span>Custos futuros</span><b>+ R$ ${formatarNumeroBR(custosFuturos, 2)}</b>
      </div>` : ""}
      <div class="sim-sobr-custo sim-sobr-custo-total">
        <span>Custo total</span><b>R$ ${formatarNumeroBR(custoTotal, 2)}</b>
      </div>
    </div>`;
}

// ═══ CUSTOS FIXOS MENSAIS — TELA E CRUD ════════════════════════════════════════

function abrirCustosFixos() {
  esconderMenu();
  const area = document.getElementById("area-gestao");

  const hoje = _hojeLocal();
  const totalMensal = _custoFixoMensalTotal();
  const nViveirosAtivos = _viveirosAtivosNaData(hoje, hoje);
  const custoDiaPorViveiro = nViveirosAtivos > 0 ? _custoFixoDiaTotalNaData(hoje) / nViveirosAtivos : 0;

  const cards = custosFixos.length === 0
    ? `<p class="sobrevivencia-texto" style="margin:18px 0">Nenhum custo fixo cadastrado ainda.<br><small>Cadastre mão de obra, energia e outros custos mensais para rateá-los automaticamente entre os viveiros.</small></p>`
    : custosFixos.map((c, i) => {
        // Só a data no subtítulo (o nome já diz o que é; a categoria fica na
        // edição). Antes vinha "Mão de obra · desde… até…" e, espremido entre o
        // valor e os botões, quebrava palavra por palavra.
        const meta = [
          c.dataInicio ? "desde " + formatarData(c.dataInicio) : "",
          c.dataFim ? "até " + formatarData(c.dataFim) : (c.ativo ? "" : "inativo"),
        ].filter(Boolean).join(" · ");
        return `
        <div class="cf-card${c.ativo ? "" : " cf-card-off"}">
          <div class="cf-card-top">
            <div class="cf-card-ico"><svg viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg></div>
            <div class="cf-card-info">
              <span class="cf-card-nome">${_esc(c.nome)}</span>
              ${meta ? `<span class="cf-card-cat">${meta}</span>` : ""}
            </div>
            <div class="cf-card-valor">R$ ${formatarNumeroBR(c.valorMensal, 2)}<small>/mês</small></div>
          </div>
          <div class="cf-card-acoes">
            <button class="cf-btn-acao" title="${c.ativo ? "Desativar" : "Ativar"}" onclick="toggleCustoFixo(${i}, this)">
              ${c.ativo
                ? `<svg viewBox="0 0 24 24"><path d="M18.36 6.64a9 9 0 1 1-12.73 0"/><line x1="12" y1="2" x2="12" y2="12"/></svg>`
                : `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M8 12h8"/></svg>`}
            </button>
            <button class="cf-btn-acao" title="Editar" onclick="abrirFormCustoFixo(${i})"><svg viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg></button>
            <button class="cf-btn-acao cf-btn-excluir" title="Excluir" onclick="confirmarExcluirCustoFixo(${i})"><svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg></button>
          </div>
          <div id="cf-conf-${i}" class="cf-confirmar" style="display:none">
            <span>Excluir este custo fixo?</span>
            <button class="confirmar-boleto-btn-cancelar" onclick="document.getElementById('cf-conf-${i}').style.display='none'">Cancelar</button>
            <button class="confirmar-boleto-btn-excluir" onclick="excluirCustoFixo(${i}, this)">Excluir</button>
          </div>
        </div>`;
      }).join("");

  area.innerHTML = `
    <div class="fin-topo-acoes">
      <h3 class="titulo-secao" style="margin:0">Custos fixos mensais</h3>
      <button class="fin-novo-btn" onclick="abrirFormCustoFixo()">+ Novo custo</button>
    </div>
    <div class="cfg-wrap">
      <div class="cf-explica">
        <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>
        <span>Estes custos são <strong>rateados por dia</strong> entre os viveiros ativos (em preparação ou em cultivo) e entram automaticamente no custo de cada ciclo.</span>
      </div>
      <div class="cf-resumo">
        <div class="cf-resumo-card">
          <small>Total mensal</small>
          <strong>R$ ${formatarNumeroBR(totalMensal, 2)}</strong>
        </div>
        <div class="cf-resumo-card">
          <small>Viveiros ativos hoje</small>
          <strong>${nViveirosAtivos}</strong>
        </div>
        <div class="cf-resumo-card">
          <small>Rateio por viveiro/dia</small>
          <strong>R$ ${formatarNumeroBR(custoDiaPorViveiro, 2)}</strong>
        </div>
      </div>
      <div class="cf-lista">${cards}</div>
      <button class="botao-voltar-form" style="margin-top:14px" onclick="abrirMenuCusto()">Voltar</button>
    </div>
  `;
}

function abrirFormCustoFixo(index) {
  esconderMenu();
  const editando = index !== undefined && index !== null;
  const c = editando ? custosFixos[index] : null;
  const area = document.getElementById("area-gestao");
  // Para um custo novo, o padrão de "válido a partir de" é o início do cultivo
  // ativo mais antigo (cobre os cultivos em andamento).
  const _iniAtivos = viveiros.map(v => v.dataPreparacao || v.dataPovoamento).filter(Boolean).sort();
  const _hojeYmd = _hojeLocal();
  const _defaultInicio = _iniAtivos.length ? _iniAtivos[0] : _hojeYmd;
  const cats = [
    ["mao_de_obra", "Mão de obra"],
    ["energia", "Energia"],
    ["aluguel", "Aluguel"],
    ["agua", "Água"],
    ["manutencao", "Manutenção"],
    ["outro", "Outro"],
  ];
  area.innerHTML = `
    <h3 class="titulo-secao">${editando ? "Editar custo fixo" : "Novo custo fixo"}</h3>
    <div class="cfg-wrap">
      ${editando ? "" : `<p class="rc-print-dica" style="margin:2px 0 12px">Custo que se repete todo mês (ex: energia, funcionário). É rateado por dia entre os viveiros ativos.</p>`}
      <div class="campo-form">
        <div class="campo-label"><svg class="campo-icone" viewBox="0 0 24 24"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/></svg><label>Nome</label></div>
        <input type="text" id="cfNome" placeholder="Ex: Funcionário, Conta de luz…" value="${editando ? (c.nome || "").replace(/"/g, "&quot;") : ""}">
      </div>
      <div class="campo-form">
        <div class="campo-label"><svg class="campo-icone" viewBox="0 0 24 24"><path d="M4 4h16v16H4z"/><path d="M4 9h16M9 4v16"/></svg><label>Categoria</label></div>
        <select id="cfCategoria">
          ${cats.map(([v, l]) => `<option value="${v}" ${editando && c.categoria === v ? "selected" : ""}>${l}</option>`).join("")}
        </select>
      </div>
      <div class="campo-form">
        <div class="campo-label"><svg class="campo-icone" viewBox="0 0 24 24"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg><label>Valor mensal (R$)</label></div>
        <input type="text" inputmode="decimal" id="cfValor" placeholder="Ex: 1.500,00" value="${editando && c.valorMensal ? formatarNumeroBR(c.valorMensal, 2) : ""}" onblur="formatarMoedaBlur(this)">
      </div>
      <div class="campo-form">
        <div class="campo-label"><svg class="campo-icone" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg><label>Válido a partir de</label></div>
        <input type="date" id="cfDataInicio" value="${editando ? (c.dataInicio || "") : _defaultInicio}">
      </div>
      <p class="rc-print-dica" style="margin:2px 0 10px">O custo é rateado a partir dessa data. Já vem com o início do cultivo mais antigo para cobrir os viveiros em andamento — ajuste se quiser.</p>
      <div id="msg-cf-erro" style="display:none;color:#ef4444;font-size:13px;margin:4px 0 8px;text-align:center;font-weight:500"></div>
      <button class="botao-salvar" onclick="salvarCustoFixo(${editando ? index : "null"})">
        <svg viewBox="0 0 24 24" style="width:18px;height:18px;stroke:white;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>
        Salvar
      </button>
      <button class="botao-voltar-form" style="margin-top:10px" onclick="abrirCustosFixos()">Voltar</button>
    </div>
  `;
}

// Pergunta a partir de QUE DIA o novo valor passa a valer. Uma data cobre todos
// os casos: hoje (reajuste), uma data passada (reajuste retroativo) ou o próprio
// início do custo (corrigir um valor digitado errado). Devolve "AAAA-MM-DD" ou
// null se cancelar.
function _perguntarVigenciaCustoFixo(c, valorNovo) {
  return new Promise((resolve) => {
    const rs = (v) => "R$ " + formatarNumeroBR(Number(v) || 0, 2);
    const hoje = _hojeLocal();
    const inicio = c.dataInicio || "";
    const fundo = document.createElement("div");
    fundo.className = "cf-vig-fundo";
    fundo.innerHTML = `
      <div class="cf-vig-caixa">
        <h4>A partir de quando vale?</h4>
        <p class="cf-vig-sub">${_esc(c.nome)}: de <b>${rs(c.valorMensal)}</b> para <b>${rs(valorNovo)}</b></p>
        <input type="date" id="cfVigData" class="cf-vig-data" value="${hoje}">
        <div class="cf-vig-atalhos">
          <button type="button" class="cf-vig-chip" data-data="${hoje}">Hoje</button>
          ${inicio && inicio < hoje ? `<button type="button" class="cf-vig-chip" data-data="${inicio}">Desde o início (${formatarData(inicio)})</button>` : ""}
        </div>
        <p class="cf-vig-nota">Os dias anteriores a essa data continuam com ${rs(c.valorMensal)}.</p>
        <button class="botao-salvar cf-vig-ok" type="button">Confirmar</button>
        <button class="cf-vig-cancelar" type="button">Cancelar</button>
      </div>`;
    const campo = () => fundo.querySelector("#cfVigData");
    const nota = () => fundo.querySelector(".cf-vig-nota");
    const atualizarNota = () => {
      const d = campo().value;
      nota().textContent = (!d || (inicio && d <= inicio))
        ? `Refaz todo o período com ${rs(valorNovo)}.`
        : `Os dias anteriores a ${formatarData(d)} continuam com ${rs(c.valorMensal)}.`;
    };
    const fechar = (v) => { fundo.remove(); resolve(v); };
    fundo.addEventListener("click", (e) => {
      if (e.target === fundo) return fechar(null);
      const chip = e.target.closest(".cf-vig-chip");
      if (chip) { campo().value = chip.dataset.data; atualizarNota(); return; }
      if (e.target.closest(".cf-vig-cancelar")) return fechar(null);
      if (e.target.closest(".cf-vig-ok")) {
        const d = campo().value;
        if (!d) return; // sem data não dá para decidir
        return fechar(d);
      }
    });
    fundo.addEventListener("change", (e) => { if (e.target.id === "cfVigData") atualizarNota(); });
    document.body.appendChild(fundo);
    atualizarNota();
  });
}

async function salvarCustoFixo(index) {
  if (_bloqueioEdicao()) return;
  const botao = document.querySelector(".botao-salvar");
  if (botao?.disabled) return; // trava contra duplo toque
  const editando = index !== null && index !== undefined;
  const nome = (document.getElementById("cfNome").value || "").trim();
  const categoria = document.getElementById("cfCategoria").value;
  const valorMensal = parseMoedaBR(document.getElementById("cfValor").value || "0");
  const dataInicio = document.getElementById("cfDataInicio").value || null;
  const erro = document.getElementById("msg-cf-erro");
  const mostrarErro = (m) => { if (erro) { erro.textContent = m; erro.style.display = "block"; } };
  if (erro) erro.style.display = "none";

  if (!nome) { mostrarErro("Informe o nome do custo."); return; }
  if (!valorMensal || valorMensal <= 0) { mostrarErro("Informe um valor mensal válido."); return; }

  const restaurar = _travarBotao(botao, "Salvando...");
  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurar(); return; }

  if (editando) {
    const c = custosFixos[index];
    const mudouValor = Number(c.valorMensal) !== Number(valorMensal);
    // Mudar o valor tem dois sentidos diferentes: um reajuste (o passado ficou
    // como estava) ou a correção de um valor digitado errado (refaz tudo). Só o
    // usuário sabe qual é, então perguntamos — mas apenas quando o valor mudou.
    const desde = mudouValor ? await _perguntarVigenciaCustoFixo(c, valorMensal) : null;
    if (mudouValor && desde === null) { restaurar(); return; } // cancelou

    // Data escolhida DEPOIS do início do custo = o valor mudou no meio do
    // caminho: fecha o período atual na véspera e abre outro. Data igual ou
    // anterior ao início = o valor sempre foi esse (correção), então basta
    // atualizar o registro.
    const dividir = mudouValor && c.dataInicio && desde > c.dataInicio;

    if (dividir) {
      const vespera = _maAddDias(desde, -1);
      // Reajuste ATÔMICO: fechar o segmento antigo (data_fim = véspera) e abrir o
      // novo acontecem na MESMA transação. Antes eram dois passos soltos: se o
      // segundo falhava, o antigo ficava fechado e o novo não entrava — o custo
      // sumia do rateio (auditoria). Fallback pro jeito antigo se a função ainda
      // não existir no banco.
      const { data: novoId, error: eRpc } = await supabaseClient.rpc("reajustar_custo_fixo", {
        p_id_antigo: c.id, p_data_fim: vespera,
        p_nome: nome, p_categoria: categoria, p_valor: valorMensal, p_data_inicio: desde,
      });
      const _ausente = !!eRpc && (eRpc.code === "PGRST202" ||
        /reajustar_custo_fixo|could not find the function/i.test(eRpc.message || ""));
      if (!eRpc) {
        c.dataFim = vespera;
        custosFixos.push({ id: novoId, nome, categoria, valorMensal, dataInicio: desde, dataFim: null, ativo: true });
        _toastSucesso(`Novo valor vale a partir de ${formatarData(desde)}.`);
      } else if (!_ausente) {
        console.log(eRpc); mostrarErro("Erro ao salvar: " + eRpc.message); restaurar(); return;
      } else {
        const { error: e1 } = await supabaseClient.from("custos_fixos")
          .update({ data_fim: vespera }).eq("id", c.id).eq("user_id", usuario.id);
        if (e1) { console.log(e1); mostrarErro("Erro ao salvar: " + e1.message); restaurar(); return; }
        const { data: novoReg, error: e2 } = await supabaseClient.from("custos_fixos")
          .insert([{ user_id: usuario.id, nome, categoria, valor_mensal: valorMensal, data_inicio: desde, ativo: true }])
          .select();
        if (e2 || !novoReg || !novoReg.length) { console.log(e2); mostrarErro("Erro ao salvar: " + (e2?.message || "tente novamente.")); restaurar(); return; }
        c.dataFim = vespera;
        custosFixos.push({ id: novoReg[0].id, nome, categoria, valorMensal, dataInicio: desde, dataFim: null, ativo: true });
        _toastSucesso(`Novo valor vale a partir de ${formatarData(desde)}.`);
      }
    } else {
      const { error } = await supabaseClient.from("custos_fixos")
        .update({ nome, categoria, valor_mensal: valorMensal, data_inicio: dataInicio })
        .eq("id", c.id).eq("user_id", usuario.id);
      if (error) { console.log(error); mostrarErro("Erro ao salvar: " + error.message); restaurar(); return; }
      c.nome = nome; c.categoria = categoria; c.valorMensal = valorMensal; c.dataInicio = dataInicio;
      _toastSucesso("Custo fixo atualizado.");
    }
  } else {
    const { data, error } = await supabaseClient.from("custos_fixos")
      .insert([{ user_id: usuario.id, nome, categoria, valor_mensal: valorMensal, data_inicio: dataInicio, ativo: true }])
      .select();
    if (error) { console.log(error); mostrarErro("Erro ao salvar (rode o SQL da tabela custos_fixos): " + error.message); restaurar(); return; }
    custosFixos.push({ id: data[0].id, nome, categoria, valorMensal, dataInicio, ativo: true });
    _toastSucesso("Custo fixo cadastrado.");
  }
  abrirCustosFixos();
}

// Divide um valor em partes iguais entre N. Devolve null se faltar dado.
// Funcao pura -> tem teste.
function _ratearIgual(valorTotal, n) {
  return (valorTotal > 0 && n > 0) ? valorTotal / n : null;
}

async function toggleCustoFixo(index, botao) {
  if (_bloqueioEdicao()) return; // ativar/desativar muda o rateio de todos os custos
  // Duplo toque aqui apagava a data de início original: o 1º toque reativava
  // (data_inicio = hoje) e o 2º já encerrava — a vigência antiga sumia de vez.
  if (botao?.disabled) return;
  const c = custosFixos[index];
  const restaurar = _travarBotao(botao, "…");
  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurar(); return; }
  const hoje = _hojeLocal();
  const ativando = !c.ativo;

  if (ativando) {
    // Reativar ABRE UM NOVO SEGMENTO a partir de hoje e mantém o período
    // anterior fechado no histórico. Antes, reativar sobrescrevia data_inicio
    // com hoje na MESMA linha — e os dias em que o custo esteve ativo antes de
    // ser desativado sumiam do rateio (auditoria). É um único INSERT (atômico):
    // se falhar, nada muda e o segmento antigo continua como estava.
    const { data: novo, error } = await supabaseClient.from("custos_fixos")
      .insert([{ user_id: usuario.id, nome: c.nome, categoria: c.categoria, valor_mensal: c.valorMensal, data_inicio: hoje, ativo: true }])
      .select();
    if (error || !novo || !novo.length) { console.log(error); restaurar(); _toastErro("Erro ao reativar."); return; }
    custosFixos.push({ id: novo[0].id, nome: c.nome, categoria: c.categoria, valorMensal: c.valorMensal, dataInicio: hoje, dataFim: null, ativo: true });
    _toastSucesso(`Reaberto a partir de ${formatarData(hoje)} — o período anterior fica no histórico.`);
  } else {
    // Desativar encerra HOJE em vez de apagar o passado: os meses já trabalhados
    // continuam contando no rateio, dentro da janela [início..hoje].
    const { error } = await supabaseClient.from("custos_fixos")
      .update({ ativo: false, data_fim: hoje }).eq("id", c.id).eq("user_id", usuario.id);
    if (error) { console.log(error); restaurar(); _toastErro("Erro ao desativar."); return; }
    c.ativo = false; c.dataFim = hoje;
    _toastSucesso(`Encerrado em ${formatarData(hoje)} — os meses anteriores continuam contando.`);
  }
  abrirCustosFixos();
}

function confirmarExcluirCustoFixo(index) {
  const el = document.getElementById("cf-conf-" + index);
  if (el) el.style.display = el.style.display === "none" ? "flex" : "none";
}

async function excluirCustoFixo(index, botao) {
  if (_bloqueioEdicao()) return;
  if (botao?.disabled) return;
  const restaurar = _travarBotao(botao, "Excluindo...");
  const c = custosFixos[index];
  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurar(); return; }
  const { error } = await supabaseClient.from("custos_fixos")
    .delete().eq("id", c.id).eq("user_id", usuario.id);
  if (error) { console.log(error); restaurar(); _toastErro("Erro ao excluir."); return; }
  custosFixos.splice(index, 1);
  _toastSucesso("Custo fixo excluído.");
  abrirCustosFixos();
}

// ═══ ENERGIA — RATEIO POR PERÍODO DE LEITURA ═══════════════════════════════════
// A conta de luz chega DEPOIS do consumo e não é proporcional a dias: viveiro
// com oito aeradores gasta muito mais que um com dois. Por isso aqui o app
// apenas SUGERE uma divisão e o produtor ajusta cada valor na mão.
//
// O ponto delicado é o ciclo. A conta de 01 a 30/08 pode pegar um ciclo que já
// encerrou no dia 20. Como o relatório de ciclo soma os custos ao vivo pelo
// ciclo_id, basta lançar cada fatia com o ciclo a que ela pertence — e o custo
// cai no ciclo certo, mesmo que ele já esteja fechado.

let _energiaSegs = [];

// Fatias (viveiro × ciclo) que existiram dentro do período de leitura.
function _energiaSegmentos(iniYmd, fimYmd) {
  const hoje = _hojeLocal();
  const segs = [];
  const recorte = (de, ate) => {
    const d = de > iniYmd ? de : iniYmd;
    const a = (ate && ate < fimYmd) ? ate : fimYmd;
    return d <= a ? { de: d, ate: a } : null;
  };

  viveiros.forEach((v, idx) => {
    // Viveiro fora do plano é somente leitura — não recebe lançamento.
    if (_viveiroForaDoLimite(idx)) return;

    // Ciclo em andamento. Vale até HOJE: data futura não conta.
    const iniAtual = v.dataPreparacao || v.dataPovoamento;
    if (iniAtual) {
      // Um ciclo encerra e a preparação do seguinte começa no MESMO dia. Sem
      // este ajuste o dia do encerramento apareceria em duas fatias.
      let de = iniAtual;
      (v.ciclosFinalizados || []).forEach((cf) => {
        if (cf.dataEncerramento && cf.dataEncerramento >= de) de = _maAddDias(cf.dataEncerramento, 1);
      });
      const r = recorte(de, hoje);
      if (r) segs.push({ viveiroIndex: idx, nome: v.nome, cicloId: v.cicloId || null, encerrado: false, de: r.de, ate: r.ate });
    }

    // Ciclos já encerrados que alcançam o período
    (v.ciclosFinalizados || []).forEach((cf) => {
      const ci = cf.dataPreparacao || cf.dataPovoamento;
      if (!ci || !cf.dataEncerramento) return;
      const r = recorte(ci, cf.dataEncerramento);
      if (r) segs.push({ viveiroIndex: idx, nome: v.nome, cicloId: cf.cicloId || null, encerrado: true, de: r.de, ate: r.ate });
    });
  });

  segs.forEach((s) => {
    s.dias = Math.round((_parseDataLocal(s.ate) - _parseDataLocal(s.de)) / 86400000) + 1;
    s.valor = 0;
  });
  segs.sort((a, b) => a.viveiroIndex - b.viveiroIndex || a.de.localeCompare(b.de));
  return segs;
}

function abrirEnergia() {
  esconderMenu();
  _energiaSegs = [];
  const area = document.getElementById("area-gestao");
  // Padrão: mês passado — é o período que a conta que acabou de chegar cobre.
  const d = new Date();
  const iniPadrao = _dataLocalISO(new Date(d.getFullYear(), d.getMonth() - 1, 1));
  const fimPadrao = _dataLocalISO(new Date(d.getFullYear(), d.getMonth(), 0));

  area.innerHTML = `
    <h3 class="titulo-secao">Energia</h3>
    <div class="cfg-wrap">
      <p class="cfg-secao-desc">Lance a conta de luz pelo <b>período da leitura</b>, não pelo dia em que ela chegou.
      O app sugere uma divisão pelos dias que cada viveiro rodou, e você ajusta conforme o gasto real de cada um.
      Fatia de ciclo já encerrado entra no custo daquele ciclo, não no novo.</p>

      <div class="en-form">
        <div class="campo-form">
          <div class="campo-label"><label>Valor da conta</label></div>
          <div class="campo-input-unidade">
            <input type="text" inputmode="decimal" id="enValor" placeholder="Ex: 1.240,00" onblur="formatarMoedaBlur(this)">
            <span class="campo-unidade">R$</span>
          </div>
        </div>
        <div class="en-datas">
          <div class="campo-form">
            <div class="campo-label"><label>Leitura de</label></div>
            <input type="date" id="enIni" value="${iniPadrao}">
          </div>
          <div class="campo-form">
            <div class="campo-label"><label>Leitura até</label></div>
            <input type="date" id="enFim" value="${fimPadrao}">
          </div>
        </div>
        <div class="campo-form">
          <div class="campo-label"><label>Descrição (opcional)</label></div>
          <input type="text" id="enDesc" placeholder="Ex: Energia — conta de agosto">
        </div>
        <div id="msg-energia" class="en-erro" style="display:none"></div>
        <button class="botao-salvar" onclick="_energiaCalcular()">Calcular rateio</button>
      </div>

      <div id="en-rateio"></div>

      <button class="botao-voltar-form" style="margin-top:12px" onclick="abrirMenuCusto()">Voltar</button>
    </div>
  `;
}

function _energiaErro(msg) {
  const e = document.getElementById("msg-energia");
  if (!e) return;
  if (!msg) { e.style.display = "none"; return; }
  e.textContent = msg;
  e.style.display = "block";
}

function _energiaCalcular() {
  _energiaErro("");
  const box = document.getElementById("en-rateio");
  const ini = document.getElementById("enIni").value;
  const fim = document.getElementById("enFim").value;
  const valor = parseMoedaBR(document.getElementById("enValor").value);

  if (box) box.innerHTML = "";
  if (isNaN(valor) || valor <= 0) { _energiaErro("Informe o valor da conta."); return; }
  if (!ini || !fim) { _energiaErro("Informe as duas datas da leitura."); return; }
  if (ini > fim) { _energiaErro("A data inicial da leitura é depois da final."); return; }

  _energiaSegs = _energiaSegmentos(ini, fim);
  if (!_energiaSegs.length) {
    if (box) box.innerHTML = `<div class="en-vazio">Nenhum viveiro estava em preparação ou cultivo entre ${formatarData(ini)} e ${formatarData(fim)}. Confira as datas da leitura.</div>`;
    return;
  }
  _energiaDistribuir("dias");
}

// Espalha o valor da conta pelas fatias. "dias" = proporcional aos dias que
// cada uma rodou; "igual" = mesmo valor para todas.
function _energiaDistribuir(modo) {
  if (!_energiaSegs.length) return;
  const valor = parseMoedaBR(document.getElementById("enValor").value) || 0;
  const totalDias = _energiaSegs.reduce((s, x) => s + x.dias, 0);
  const n = _energiaSegs.length;

  _energiaSegs.forEach((s) => {
    if (modo === "zerar") { s.valor = 0; return; }
    const bruto = modo === "igual" ? valor / n : (totalDias > 0 ? (valor * s.dias) / totalDias : 0);
    s.valor = Math.round(bruto * 100) / 100;
  });

  // Os centavos que sobram do arredondamento vão para a maior fatia, senão a
  // soma nunca fecha exatamente com o valor da conta.
  if (modo !== "zerar") {
    const soma = _energiaSegs.reduce((s, x) => s + x.valor, 0);
    const resto = Math.round((valor - soma) * 100) / 100;
    if (resto !== 0) {
      const maior = _energiaSegs.reduce((a, b) => (b.valor > a.valor ? b : a), _energiaSegs[0]);
      maior.valor = Math.round((maior.valor + resto) * 100) / 100;
    }
  }
  _energiaRenderRateio();
}

function _energiaSetValor(i, txt) {
  if (!_energiaSegs[i]) return;
  const v = parseMoedaBR(txt);
  _energiaSegs[i].valor = isNaN(v) || v < 0 ? 0 : v;
  _energiaAtualizarTotal();
}

// Ao terminar de editar (ou zerar) UM viveiro, o que falta para fechar a conta
// escorre automaticamente para os OUTROS — assim o total continua batendo. Com
// 2 viveiros, mexer num ajusta o outro na hora. Com 3+, o restante é dividido
// entre os demais na proporção do que já tinham (ou pelos dias, se estavam zerados).
function _energiaRebalancear(iEditado) {
  if (!_energiaSegs[iEditado] || _energiaSegs.length < 2) return;
  const conta = parseMoedaBR(document.getElementById("enValor").value) || 0;
  const fixo = Number(_energiaSegs[iEditado].valor) || 0;
  const outros = _energiaSegs.map((s, i) => ({ s, i })).filter(x => x.i !== iEditado);

  // Editou um valor >= a conta inteira: os outros zeram (o "Distribuído" avisa
  // se passou). Deixamos honesto em vez de forçar.
  if (fixo >= conta) { outros.forEach(x => { x.s.valor = 0; }); _energiaRenderRateio(); return; }

  const restante = Math.round((conta - fixo) * 100) / 100;
  const somaOutros = outros.reduce((a, x) => a + (Number(x.s.valor) || 0), 0);
  const totalDiasOutros = outros.reduce((a, x) => a + (x.s.dias || 0), 0);
  outros.forEach(x => {
    let frac;
    if (somaOutros > 0) frac = (Number(x.s.valor) || 0) / somaOutros;
    else if (totalDiasOutros > 0) frac = (x.s.dias || 0) / totalDiasOutros;
    else frac = 1 / outros.length;
    x.s.valor = Math.round(restante * frac * 100) / 100;
  });

  // Centavos do arredondamento vão para o maior dos OUTROS, pra somar exato
  // (o viveiro que você acabou de editar fica com o valor que você digitou).
  const somaFinal = _energiaSegs.reduce((a, s) => a + (Number(s.valor) || 0), 0);
  const resto = Math.round((conta - somaFinal) * 100) / 100;
  if (resto !== 0) {
    const maior = outros.reduce((a, b) => (b.s.valor > a.s.valor ? b : a), outros[0]);
    maior.s.valor = Math.round((maior.s.valor + resto) * 100) / 100;
  }
  _energiaRenderRateio();
}

function _energiaAtualizarTotal() {
  const el = document.getElementById("en-total");
  if (!el) return;
  const conta = parseMoedaBR(document.getElementById("enValor").value) || 0;
  const soma = _energiaSegs.reduce((s, x) => s + (Number(x.valor) || 0), 0);
  const dif = Math.round((conta - soma) * 100) / 100;
  const rs = (v) => "R$ " + formatarNumeroBR(v, 2);

  if (Math.abs(dif) < 0.005) {
    el.className = "en-total ok";
    el.innerHTML = `<span>Distribuído <b>${rs(soma)}</b></span><small>bate certinho com a conta ✓</small>`;
  } else if (dif > 0) {
    el.className = "en-total falta";
    el.innerHTML = `<span>Distribuído <b>${rs(soma)}</b> de ${rs(conta)}</span><small>${rs(dif)} ficam de fora do custo do cultivo</small>`;
  } else {
    el.className = "en-total passou";
    el.innerHTML = `<span>Distribuído <b>${rs(soma)}</b> de ${rs(conta)}</span><small>passou ${rs(-dif)} do valor da conta</small>`;
  }
}

function _energiaRenderRateio() {
  const box = document.getElementById("en-rateio");
  if (!box) return;

  // Quantas fatias cada viveiro tem: com mais de uma, mostramos as datas para
  // ficar claro qual pedaço é de qual ciclo.
  const fatias = {};
  _energiaSegs.forEach((s) => { fatias[s.viveiroIndex] = (fatias[s.viveiroIndex] || 0) + 1; });

  box.innerHTML = `
    <div class="en-sec-tit">Rateio entre os viveiros</div>
    <p class="en-dica">Sugestão pelos dias que cada um rodou no período. <b>Ajuste na mão</b> conforme o gasto real — aeradores, bombas, tamanho do viveiro. Ao mexer (ou zerar) um viveiro, os outros se ajustam sozinhos para fechar a conta.</p>
    <div class="en-atalhos">
      <button class="en-atalho" onclick="_energiaDistribuir('dias')">Sugerir por dias</button>
      <button class="en-atalho" onclick="_energiaDistribuir('igual')">Dividir igual</button>
      <button class="en-atalho" onclick="_energiaDistribuir('zerar')">Zerar</button>
    </div>
    <div class="en-lista">
      ${_energiaSegs.map((s, i) => `
        <div class="en-item${s.encerrado ? " en-encerrado" : ""}">
          <div class="en-item-info">
            <span class="en-item-nome">${abreviarViveiro(s.nome)}${s.encerrado ? ` <span class="en-badge">ciclo encerrado</span>` : ""}</span>
            <span class="en-item-sub">${s.dias} dia${s.dias === 1 ? "" : "s"}${fatias[s.viveiroIndex] > 1 ? ` · ${formatarData(s.de)} a ${formatarData(s.ate)}` : ""}</span>
          </div>
          <div class="en-item-val">
            <span class="en-item-rs">R$</span>
            <input type="text" inputmode="decimal" id="en-v-${i}" value="${formatarNumeroBR(s.valor, 2)}"
                   oninput="_energiaSetValor(${i}, this.value)" onblur="formatarMoedaBlur(this); _energiaSetValor(${i}, this.value); _energiaRebalancear(${i})">
          </div>
        </div>`).join("")}
    </div>
    <div class="en-total" id="en-total"></div>
    <button class="botao-salvar" style="margin-top:12px" onclick="salvarEnergia(this)">
      <svg viewBox="0 0 24 24" style="width:18px;height:18px;stroke:white;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>
      Lançar energia
    </button>
  `;
  _energiaAtualizarTotal();
}

async function salvarEnergia(botao) {
  if (_bloqueioEdicao()) return;
  if (botao?.disabled) return; // evita duplo toque: lançaria a conta duas vezes
  _energiaErro("");

  const ini = document.getElementById("enIni").value;
  const fim = document.getElementById("enFim").value;
  const conta = parseMoedaBR(document.getElementById("enValor").value) || 0;
  const desc = (document.getElementById("enDesc").value || "").trim() || "Energia";

  const lancar = _energiaSegs.filter((s) => (Number(s.valor) || 0) > 0);
  if (!lancar.length) { _energiaErro("Nenhum valor para lançar — todos os viveiros estão zerados."); return; }

  const soma = lancar.reduce((s, x) => s + x.valor, 0);
  if (soma - conta > 0.005) {
    _energiaErro(`O rateio soma R$ ${formatarNumeroBR(soma, 2)}, mais que a conta de R$ ${formatarNumeroBR(conta, 2)}. Ajuste antes de lançar.`);
    return;
  }

  const restaurar = _travarBotao(botao, "Lançando...");
  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurar(); return; }

  const observacao = `Energia · leitura ${formatarData(ini)} a ${formatarData(fim)}`;
  const linhas = lancar.map((s) => ({
    user_id: usuario.id,
    viveiro_id: viveiros[s.viveiroIndex].id,
    tipo: "outro",
    nome_produto: desc,
    valor: s.valor,
    // Categoria FIXA "Energia": o relatório financeiro agrupa os custos do tipo
    // "outro" pela categoria, então uma descrição diferente a cada mês criaria
    // um grupo novo todo mês. Já o histórico do viveiro agrupa por nome, e ali
    // ver "conta de julho" separada de "conta de agosto" ajuda.
    categoria: "Energia",
    // Último dia da fatia: está dentro do período da leitura E dentro do ciclo,
    // inclusive quando o ciclo é o que já foi encerrado.
    data: s.ate,
    ciclo_id: s.cicloId,
    observacao,
  }));

  const { data: salvos, error } = await supabaseClient.from("custos").insert(linhas).select();
  if (error) { restaurar(); _energiaErro("Erro ao lançar: " + error.message); return; }
  if (!salvos || salvos.length !== linhas.length) {
    restaurar();
    _energiaErro("O banco não confirmou todos os lançamentos. Confira o histórico de custos antes de repetir.");
    return;
  }

  // Espelha na memória: os relatórios já mostram sem precisar reabrir o app.
  salvos.forEach((row) => {
    const v = viveiros.find((x) => x.id === row.viveiro_id);
    if (!v) return;
    if (!v.custos) v.custos = [];
    v.custos.push({
      id: row.id, tipo: "outro", produtoId: null, nomeProduto: row.nome_produto,
      quantidadeG: null, valor: Number(row.valor), categoria: row.categoria,
      data: row.data, observacao: row.observacao, cicloId: row.ciclo_id || null,
    });
  });

  const sobra = Math.round((conta - soma) * 100) / 100;
  _toastSucesso(`Energia lançada em ${lancar.length} ${lancar.length === 1 ? "viveiro" : "viveiros"} — R$ ${formatarNumeroBR(soma, 2)}.`);
  if (sobra > 0.005) {
    setTimeout(() => _toastErro(`R$ ${formatarNumeroBR(sobra, 2)} não foram rateados e ficaram fora do custo do cultivo.`), 3600);
  }
  _energiaSegs = [];
  abrirMenuCusto();
}

function abrirBoletos(filtro) {
  if (filtro) _boletosFiltro = filtro;
  esconderMenu();
  const area = document.getElementById("area-gestao");

  const todos = boletos.map((b, i) => ({ b, i, st: _statusBoleto(b.dataCompra, b.prazoDias) }));
  const naoPagos = todos.filter(x => !x.b.pago);
  // Total A PAGAR = o que ainda falta (já abate os pagamentos parciais)
  const valorTotal = naoPagos.reduce((s, x) => s + _boletoRestante(x.b), 0);
  const qtdVencendo = naoPagos.filter(x => x.st.tipo === "proximo" || x.st.tipo === "hoje").length;
  const qtdVencidos = naoPagos.filter(x => x.st.tipo === "vencido").length;

  let filtrados;
  if (_boletosFiltro === "vencendo") filtrados = naoPagos.filter(x => x.st.tipo === "proximo" || x.st.tipo === "hoje");
  else if (_boletosFiltro === "vencidos") filtrados = naoPagos.filter(x => x.st.tipo === "vencido");
  else if (_boletosFiltro === "pagos") filtrados = todos.filter(x => x.b.pago);
  // Aba principal = o que ainda falta pagar, do mais urgente ao menos.
  // O cabeçalho já dizia "a pagar" e o total já ignorava os quitados: só a
  // lista é que ainda os trazia no fim, misturando o que exige ação com o que
  // já foi resolvido. Boleto pago aparece na aba "Pagos".
  else filtrados = [...naoPagos].sort((x, y) => x.st.diff - y.st.diff);

  // Lista de fornecedores para o seletor
  const fornecedores = [...new Set(boletos.map(b => (b.fornecedor || "").trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR"));
  // Se o fornecedor selecionado não existe mais, limpa o filtro
  if (_boletosFornecedor && !fornecedores.includes(_boletosFornecedor)) _boletosFornecedor = "";
  // Filtro por fornecedor (opcional)
  if (_boletosFornecedor) filtrados = filtrados.filter(x => (x.b.fornecedor || "").trim() === _boletosFornecedor);

  // Filtro por MÊS DE PAGAMENTO — só na aba "Pagos". Sem isto, com o tempo a
  // lista de pagos vira uma coluna infinita. Os meses vêm dos próprios boletos
  // pagos (data de quitação), do mais recente ao mais antigo.
  let mesesPagos = [];
  if (_boletosFiltro === "pagos") {
    mesesPagos = [...new Set(todos.filter(x => x.b.pago && x.b.dataPagamento).map(x => x.b.dataPagamento.slice(0, 7)))].sort().reverse();
    if (_boletosMesPago && !mesesPagos.includes(_boletosMesPago)) _boletosMesPago = "";
    if (_boletosMesPago) filtrados = filtrados.filter(x => (x.b.dataPagamento || "").slice(0, 7) === _boletosMesPago);
  }

  const qtdPagos = todos.filter(x => x.b.pago).length;
  // Nos boletos pagos, mostra o total pago; nos demais, o que ainda falta pagar
  const totalFiltrado = _boletosFiltro === "pagos"
    ? filtrados.reduce((s, x) => s + (x.b.valorPago || x.b.valor || 0), 0)
    : filtrados.reduce((s, x) => s + (x.b.pago ? 0 : _boletoRestante(x.b)), 0);
  const labelFiltro = { todos: "a pagar", vencendo: "vencendo", vencidos: "vencidos", pagos: "pagos" }[_boletosFiltro] || "a pagar";

  const rows = filtrados.map(({ b, i, st }) => {
    const [ano, mes, dia] = b.dataCompra.split("-").map(Number);
    const vencDate = new Date(ano, mes - 1, dia);
    vencDate.setDate(vencDate.getDate() + b.prazoDias);
    const vencFmt = vencDate.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
    const _rs = v => "R$ " + Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const rest = _boletoRestante(b);
    const parcial = !b.pago && (b.valorPago || 0) > 0 && b.valor;
    // Badges independentes: situação FINANCEIRA (aberto/parcial/pago) + PRAZO
    const finCls = b.pago ? "pago" : (parcial ? "parcial" : "aberto");
    const finLabel = b.pago ? "✓ Pago" : (parcial ? "Parcial" : "Aberto");
    // Valor em destaque = saldo restante (ou valor pago, se quitado)
    const saldoVal = b.pago ? (b.valorPago || b.valor || 0) : rest;
    const saldoLbl = b.pago ? "valor pago" : "restante";
    return `
      <div class="bt-card${b.pago ? " bt-card-pago" : ""}"
           data-busca="${_attr((b.nome + " " + (b.fornecedor || "")).toLowerCase())}"
           data-pago="${b.pago ? 1 : 0}" data-rest="${rest}" data-vpago="${b.valorPago || 0}" data-valor="${b.valor || 0}">
        <div class="bt-card-main" onclick="verDetalhesBoleto(${i})">
          <div class="bt-card-head">
            <span class="bt-card-nome">${_esc(b.nome)}</span>
            <div class="bt-badges">
              <span class="bt-badge bt-badge-fin-${finCls}">${finLabel}</span>
              ${b.pago ? "" : `<span class="bt-badge bt-badge-${st.tipo}">${st.label}</span>`}
            </div>
          </div>
          ${(() => {
            // "AGROMAR" em cima e "AGROMAR" embaixo era o caso comum: quem
            // cadastra costuma pôr o fornecedor como nome do boleto. Repetir
            // a palavra não informa, só ocupa linha.
            const f = (b.fornecedor || "").trim();
            const mesmo = f.toLowerCase() === String(b.nome || "").trim().toLowerCase();
            return (f && !mesmo) ? `<div class="bt-card-forn">${_esc(f)}</div>` : "";
          })()}
          ${b.valor ? `<div class="bt-card-saldo${b.pago ? " quit" : ""}"><b>${_rs(saldoVal)}</b><small>${saldoLbl}</small></div>` : ""}
          ${parcial ? `<div class="bt-card-aux">Valor original: ${_rs(b.valor)} · Pago: ${_rs(b.valorPago || 0)}</div>` : ""}
          <div class="bt-card-foot">
            <span class="bt-card-venc">Vence ${vencFmt}</span>
            <span class="bt-card-verdet" aria-hidden="true">›</span>
          </div>
        </div>
        <div class="bt-menu-wrap" onclick="event.stopPropagation()">
          <button class="bt-menu-btn" onclick="_toggleMenuBoleto(${i})">⋮</button>
          <div id="bt-menu-${i}" class="bt-menu-drop" style="display:none">
            ${b.pago
              ? `<button onclick="_toggleMenuBoleto(${i});desmarcarBoletoPago(${i}, false, this)">↩️ Desfazer pagamento</button>`
              : `<button onclick="_toggleMenuBoleto(${i});marcarBoletoPago(${i}, false, this)">✅ Marcar como pago</button>`}
            <button onclick="_toggleMenuBoleto(${i});abrirFormBoleto(${i})">✏️ Editar</button>
            <button class="bt-menu-excluir" onclick="_toggleMenuBoleto(${i});_mostrarConfirmarExcluir(${i})">🗑️ Excluir</button>
          </div>
        </div>
        <div id="bt-conf-${i}" class="bt-confirmar-inline" style="display:none">
          <span>Excluir este boleto?</span>
          <button class="confirmar-boleto-btn-cancelar" onclick="document.getElementById('bt-conf-${i}').style.display='none'">Cancelar</button>
          <button class="confirmar-boleto-btn-excluir" onclick="excluirBoleto(${i}, this)">Excluir</button>
        </div>
      </div>
    `;
  }).join("");

  area.innerHTML = `
    <div class="fin-topo-acoes bt-topo">
      <h3 class="titulo-secao" style="margin:0">Boletos</h3>
      <div class="bt-topo-btns">
        <button class="fin-novo-btn fin-novo-btn-sec" onclick="imprimirBoletos()"><svg viewBox="0 0 24 24" style="width:15px;height:15px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;vertical-align:-2px;margin-right:5px"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>Imprimir</button>
        <button class="fin-novo-btn" onclick="abrirFormBoleto()">+ Novo boleto</button>
      </div>
    </div>
    <div class="cfg-wrap">
      <!-- Os quatro números SÃO as abas. Antes eram duas filas dizendo a mesma
           coisa: quatro cartões (Ativos, Vencendo, Vencidos, Pagos) e, logo
           abaixo, quatro abas com os mesmos nomes. Os cartões mostravam a
           contagem e não faziam nada; as abas filtravam e não mostravam nada.
           Juntos, cada um faz as duas coisas e some uma fila da tela. -->
      <div class="bt-chips">
        <button class="bt-chip${_boletosFiltro === "todos" ? " ativa" : ""}" onclick="abrirBoletos('todos')">
          <div class="bt-chip-val">${naoPagos.length}</div>
          <div class="bt-chip-lbl">A pagar</div>
          <div class="bt-chip-sub">R$ ${formatarNumeroBR(valorTotal, 2)}</div>
        </button>
        <button class="bt-chip bt-chip-warn${_boletosFiltro === "vencendo" ? " ativa" : ""}" onclick="abrirBoletos('vencendo')">
          <div class="bt-chip-val">${qtdVencendo}</div>
          <div class="bt-chip-lbl">Vencendo</div>
        </button>
        <button class="bt-chip bt-chip-danger${_boletosFiltro === "vencidos" ? " ativa" : ""}" onclick="abrirBoletos('vencidos')">
          <div class="bt-chip-val">${qtdVencidos}</div>
          <div class="bt-chip-lbl">Vencidos</div>
        </button>
        <button class="bt-chip bt-chip-ok${_boletosFiltro === "pagos" ? " ativa" : ""}" onclick="abrirBoletos('pagos')">
          <div class="bt-chip-val">${qtdPagos}</div>
          <div class="bt-chip-lbl">Pagos</div>
        </button>
      </div>
      <div class="bt-busca">
        <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
        <input type="text" value="${_attr(_boletosBusca)}" placeholder="Buscar por nome ou fornecedor..." oninput="_filtrarBoletosBusca(this.value)">
      </div>
      ${fornecedores.length ? `<div class="bt-forn-filtro">
        <svg viewBox="0 0 24 24"><path d="M22 3H2l8 9.46V19l4 2v-8.54L22 3z"/></svg>
        <select onchange="_setBoletoFornecedor(this.value)">
          <option value="">Todos os fornecedores</option>
          ${fornecedores.map(f => `<option value="${_attr(f)}"${_boletosFornecedor === f ? " selected" : ""}>${_esc(f)}</option>`).join("")}
        </select>
      </div>` : ""}
      ${_boletosFiltro === "pagos" && mesesPagos.length ? `<div class="bt-forn-filtro">
        <svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
        <select onchange="_setBoletoMesPago(this.value)">
          <option value="">Todos os meses</option>
          ${mesesPagos.map(m => `<option value="${m}"${_boletosMesPago === m ? " selected" : ""}>${_rotuloMes(m)}</option>`).join("")}
        </select>
      </div>` : ""}
      <div class="bt-lista">
        ${filtrados.length ? rows : `<div class="bt-empty">${
          _boletosFiltro !== "todos" ? "Nenhum boleto nessa categoria."
          : (_boletosFornecedor ? `Nenhum boleto em aberto de ${_esc(_boletosFornecedor)}.`
            : (boletos.length ? "Nenhum boleto em aberto — está tudo pago." : "Nenhum boleto cadastrado."))
        }</div>`}
        <p id="bt-busca-vazio" class="bt-empty" style="display:none">Nenhum boleto encontrado.</p>
      </div>
      ${filtrados.length ? `<div class="bt-total-bar">
        <span>Total ${labelFiltro} <small id="bt-total-qtd">(${filtrados.length} boleto${filtrados.length > 1 ? "s" : ""})</small></span>
        <strong id="bt-total-val">R$ ${formatarNumeroBR(totalFiltrado, 2)}</strong>
      </div>` : ""}
      <button class="botao-voltar-form" style="margin-top:6px" onclick="abrirMenuFinanceiro()">Voltar</button>
    </div>
  `;

  // Fecha menus ao clicar fora
  _filtrarBoletosBusca(_boletosBusca);
  document.addEventListener("click", _fecharMenusBoleto, { once: true });
}

function _filtrarBoletosBusca(termo) {
  _boletosBusca = termo || "";
  const t = (termo || "").trim().toLowerCase();
  let vis = 0, total = 0;
  const ehPagos = _boletosFiltro === "pagos";
  document.querySelectorAll(".bt-lista .bt-card").forEach(el => {
    const ok = !t || (el.dataset.busca || "").includes(t);
    el.style.display = ok ? "" : "none";
    if (!ok) return;
    vis++;
    // Recalcula o total só com os cards VISÍVEIS (coerência busca × total)
    const pago = el.dataset.pago === "1";
    if (ehPagos) total += Number(el.dataset.vpago) || Number(el.dataset.valor) || 0;
    else if (!pago) total += Number(el.dataset.rest) || 0;
  });
  const vazio = document.getElementById("bt-busca-vazio");
  if (vazio) vazio.style.display = vis === 0 ? "block" : "none";
  const qtdEl = document.getElementById("bt-total-qtd");
  const valEl = document.getElementById("bt-total-val");
  if (qtdEl) qtdEl.textContent = `(${vis} boleto${vis === 1 ? "" : "s"})`;
  if (valEl) valEl.textContent = "R$ " + formatarNumeroBR(total, 2);
}

function _toggleMenuBoleto(index) {
  const menu = document.getElementById(`bt-menu-${index}`);
  if (!menu) return;
  const aberto = menu.style.display !== "none";
  document.querySelectorAll(".bt-menu-drop").forEach(el => el.style.display = "none");
  if (!aberto) menu.style.display = "block";
}

function _setBoletoFornecedor(f) {
  _boletosFornecedor = f || "";
  abrirBoletos();
}

// "2026-09" -> "Setembro/2026" (rótulo do mês de pagamento no filtro de pagos).
function _rotuloMes(ym) {
  const [a, m] = String(ym).split("-").map(Number);
  const meses = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
  return `${meses[m - 1] || "?"}/${a}`;
}

function _setBoletoMesPago(v) {
  _boletosMesPago = v || "";
  abrirBoletos();
}

// Impressão SEM abrir janela nova. No app instalado (PWA), window.open abre uma
// tela sem barra de navegação e PRENDE o usuário (não tem como voltar, só
// fechando o app). Aqui a impressão roda num iframe OCULTO dentro do próprio
// app: abre o diálogo de impressão/salvar-PDF e, ao fechar, a pessoa continua
// exatamente onde estava.
// Impressão SEM iframe e SEM janela nova.
//
// O caminho antigo escrevia o relatório num iframe escondido e chamava
// print() nele. O Safari do iPhone parou de aceitar isso numa atualização:
// não imprime, não avisa, não faz nada. E window.open num app instalado abre
// uma tela sem barra de navegação que PRENDE o usuário.
//
// Então agora imprime-se a PRÓPRIA página: o relatório é injetado num
// container, o CSS dele é reescrito para valer só ali dentro, e no modo
// impressão todo o resto do app é escondido. Quem imprime é o documento
// principal, que é o que todo navegador sabe fazer.
const _PRINT_ID = "wa-area-impressao";
const _PRINT_CSS_ID = "wa-css-impressao";

// Reescreve o CSS do relatório para valer só dentro do container. Usa o
// parser do próprio navegador (CSSOM) em vez de recortar texto na mão: o CSS
// tem @media, vírgulas e pseudo-seletores que quebram qualquer gambiarra de
// string.
function _escoparCssImpressao(cssTexto, escopo) {
  const st = document.createElement("style");
  st.textContent = cssTexto;
  document.head.appendChild(st);

  const prefixa = (sel) => String(sel || "").split(",").map(x => {
    x = x.trim();
    if (!x) return "";
    // "body" e "html" no relatório passam a significar o próprio container.
    if (x === "body" || x === "html") return escopo;
    return escopo + " " + x;
  }).filter(Boolean).join(", ");

  const regras = [];
  try {
    for (const r of st.sheet.cssRules) {
      if (r.selectorText) {
        regras.push(prefixa(r.selectorText) + "{" + r.style.cssText + "}");
      } else if (r.cssRules) {            // @media
        const dentro = [];
        for (const sub of r.cssRules) {
          if (sub.selectorText) dentro.push(prefixa(sub.selectorText) + "{" + sub.style.cssText + "}");
        }
        if (dentro.length) regras.push("@media " + (r.conditionText || "print") + "{" + dentro.join("") + "}");
      }
    }
  } catch (e) {
    console.log("CSS da impressão:", e);
  }
  st.remove();
  return regras.join("\n");
}

function _limparImpressao() {
  const a = document.getElementById(_PRINT_ID);
  const c = document.getElementById(_PRINT_CSS_ID);
  if (a) a.remove();
  if (c) c.remove();
}

function _imprimirDoc(html) {
  // Instalado na tela de início: imprimir daqui não funciona no iPhone, então
  // o relatório vai para o Safari.
  if (_appInstalado()) { _imprimirNoNavegador(html); return; }

  _limparImpressao();   // sobra de uma impressão anterior não pode vazar

  const estilos = [...String(html).matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map(m => m[1]).join("\n");
  const mBody = String(html).match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  const corpo = mBody ? mBody[1] : String(html);

  const area = document.createElement("div");
  area.id = _PRINT_ID;
  area.innerHTML = corpo;

  const css = document.createElement("style");
  css.id = _PRINT_CSS_ID;
  css.textContent = `
    #${_PRINT_ID} { display: none; }
    @media print {
      /* Esconde o app inteiro e deixa só o relatório. */
      body > * { display: none !important; }
      body > #${_PRINT_ID} { display: block !important; }
      html, body { background: #fff !important; margin: 0 !important; padding: 0 !important; height: auto !important; overflow: visible !important; }
      #${_PRINT_ID} { color: #000; }
      @page { margin: 10mm; }
    }
    ${_escoparCssImpressao(estilos, "#" + _PRINT_ID)}
  `;

  document.head.appendChild(css);
  document.body.appendChild(area);

  // Limpa depois que o diálogo fecha. onafterprint não dispara em todo
  // navegador, então o tempo é a rede de segurança.
  const limpar = () => { window.removeEventListener("afterprint", limpar); setTimeout(_limparImpressao, 300); };
  window.addEventListener("afterprint", limpar);
  setTimeout(_limparImpressao, 60000);

  setTimeout(() => {
    try { window.print(); }
    catch (e) { console.log("Impressão:", e); _toastErro("Não consegui abrir a impressão neste aparelho."); _limparImpressao(); }
  }, 120);
}

// O app está rodando INSTALADO na tela de início?
// No iPhone esse modo não tem a barra de compartilhar, e é dela que sai a
// impressão: window.print() simplesmente não faz nada ali. Confirmado em
// teste — o mesmo relatório imprime pelo Safari e não imprime pelo ícone.
function _appInstalado() {
  try {
    return window.navigator.standalone === true ||
           (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches);
  } catch (e) { return false; }
}

// Manda o relatório para o Safari, onde a impressão funciona. O conteúdo vai
// no # da URL: é o único canal possível, porque o app instalado e o Safari
// não compartilham login nem armazenamento no iPhone.
function _imprimirNoNavegador(html) {
  // Enxuga antes de virar URL: o HTML gerado tem muita indentação, e isso
  // sozinho corta quase um terço do tamanho.
  const enxuto = String(html).replace(/\n\s+/g, "\n").replace(/>\s+</g, "><");
  const url = new URL("imprimir.html", location.href).href + "#" + encodeURIComponent(enxuto);

  if (url.length > 120000) {
    _toastErro("Este relatório ficou grande demais para abrir no navegador. Use um filtro menor.");
    return;
  }

  // window.open num app instalado NÃO abre o Safari: abre uma janela dentro
  // do próprio app, que também não imprime (é a tela que aparecia e não ia).
  // O esquema x-safari-https entrega o endereço ao Safari de verdade, que é
  // de onde a impressão funciona.
  let saiu = false;
  const marcarSaida = () => { saiu = true; };
  window.addEventListener("pagehide", marcarSaida, { once: true });
  window.addEventListener("blur", marcarSaida, { once: true });

  try {
    location.href = "x-safari-" + url;   // x-safari-https://...
  } catch (e) { console.log("Safari:", e); }

  // Se o esquema não for aceito, o app continua aqui parado. Depois de um
  // tempo curto, abre do jeito antigo para pelo menos mostrar o relatório.
  setTimeout(() => {
    if (saiu || document.hidden) return;
    const janela = window.open(url, "_blank");
    if (!janela) _toastErro("Permita abrir o navegador para imprimir.");
  }, 1200);
}

function imprimirBoletos() {
  const todos = boletos.map((b, i) => ({ b, i, st: _statusBoleto(b.dataCompra, b.prazoDias) }));
  const naoPagos = todos.filter(x => !x.b.pago);

  let filtrados, titulo;
  if (_boletosFiltro === "vencendo") { filtrados = naoPagos.filter(x => x.st.tipo === "proximo" || x.st.tipo === "hoje"); titulo = "Boletos a vencer"; }
  else if (_boletosFiltro === "vencidos") { filtrados = naoPagos.filter(x => x.st.tipo === "vencido"); titulo = "Boletos vencidos"; }
  else if (_boletosFiltro === "pagos") {
    // Só os pagos — e, se houver mês selecionado, só os quitados naquele mês.
    filtrados = todos.filter(x => x.b.pago);
    if (_boletosMesPago) filtrados = filtrados.filter(x => (x.b.dataPagamento || "").slice(0, 7) === _boletosMesPago);
    titulo = "Boletos pagos" + (_boletosMesPago ? " — " + _rotuloMes(_boletosMesPago) : "");
  }
  // Aba "A pagar": imprime SÓ o que falta pagar (igual à tela). Antes trazia
  // também os pagos, misturando quitados com pendentes no mesmo relatório.
  else { filtrados = [...naoPagos].sort((x, y) => x.st.diff - y.st.diff); titulo = "Boletos a pagar"; }

  // Aplica também o filtro de fornecedor selecionado
  if (_boletosFornecedor) {
    filtrados = filtrados.filter(x => (x.b.fornecedor || "").trim() === _boletosFornecedor);
    titulo += ` — ${_esc(_boletosFornecedor)}`;
  }

  if (!filtrados.length) { _toastErro("Nenhum boleto para imprimir nessa seleção."); return; }

  // TOTAL da impressão: pagos total pago; demais o que ainda falta pagar
  const total = _boletosFiltro === "pagos"
    ? filtrados.reduce((s, x) => s + (x.b.valorPago || x.b.valor || 0), 0)
    : filtrados.reduce((s, x) => s + (x.b.pago ? 0 : _boletoRestante(x.b)), 0);
  const totalLbl = _boletosFiltro === "pagos" ? "TOTAL PAGO" : "TOTAL A PAGAR";
  const hoje = new Date().toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });

  const linhas = filtrados.map(({ b, st }) => {
    const situacao = b.pago ? "Pago" : ((b.valorPago || 0) > 0 && b.valor ? "Parcial" : st.label);
    const rest = _boletoRestante(b);
    const valor = b.valor
      ? "R$ " + formatarNumeroBR(b.pago ? b.valor : rest, 2) + (!b.pago && (b.valorPago || 0) > 0 ? `<br><small style="color:#888">de R$ ${formatarNumeroBR(b.valor, 2)}</small>` : "")
      : "-";
    return `<tr>
      <td>${_esc(b.nome)}</td>
      <td>${_esc(b.fornecedor || "-")}</td>
      <td style="text-align:center">${st.dataFmt}</td>
      <td style="text-align:center">${situacao}</td>
      <td style="text-align:right;font-weight:600">${valor}</td>
    </tr>`;
  }).join("");

  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>${titulo}</title>
  <style>
    body{font-family:Arial,sans-serif;padding:24px;color:#222;max-width:760px;margin:0 auto}
    h1{font-size:20px;color:#066b63;margin:0 0 4px;text-align:center}
    .sub{text-align:center;color:#666;font-size:12px;margin:0 0 20px}
    table{width:100%;border-collapse:collapse;font-size:12.5px}
    th{background:#066b63;color:#fff;padding:9px 10px;text-align:left}
    td{padding:8px 10px;border-bottom:1px solid #e5e7eb}
    tr:nth-child(even) td{background:#f6fafa}
    .total-row td{font-weight:700;font-size:14px;border-top:2px solid #066b63;border-bottom:none;color:#066b63;background:#fff}
    @media print{body{padding:0}}
  </style></head><body>
  <h1>${titulo}</h1>
  <p class="sub">Emitido em ${hoje} · ${filtrados.length} boleto${filtrados.length > 1 ? "s" : ""}</p>
  <table>
    <thead><tr><th>Nome</th><th>Fornecedor</th><th style="text-align:center">Vencimento</th><th style="text-align:center">Situação</th><th style="text-align:right">Valor</th></tr></thead>
    <tbody>
      ${linhas}
      <tr class="total-row"><td colspan="4">${totalLbl}</td><td style="text-align:right">R$ ${formatarNumeroBR(total, 2)}</td></tr>
    </tbody>
  </table>
  </body></html>`;

  _imprimirDoc(html);
}

function _fecharMenusBoleto() {
  document.querySelectorAll(".bt-menu-drop").forEach(el => el.style.display = "none");
}

function _mostrarConfirmarExcluir(index) {
  const row = document.getElementById(`bt-conf-${index}`);
  if (row) row.style.display = "flex";
}

// Quanto ainda falta pagar de um boleto (0 se não tiver valor total definido)
function _boletoRestante(b) {
  if (!b.valor || b.valor <= 0) return 0;
  return Math.max(0, b.valor - (b.valorPago || 0));
}

// Barra de progresso "pago X de Y · falta Z" (só quando há valor total)
function _boletoProgressoHtml(b) {
  if (!b.valor || b.valor <= 0) return "";
  const pago = b.valorPago || 0;
  const rest = _boletoRestante(b);
  const pct = Math.min(100, Math.round((pago / b.valor) * 100));
  const rs = v => "R$ " + Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `
    <div class="bt-prog">
      <div class="bt-prog-topo">
        <span>Pago <b>${rs(pago)}</b> de ${rs(b.valor)}</span>
        <span class="bt-prog-falta">${rest > 0 ? "Falta " + rs(rest) : "✓ Quitado"}</span>
      </div>
      <div class="bt-prog-barra"><div class="bt-prog-fill${rest <= 0 ? " cheio" : ""}" style="width:${pct}%"></div></div>
    </div>`;
}

// Botões de pagamento conforme o estado do boleto
function _boletoAcoesPagamentoHtml(index, b) {
  if (b.pago) {
    return `<button class="botao-salvar" style="margin-top:14px;background:#6b7280" onclick="desfazerUltimoPagamento(${index}, this)">↩️ Desfazer último pagamento</button>`;
  }
  const temTotal = b.valor && b.valor > 0;
  const jaPagouAlgo = (b.valorPago || 0) > 0;
  const rest = _boletoRestante(b);
  return `
    ${temTotal ? `
    <button class="botao-salvar" style="margin-top:14px;background:#066b63" onclick="abrirPagamentoParcial(${index})"><svg viewBox="0 0 24 24" style="width:16px;height:16px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;vertical-align:-3px;margin-right:7px"><rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 10v4M18 10v4"/></svg>Registrar pagamento</button>
    <div id="bt-pagform-${index}" class="bt-pagform" style="display:none">
      <label>Valor do pagamento (R$)</label>
      <input type="text" inputmode="decimal" id="bt-pagvalor-${index}" placeholder="Ex: 200,00" onblur="formatarMoedaBlur(this)">
      <div class="bt-pagform-dica">Falta pagar R$ ${rest.toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2})}</div>
      <div class="bt-pagform-btns">
        <button class="bt-pag-cancelar" onclick="document.getElementById('bt-pagform-${index}').style.display='none'">Cancelar</button>
        <button class="bt-pag-ok" onclick="salvarPagamentoParcial(${index}, this)">Confirmar</button>
      </div>
    </div>` : ""}
    <button class="botao-salvar" style="margin-top:${temTotal ? 10 : 14}px;background:#16a34a" onclick="marcarBoletoPago(${index}, true, this)"><svg viewBox="0 0 24 24" style="width:16px;height:16px;stroke:currentColor;fill:none;stroke-width:2.5;stroke-linecap:round;stroke-linejoin:round;vertical-align:-3px;margin-right:7px"><polyline points="20 6 9 17 4 12"/></svg>${jaPagouAlgo ? "Quitar o restante" : "Marcar como pago"}</button>
    ${!temTotal ? `<p class="rc-print-dica" style="margin-top:8px">Para pagar em partes, edite o boleto e informe o <b>valor total</b>.</p>` : ""}`;
}

function abrirPagamentoParcial(index) {
  const form = document.getElementById("bt-pagform-" + index);
  if (form) { form.style.display = form.style.display === "none" ? "block" : "none"; if (form.style.display === "block") document.getElementById("bt-pagvalor-" + index)?.focus(); }
}

async function salvarPagamentoParcial(index, botao) {
  if (_bloqueioEdicao()) return;
  if (botao?.disabled) return;
  const b = boletos[index];
  const inp = document.getElementById("bt-pagvalor-" + index);
  let valor = parseMoedaBR(inp ? inp.value : "");
  if (isNaN(valor) || valor <= 0) { _toastErro("Informe um valor de pagamento válido."); if (inp) inp.focus(); return; }
  const rest = _boletoRestante(b);
  if (rest > 0 && valor > rest + 0.005) valor = rest; // nunca paga mais que o restante
  valor = Math.round(valor * 100) / 100;

  const restaurar = _travarBotao(botao, "Salvando...");
  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurar(); return; }
  const hoje = _hojeLocal();
  const _fmtRs = (n) => Number(n).toLocaleString("pt-BR", { minimumFractionDigits: 2 });

  // Pagamento ATÔMICO no banco: pagar_boleto trava a linha do boleto e SOMA o
  // pagamento lá dentro, então dois aparelhos pagando ao mesmo tempo não se
  // sobrescrevem (auditoria #6). O banco é a fonte da verdade — espelhamos a
  // resposta dele. Se a função ainda não existir (ou o cache do PostgREST não a
  // conhecer ainda), cai no jeito antigo — funciona, só sem a trava de corrida.
  const { data: res, error } = await supabaseClient.rpc("pagar_boleto", {
    p_boleto: b.id, p_valor: valor, p_data: hoje,
  });
  const _funcaoAusente = !!error && (error.code === "PGRST202" ||
    /could not find the function|pagar_boleto.*does not exist/i.test(error.message || ""));

  if (!error) {
    restaurar();
    b.valorPago = Number(res.valor_pago);
    if (Array.isArray(res.pagamentos)) b.pagamentos = res.pagamentos;
    if (res.pago) { b.pago = true; b.dataPagamento = hoje; }
    const pagou = Number(res.valor_pagou);
    _toastSucesso(res.pago ? "Boleto quitado! ✓" : "Pagamento de R$ " + _fmtRs(pagou > 0 ? pagou : valor) + " registrado.");
    verDetalhesBoleto(index);
    return;
  }
  if (!_funcaoAusente) { restaurar(); _toastErro("Erro ao registrar pagamento: " + error.message); return; }

  // Fallback (função não instalada): caminho antigo, sem proteção de corrida.
  const novosPagamentos = [...(b.pagamentos || []), { data: hoje, valor }];
  const novoValorPago = Math.round(((b.valorPago || 0) + valor) * 100) / 100;
  const quitou = b.valor && novoValorPago >= b.valor - 0.005;
  const patch = { valor_pago: novoValorPago, pagamentos: novosPagamentos };
  if (quitou) { patch.pago = true; patch.data_pagamento = hoje; }
  const { error: e2 } = await supabaseClient.from("boletos").update(patch).eq("id", b.id).eq("user_id", usuario.id);
  restaurar();
  if (e2) { _toastErro("Erro ao registrar pagamento: " + e2.message); return; }
  b.valorPago = novoValorPago; b.pagamentos = novosPagamentos;
  if (quitou) { b.pago = true; b.dataPagamento = hoje; }
  _toastSucesso(quitou ? "Boleto quitado! ✓" : "Pagamento de R$ " + _fmtRs(valor) + " registrado.");
  verDetalhesBoleto(index);
}

async function desfazerUltimoPagamento(index, botao) {
  if (_bloqueioEdicao()) return;
  // Sem trava, dois toques rápidos desfaziam DOIS pagamentos (o 2º toque já
  // enxergava a lista sem a última parcela) — e não há como saber que foi isso.
  if (botao?.disabled) return;
  const b = boletos[index];
  const restaurar = _travarBotao(botao, "Desfazendo...");
  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurar(); return; }
  const pgs = [...(b.pagamentos || [])];
  const ultimo = pgs.pop();
  const novoValorPago = Math.max(0, Math.round(((b.valorPago || 0) - (ultimo ? Number(ultimo.valor) : 0)) * 100) / 100);
  // Se não havia parcelas registradas (quitação direta), apenas reabre o boleto
  const { error } = await supabaseClient.from("boletos")
    .update({ pago: false, data_pagamento: null, valor_pago: ultimo ? novoValorPago : 0, pagamentos: pgs })
    .eq("id", b.id).eq("user_id", usuario.id);
  if (error) { restaurar(); _toastErro("Erro ao desfazer: " + error.message); return; }
  b.pago = false; b.dataPagamento = null;
  b.valorPago = ultimo ? novoValorPago : 0;
  b.pagamentos = pgs;
  verDetalhesBoleto(index);
}

function verDetalhesBoleto(index) {
  const area = document.getElementById("area-gestao");
  const b = boletos[index];
  const st = _statusBoleto(b.dataCompra, b.prazoDias);

  const [ano, mes, dia] = b.dataCompra.split("-").map(Number);
  const dataCompraFmt = new Date(ano, mes - 1, dia).toLocaleDateString("pt-BR");

  area.innerHTML = `
    <h3 class="titulo-secao">${_esc(b.nome)}</h3>
    <div class="cfg-wrap">
      <div class="bt-det-topo">
        <div class="bt-det-ico"><svg viewBox="0 0 24 24"><rect x="1" y="4" width="22" height="16" rx="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg></div>
        <div class="bt-det-status">
          ${b.pago
            ? `<span class="boleto-badge boleto-badge-pago" style="font-size:13px;padding:6px 14px">✓ Pago</span>`
            : `<span class="boleto-badge boleto-badge-${st.tipo}" style="font-size:13px;padding:6px 14px">${st.label}</span>`}
        </div>
      </div>
      <div class="bt-det-info">
        <div class="bt-det-linha"><span>Fornecedor</span><strong>${_esc(b.fornecedor || "—")}</strong></div>
        <div class="bt-det-linha"><span>Data da compra</span><strong>${dataCompraFmt}</strong></div>
        <div class="bt-det-linha"><span>Prazo</span><strong>${b.prazoDias} dias</strong></div>
        <div class="bt-det-linha"><span>Vencimento</span><strong>${st.dataFmt}</strong></div>
        ${b.pago && b.dataPagamento ? `<div class="bt-det-linha"><span>Quitado em</span><strong>${formatarData(b.dataPagamento)}</strong></div>` : ""}
        ${b.valor ? `<div class="bt-det-linha bt-det-valor"><span>Valor total</span><strong>R$ ${b.valor.toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2})}</strong></div>` : ""}
      </div>
      ${_boletoProgressoHtml(b)}
      ${_boletoAcoesPagamentoHtml(index, b)}
      <div style="display:flex;gap:10px;margin-top:10px">
        <button class="botao-salvar" style="flex:1" onclick="abrirFormBoleto(${index})"><svg viewBox="0 0 24 24" style="width:15px;height:15px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;vertical-align:-2px;margin-right:6px"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>Editar</button>
        <button class="botao-salvar" style="flex:1;background:#ef4444" onclick="document.getElementById('confirmar-excluir-det').style.display='block'"><svg viewBox="0 0 24 24" style="width:15px;height:15px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;vertical-align:-2px;margin-right:6px"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>Excluir</button>
      </div>
      <div id="confirmar-excluir-det" class="painel-confirmar-boleto" style="display:none;margin-top:10px">
        <p class="confirmar-boleto-pergunta">Excluir este boleto?</p>
        <div class="confirmar-boleto-botoes">
          <button class="confirmar-boleto-btn-cancelar" onclick="document.getElementById('confirmar-excluir-det').style.display='none'">Cancelar</button>
          <button class="confirmar-boleto-btn-excluir" onclick="excluirBoleto(${index}, this)">Excluir</button>
        </div>
      </div>
      <div class="bt-det-historico">
        <h4>Histórico</h4>
        <div class="bt-hist-linha"><span class="bt-hist-data">${dataCompraFmt}</span><span class="bt-hist-txt">Boleto cadastrado</span></div>
        <div class="bt-hist-linha"><span class="bt-hist-data">${dataCompraFmt}</span><span class="bt-hist-txt">Vencimento definido: ${st.dataFmt}</span></div>
        ${(b.pagamentos || []).map(p => `<div class="bt-hist-linha"><span class="bt-hist-data">${formatarData(p.data)}</span><span class="bt-hist-txt">Pagamento de R$ ${Number(p.valor).toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2})}</span></div>`).join("")}
        ${b.pago && b.dataPagamento ? `<div class="bt-hist-linha"><span class="bt-hist-data">${formatarData(b.dataPagamento)}</span><span class="bt-hist-txt">✓ Boleto quitado</span></div>` : ""}
      </div>
      <button class="botao-voltar-form" style="margin-top:14px" onclick="abrirBoletos()">Voltar</button>
    </div>
  `;
}

function abrirFormBoleto(index) {
  const area = document.getElementById("area-gestao");
  const editando = index !== null && index !== undefined;
  const b = editando ? boletos[index] : null;

  area.innerHTML = `
    <h3 class="titulo-secao">${editando ? "Editar boleto" : "Novo boleto"}</h3>
    <div class="cfg-wrap">
      <div class="fin-secao-titulo">Informações do boleto</div>
      <div class="campo-form">
        <div class="campo-label">
          <svg class="campo-icone" viewBox="0 0 24 24"><rect x="1" y="4" width="22" height="16" rx="2" ry="2"/><line x1="1" y1="10" x2="23" y2="10"/></svg>
          <label>Nome do boleto</label>
        </div>
        <input type="text" id="boleto-nome" placeholder="Ex: Ração ABC" value="${_attr(b ? b.nome : "")}">
      </div>
      <div class="campo-form">
        <div class="campo-label">
          <svg class="campo-icone" viewBox="0 0 24 24"><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
          <label>Fornecedor</label>
        </div>
        <input type="text" id="boleto-fornecedor" placeholder="Ex: Loja do João" value="${_attr(b ? b.fornecedor : "")}">
      </div>
      <div class="campo-form">
        <div class="campo-label">
          <svg class="campo-icone" viewBox="0 0 24 24"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
          <label>Valor (R$)</label>
        </div>
        <input type="text" inputmode="decimal" id="boleto-valor" placeholder="Ex: 1.500,00" value="${b && b.valor ? b.valor.toLocaleString("pt-BR",{minimumFractionDigits:2,maximumFractionDigits:2}) : ""}">
      </div>

      <div class="fin-secao-titulo" style="margin-top:16px">Datas e prazo</div>
      <div class="campo-form">
        <div class="campo-label">
          <svg class="campo-icone" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
          <label>Data da compra</label>
        </div>
        <input type="date" id="boleto-data" value="${b ? b.dataCompra : ""}" oninput="_calcVencimentoForm()">
      </div>
      <div class="campo-form">
        <div class="campo-label">
          <svg class="campo-icone" viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
          <label>Prazo (dias)</label>
        </div>
        <input type="number" id="boleto-prazo" placeholder="Ex: 60" min="1" value="${b ? b.prazoDias : ""}" oninput="_calcVencimentoForm()">
      </div>
      <div class="fin-venc-box">
        <div class="fin-venc-label">
          <svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
          Vencimento
        </div>
        <span class="fin-venc-valor" id="boleto-vencimento">—</span>
      </div>
      <p class="fin-venc-dica">Calculado automaticamente pela data da compra + prazo.</p>

      <div id="msg-boleto-erro" style="display:none;color:#ef4444;font-size:13px;margin:4px 0 8px;text-align:center"></div>
      <button class="botao-salvar" onclick="_executarSalvamento(this, () => salvarBoleto(${editando ? index : "null"}))">${editando ? "Salvar boleto" : "Salvar boleto"}</button>
      <div class="separador-ou"><span>ou</span></div>
      <button class="botao-voltar-form" onclick="abrirBoletos()">Voltar</button>
    </div>
  `;
  _calcVencimentoForm();
}

function _calcVencimentoForm() {
  const d = document.getElementById("boleto-data")?.value;
  const p = parseInt(document.getElementById("boleto-prazo")?.value);
  const out = document.getElementById("boleto-vencimento");
  if (!out) return;
  if (d && p > 0) {
    const [a, m, dia] = d.split("-").map(Number);
    const venc = new Date(a, m - 1, dia);
    venc.setDate(venc.getDate() + p);
    out.textContent = venc.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
  } else {
    out.textContent = "—";
  }
}

async function salvarBoleto(index) {
  if (_bloqueioEdicao()) return;
  const botao = document.querySelector(".botao-salvar");
  if (botao?.disabled) return; // trava contra duplo toque

  const nome = document.getElementById("boleto-nome").value.trim();
  const fornecedor = document.getElementById("boleto-fornecedor").value.trim();
  const valorRaw = document.getElementById("boleto-valor").value;
  const valor = valorRaw ? parseMoedaBR(valorRaw) : null;
  const dataCompra = document.getElementById("boleto-data").value;
  const prazoDias = parseInt(document.getElementById("boleto-prazo").value);
  const erroDiv = document.getElementById("msg-boleto-erro");

  const mostrarErroBoleto = (msg) => { if (erroDiv) { erroDiv.textContent = msg; erroDiv.style.display = "block"; } };
  if (erroDiv) erroDiv.style.display = "none";

  if (!nome) return mostrarErroBoleto("Informe o nome do boleto.");
  if (!fornecedor) return mostrarErroBoleto("Informe o fornecedor.");
  if (!dataCompra) return mostrarErroBoleto("Informe a data da compra.");
  if (!prazoDias || prazoDias < 1) return mostrarErroBoleto("Informe o prazo em dias.");

  const restaurar = _travarBotao(botao, "Salvando...");

  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurar(); return; }

  const editando = index !== null && index !== undefined && index !== "null";

  if (editando) {
    const b = boletos[index];
    // "pago" tem de acompanhar o novo valor: se o total sobe acima do que já foi
    // pago, o boleto deixa de estar quitado (antes continuava "pago" com saldo em
    // aberto — auditoria). Só recalcula quando há valor (>0); boleto sem valor
    // tem baixa manual e essa não é mexida aqui.
    const jaPago = Number(b.valorPago) || 0;
    let pago = b.pago, dataPagamento = b.dataPagamento || null;
    if (valor != null && valor > 0) {
      pago = jaPago >= valor - 0.005;
      if (!pago) dataPagamento = null;
    }
    const { error } = await supabaseClient.from("boletos").update({
      nome, fornecedor, valor, data_compra: dataCompra, prazo_dias: prazoDias,
      pago, data_pagamento: dataPagamento,
    }).eq("id", b.id).eq("user_id", usuario.id);
    if (error) { restaurar(); return mostrarErroBoleto("Erro ao salvar. Tente novamente."); }
    boletos[index] = { ...b, nome, fornecedor, valor, dataCompra, prazoDias, pago, dataPagamento };
  } else {
    const { data, error } = await supabaseClient.from("boletos").insert({
      user_id: usuario.id, nome, fornecedor, valor, data_compra: dataCompra, prazo_dias: prazoDias,
    }).select().single();
    if (error) { restaurar(); return mostrarErroBoleto("Erro ao salvar. Tente novamente."); }
    boletos.push({ id: data.id, nome, fornecedor, valor, dataCompra, prazoDias });
  }

  abrirBoletos();
}

async function excluirBoleto(index, botao) {
  if (_bloqueioEdicao()) return;
  if (botao?.disabled) return;
  const restaurar = _travarBotao(botao, "Excluindo...");
  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurar(); return; }
  const { error } = await supabaseClient.from("boletos")
    .update({ ativo: false }).eq("id", boletos[index].id).eq("user_id", usuario.id);
  if (error) { console.error(error); restaurar(); _toastErro("Erro ao excluir."); return; }
  boletos.splice(index, 1);
  abrirBoletos();
}

async function marcarBoletoPago(index, voltarDetalhe, botao) {
  if (_bloqueioEdicao()) return;
  if (botao?.disabled) return; // evita duplo toque
  const restaurar = _travarBotao(botao, "Salvando...");
  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurar(); return; }
  const b = boletos[index];
  const hoje = _hojeLocal();
  const patch = { pago: true, data_pagamento: hoje };
  // Se tem valor total, quita o restante e registra esse pagamento no histórico
  if (b.valor && b.valor > 0) {
    const rest = _boletoRestante(b);
    patch.valor_pago = b.valor;
    patch.pagamentos = rest > 0 ? [...(b.pagamentos || []), { data: hoje, valor: Math.round(rest * 100) / 100 }] : (b.pagamentos || []);
  }
  const { error } = await supabaseClient.from("boletos")
    .update(patch).eq("id", b.id).eq("user_id", usuario.id);
  if (error) { console.error(error); restaurar(); _toastErro("Erro ao marcar como pago: " + error.message); return; }
  b.pago = true;
  b.dataPagamento = hoje;
  if (patch.valor_pago != null) { b.valorPago = patch.valor_pago; b.pagamentos = patch.pagamentos; }
  _toastSucesso("Boleto quitado.");
  if (voltarDetalhe) verDetalhesBoleto(index); else abrirBoletos();
}

async function desmarcarBoletoPago(index, voltarDetalhe, botao) {
  if (_bloqueioEdicao()) return;
  if (botao?.disabled) return; // evita duplo toque
  const restaurar = _travarBotao(botao, "Desfazendo...");
  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurar(); return; }
  // Reabre e zera os pagamentos (ação rápida de "desfazer" a partir da lista)
  const { error } = await supabaseClient.from("boletos")
    .update({ pago: false, data_pagamento: null, valor_pago: 0, pagamentos: [] })
    .eq("id", boletos[index].id).eq("user_id", usuario.id);
  if (error) { console.error(error); restaurar(); _toastErro("Erro ao desfazer: " + error.message); return; }
  boletos[index].pago = false;
  boletos[index].dataPagamento = null;
  boletos[index].valorPago = 0;
  boletos[index].pagamentos = [];
  if (voltarDetalhe) verDetalhesBoleto(index); else abrirBoletos();
}


// ═══ FINANCEIRO ════════════════════════════════════════════════════════════════

function abrirFinanceiro() {
  esconderMenu();
  // O Relatório é SEMPRE competência, e é ele quem tem o seletor de viveiro.
  // As duas variáveis são globais e a tela de Fluxo mexe nas duas; sem estas
  // linhas, quem visse o Fluxo e depois abrisse o Relatório veria a tela de
  // caixa aqui dentro, e com o viveiro escolhido sendo ignorado.
  _finRegime = "competencia";
  _finEscopoFazenda = false;
  // Guarda o ID, não o índice: renomear/remover um viveiro pode reordenar a lista.
  const escolhido = viveiros.findIndex(v => v.id === _finViveiroId);
  if (escolhido < 0) { _finViveiroId = null; _finCicloSel = ""; }
  else if (_finCicloSel && !_finInfoCicloSel(viveiros[escolhido])) _finCicloSel = "";
  _finCicloWin = null;
  // Período padrão: mês atual
  if (!_finPeriodoInicializado) {
    _finPeriodoInicializado = true;
    const now = new Date();
    const ini = new Date(now.getFullYear(), now.getMonth(), 1);
    const fim = new Date(now.getFullYear(), now.getMonth() + 1, 0);
    _finPeriodoIni = _dataLocalISO(ini);
    _finPeriodoFim = _dataLocalISO(fim);
  }
  const area = document.getElementById("area-gestao");
  area.innerHTML = `
    <div class="fin-topo-acoes">
      <h3 class="titulo-secao" style="margin:0">Relatório financeiro</h3>
      <button class="fin-novo-btn" onclick="imprimirRelatorioFinanceiro()"><svg viewBox="0 0 24 24" style="width:15px;height:15px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;vertical-align:-2px;margin-right:5px"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>Imprimir</button>
    </div>
    <div class="cfg-wrap">
      <div class="campo-form">
        <div class="campo-label">
          <svg class="campo-icone" viewBox="0 0 24 24"><ellipse cx="12" cy="9" rx="9" ry="4"/><path d="M3 9v5c0 2.2 4 4 9 4s9-1.8 9-4V9"/></svg>
          <label>Viveiro</label>
        </div>
        <select id="viveiroFinanceiro" onchange="_finTrocarViveiro()">
          <option value="">Todos os viveiros</option>
          ${viveiros.map((v, i) => `<option value="${i}"${i === escolhido ? " selected" : ""}>${_esc(v.nome)}</option>`).join("")}
        </select>
      </div>
      <div id="fin-ciclo-wrap"></div>
      <div class="campo-form" id="fin-periodo-wrap" style="margin-bottom:6px">
        <div class="campo-label">
          <svg class="campo-icone" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
          <label>Período</label>
        </div>
        <div class="fin-periodo-row">
          <input type="date" id="finPeriodoIni" value="${_finPeriodoIni}" onchange="_finSetPeriodo()">
          <span>até</span>
          <input type="date" id="finPeriodoFim" value="${_finPeriodoFim}" onchange="_finSetPeriodo()">
        </div>
      </div>
      <button class="fin-limpar-filtros" onclick="_finLimparFiltros()">Limpar filtros</button>
      <div class="fin-modo-toggle" id="fin-modo-wrap">
        <button class="fin-modo-btn ${_financeiroModo === "detalhado" ? "ativo" : ""}" data-modo="detalhado" onclick="_finTrocarModo('detalhado')">Detalhado</button>
        <button class="fin-modo-btn ${_financeiroModo === "resumido" ? "ativo" : ""}" data-modo="resumido" onclick="_finTrocarModo('resumido')">Por tipo</button>
      </div>
      <div id="resultado-financeiro"></div>
      <button class="botao-voltar-form" style="margin-top:14px" onclick="abrirMenuFinanceiro()">Voltar</button>
    </div>
  `;
  _finRenderCicloSel();
  _finAtualizarPeriodoVisivel();
  mostrarCustosFinanceiro();
}

function _finSetPeriodo() {
  _finPeriodoIni = document.getElementById("finPeriodoIni")?.value || "";
  _finPeriodoFim = document.getElementById("finPeriodoFim")?.value || "";
  _finPagina = 0;
  mostrarCustosFinanceiro();
}

function _finLimparFiltros() {
  _finViveiroId = null;
  _finPeriodoIni = ""; _finPeriodoFim = ""; _finPagina = 0;
  _finCicloSel = ""; _finCicloWin = null;
  const a = document.getElementById("finPeriodoIni"); if (a) a.value = "";
  const b = document.getElementById("finPeriodoFim"); if (b) b.value = "";
  const v = document.getElementById("viveiroFinanceiro"); if (v) v.value = "";
  _finRenderCicloSel();
  _finAtualizarPeriodoVisivel();
  mostrarCustosFinanceiro();
}

// Monta (ou limpa) o seletor de ciclo. Só aparece quando há UM viveiro escolhido;
// lista "Todos (por período)", "Ciclo atual" e cada ciclo já encerrado do viveiro.
function _finRenderCicloSel() {
  const wrap = document.getElementById("fin-ciclo-wrap");
  if (!wrap) return;
  const idx = document.getElementById("viveiroFinanceiro")?.value ?? "";
  if (idx === "") { wrap.innerHTML = ""; return; }
  const v = viveiros[idx];
  const encerrados = [...(v.ciclosFinalizados || [])]
    .filter(c => c.cicloId)
    .sort((a, b) => (b.dataEncerramento || "").localeCompare(a.dataEncerramento || ""));
  const opcoes = [
    `<option value="">Todos (por período)</option>`,
    `<option value="atual" ${_finCicloSel === "atual" ? "selected" : ""}>Ciclo ${_numeroCicloAtual(v)} (atual)</option>`,
    ...encerrados.map(c => {
      const n = _numeroCicloEncerrado(v, c);
      return `<option value="${c.cicloId}" ${_finCicloSel === c.cicloId ? "selected" : ""}>${n ? `Ciclo ${n} — ` : ""}encerrado ${formatarData(c.dataEncerramento)}</option>`;
    }),
  ];
  wrap.innerHTML = `
    <div class="campo-form" style="margin-bottom:6px">
      <div class="campo-label">
        <svg class="campo-icone" viewBox="0 0 24 24"><path d="M3 3v5h5"/><path d="M3.05 13A9 9 0 1 0 6 5.3L3 8"/></svg>
        <label>Ciclo</label>
      </div>
      <select id="cicloFinanceiro" onchange="_finTrocarCiclo()">${opcoes.join("")}</select>
    </div>`;
}

// Trocou o viveiro: volta para o modo período e remonta o seletor de ciclo.
function _finTrocarViveiro() {
  const idx = document.getElementById("viveiroFinanceiro")?.value;
  _finViveiroId = idx !== "" ? (viveiros[idx]?.id || null) : null;
  _finCicloSel = ""; _finCicloWin = null; _finPagina = 0;
  _finRenderCicloSel();
  _finAtualizarPeriodoVisivel();
  mostrarCustosFinanceiro();
}

// Trocou o ciclo escolhido.
function _finTrocarCiclo() {
  _finCicloSel = document.getElementById("cicloFinanceiro")?.value || "";
  _finPagina = 0;
  _finAtualizarPeriodoVisivel();
  mostrarCustosFinanceiro();
}

// Esconde o filtro de período quando um ciclo específico está escolhido (o ciclo
// já define o intervalo). Volta a aparecer no modo "Todos (por período)".
function _finAtualizarPeriodoVisivel() {
  const p = document.getElementById("fin-periodo-wrap");
  if (p) p.style.display = _finCicloSel ? "none" : "";
}

// Resolve a janela e o rateio congelado do ciclo escolhido no financeiro.
function _finInfoCicloSel(v) {
  if (_finCicloSel === "atual") {
    const ini = v.dataPreparacao || v.dataPovoamento || null;
    if (!ini) return null;
    return { cicloId: v.cicloId, ini, fim: _hojeLocal(), rateioCongelado: null };
  }
  const cf = (v.ciclosFinalizados || []).find(c => c.cicloId === _finCicloSel);
  if (!cf) return null;
  const ini = cf.dataPreparacao || cf.dataPovoamento || null;
  return {
    cicloId: cf.cicloId, ini, fim: cf.dataEncerramento || _hojeLocal(),
    rateioCongelado: (cf.custoFixoRateado != null ? cf.custoFixoRateado : null),
  };
}

function _finTipoLabel(c) {
  if (c.tipo === "fixo") return "Rateio automático";
  return c.tipo === "produto" ? "Produto" : "Outro custo";
}

// Gera itens VIRTUAIS de rateio dos custos fixos (funcionário, energia…) para a
// tela financeira. Não materializa linhas na tabela custos — são calculados na
// hora. Cada custo fixo vira um item por viveiro, com o valor rateado no período.
function _finItensRateioFixo(alvos) {
  if (!custosFixos.some(c => c.dataFim || c.ativo !== false)) return [];
  const hoje = _hojeLocal();
  const pIni = _finPeriodoIni || null, pFim = _finPeriodoFim || null;
  const itens = [];
  // Acumula o rateio dos custos fixos de UM viveiro numa janela [janIni, janFim]
  // (cortada pelo período do filtro) e empurra um item por custo fixo.
  const acumularJanela = (v, janIni, janFim) => {
    if (!janIni || !janFim) return;
    for (const cf of custosFixos) {
      // Legado desativado sem data de fim nunca vale em data nenhuma — pula.
      // Os demais (ativos, ou desativados COM data de fim) contam nos dias em
      // que valiam, exatamente como o rateio por ciclo.
      if (!cf.dataFim && cf.ativo === false) continue;
      // Janela = max(data_inicio do custo, início da janela) .. fim da janela,
      // interceptada com o período do filtro financeiro.
      let ini = janIni;
      if (cf.dataInicio && cf.dataInicio > ini) ini = cf.dataInicio;
      let fim = janFim;
      if (pIni && pIni > ini) ini = pIni;
      if (pFim && pFim < fim) fim = pFim;
      if (ini > fim) continue;
      // Acumula a parcela diária deste custo (função-base compartilhada, dias reais do mês).
      // _custoFixoValeNaData respeita início E fim do custo — mesma fonte do ciclo.
      let val = 0, cur = ini, guard = 0;
      while (cur <= fim && guard < 5000) {
        if (_custoFixoValeNaData(cf, cur)) {
          val += _rateioFixoDia(cf.valorMensal, cur, _viveirosAtivosNaData(cur, hoje));
        }
        cur = _maAddDias(cur, 1); guard++;
      }
      if (val > 0.005) {
        itens.push({
          tipo: "fixo", produtoId: null,
          nomeProduto: cf.nome + " — rateio automático",
          categoria: _custoFixoCatLabel(cf.categoria),
          quantidadeG: null, valor: Number(val.toFixed(2)),
          data: fim, viveiroNome: v.nome, virtual: true,
          periodoIni: ini, periodoFim: fim,
        });
      }
    }
  };
  for (const v of alvos) {
    // Ciclo ATIVO (preparação/cultivo em andamento): conta até hoje.
    const vIni = v.dataPreparacao || v.dataPovoamento;
    if (vIni) acumularJanela(v, vIni, hoje);
    // Ciclos JÁ ENCERRADOS: sem isto, o rateio de custos fixos deles sumia do
    // filtro por datas (aparecia só na visão por ciclo). Cada um conta na sua
    // própria janela [preparação/povoamento .. encerramento].
    for (const cicloF of (v.ciclosFinalizados || [])) {
      const ci = cicloF.dataPreparacao || cicloF.dataPovoamento;
      if (ci && cicloF.dataEncerramento) acumularJanela(v, ci, cicloF.dataEncerramento);
    }
  }
  return itens;
}

// Ração do ciclo ATIVO expandida em um item por lançamento, com a data real de
// cada um. O registro derivado único fica datado no PRIMEIRO lançamento e
// distorce o filtro por período (toda a ração cai no primeiro dia). Usa a mesma
// precificação de _racaoDerivada (preço do catálogo × kg), então o total bate.
function _racaoLancamentosAtivo(v) {
  return (v.racoes || []).filter(r => r.tipoRacaoId && r.racao > 0).map(r => ({
    tipo: "produto", produtoId: null, nomeProduto: "Ração", categoria: "Ração",
    quantidadeG: r.racao * 1000, valor: r.racao * _precoKgRacao(r),
    data: r.data, derivado: true, cicloId: v.cicloId || null,
  }));
}

// Custos de um viveiro para o filtro por PERÍODO: troca o registro derivado
// único de Ração pelos lançamentos por data (auditoria #4). Custos gravados
// (inclusive a ração de ciclos encerrados) seguem como estão.
function _finCustosDoViveiro(v) {
  const semDerivado = (v.custos || []).filter(c => !c.derivado);
  return semDerivado.concat(_racaoLancamentosAtivo(v)).map(c => ({ ...c, viveiroNome: v.nome }));
}

function _finColetarCustos() {
  // No Fluxo, a conta é da fazenda inteira e o viveiro escolhido no Relatório
  // não pode vazar para cá. Ver _finEscopoFazenda.
  const viveiroIndex = _finEscopoFazenda ? "" : (document.getElementById("viveiroFinanceiro")?.value ?? "");
  const porViveiro = viveiroIndex !== "";

  // Modo CICLO: um viveiro + um ciclo específico escolhido. Usa a MESMA fonte
  // por-ciclo do card "Custo parcial" (_custosCicloAtivo), então o total bate
  // exatamente com o que o produtor vê dentro do viveiro. O rateio dos custos
  // fixos entra como um único item (do ciclo), não pelo cálculo por período.
  if (porViveiro && _finCicloSel) {
    const v = viveiros[viveiroIndex];
    const info = _finInfoCicloSel(v);
    if (info) {
      _finCicloWin = { ini: info.ini, fim: info.fim };
      const cc = _custosCicloAtivo(v, info.cicloId, info.ini, info.fim, info.rateioCongelado);
      let custos = cc.manuais.map(c => ({ ...c, viveiroNome: v.nome }));
      if (cc.rateioFixo > 0.005) {
        custos = custos.concat([{
          tipo: "fixo", produtoId: null,
          nomeProduto: "Custos fixos — rateio do ciclo",
          categoria: "Rateio automático",
          quantidadeG: null, valor: Number(cc.rateioFixo.toFixed(2)),
          data: info.fim, viveiroNome: v.nome, virtual: true,
          periodoIni: info.ini, periodoFim: info.fim,
        }]);
      }
      return { custos, porViveiro };
    }
  }

  _finCicloWin = null;
  const alvos = porViveiro ? [viveiros[viveiroIndex]] : viveiros;
  let custos;
  if (porViveiro) {
    custos = _finCustosDoViveiro(viveiros[viveiroIndex]);
  } else {
    custos = viveiros.flatMap(_finCustosDoViveiro);
  }
  if (_finPeriodoIni) custos = custos.filter(c => c.data >= _finPeriodoIni);
  if (_finPeriodoFim) custos = custos.filter(c => c.data <= _finPeriodoFim);
  // Injeta os itens virtuais de rateio dos custos fixos (não editáveis pela lista)
  custos = custos.concat(_finItensRateioFixo(alvos));
  return { custos, porViveiro };
}

// A pastilha branca marcava sempre "Detalhado". O conteúdo trocava certo, mas
// os botões são desenhados uma vez só pela tela de cima, e quem troca de aba só
// redesenhava a área de baixo — então a marca ficava presa na primeira opção, e
// a pessoa tocava de novo achando que não tinha pegado.
/* ═══════════════════════════════════════════════════════════════════════════
   O QUE SAIU DO CAIXA

   Aqui só entra DINHEIRO QUE SAIU, com dia e valor conhecidos. Nada é
   deduzido, nada é presumido.

   LANÇAMENTO DE CUSTO NÃO É PAGAMENTO, e esta é a regra que manda nesta
   função. Comprar probiótico a prazo é custo hoje e dinheiro saindo daqui a
   trinta dias. A primeira versão desta tela usava a data do lançamento como
   se fosse a do pagamento — é chute, e no caixa não cabe chute. Um custo
   lançado só vira saída de caixa quando alguém registra o pagamento dele.

   E o contrário também vale: quem paga um boleto na loja não diz "isto foi
   probiótico". Paga um boleto a um fornecedor. O caixa é por PAGAMENTO, não
   por mercadoria — quem detalha o que foi comprado é a competência, e lá
   isso já está por viveiro.

   Hoje a única fonte que sabe a data de um pagamento é o boleto, com a lista
   `pagamentos` [{data, valor}], parcela por parcela.

   Os CUSTOS FIXOS não entram, e não é esquecimento: não existe registro de
   pagamento deles em lugar nenhum. Mão de obra, aluguel e energia são valor
   mensal + vigência, nada mais. Somar o rateio aqui seria competência
   disfarçada de caixa — o erro exato que esta tela existe para desfazer.

   Enquanto esse buraco estiver aberto, a tela diz que está aberto. Um total
   parcial sem aviso é pior que total nenhum, porque parece completo.
   ═══════════════════════════════════════════════════════════════════════════ */
function _finSaidasDeCaixa() {
  const dentro = (d) => (!_finPeriodoIni || d >= _finPeriodoIni) && (!_finPeriodoFim || d <= _finPeriodoFim);
  const viveiroIndex = _finEscopoFazenda ? "" : (document.getElementById("viveiroFinanceiro")?.value ?? "");
  const porViveiro = viveiroIndex !== "";
  const saidas = [];

  // 1) Dinheiro que saiu de verdade: cada pagamento de boleto, na sua data.
  //    Boleto é da fazenda, não de um viveiro — então só aparece na visão
  //    "Todos os viveiros". Mostrá-lo dentro de um viveiro seria inventar
  //    um vínculo que não existe.
  if (!porViveiro) {
    for (const b of boletos || []) {
      const parciais = Array.isArray(b.pagamentos) ? b.pagamentos : [];
      if (parciais.length) {
        for (const p of parciais) {
          const d = String(p?.data || "").slice(0, 10);
          const v = Number(p?.valor) || 0;
          if (!d || v <= 0 || !dentro(d)) continue;
          saidas.push({ data: d, valor: v, nome: b.nome || "Boleto",
            sub: b.fornecedor || "", origem: "boleto" });
        }
      } else if (b.pago && b.dataPagamento) {
        // Boleto quitado antes de a lista de parciais existir: um pagamento só.
        const d = String(b.dataPagamento).slice(0, 10);
        const v = Number(b.valorPago) || Number(b.valor) || 0;
        if (d && v > 0 && dentro(d)) {
          saidas.push({ data: d, valor: v, nome: b.nome || "Boleto",
            sub: b.fornecedor || "", origem: "boleto" });
        }
      }
    }
  }

  // Custo lançado NÃO entra. Ver o cabeçalho: lançar não é pagar, e o
  // sistema não sabe se aquela compra foi à vista ou a prazo.

  saidas.sort((a, b) => (a.data < b.data ? 1 : a.data > b.data ? -1 : 0));
  return { saidas, porViveiro };
}

function _finRenderCaixa(resultado) {
  const { saidas } = _finSaidasDeCaixa();
  const total = saidas.reduce((s, x) => s + x.valor, 0);

  const porDia = new Map();
  for (const s of saidas) {
    if (!porDia.has(s.data)) porDia.set(s.data, []);
    porDia.get(s.data).push(s);
  }

  resultado.innerHTML = `
    <div class="fin-caixa-topo">
      <span class="fin-caixa-rotulo">Saiu do caixa no período</span>
      <strong class="fin-caixa-total">R$ ${formatarNumeroBR(total, 2)}</strong>
    </div>

    ${saidas.length === 0 ? `<p class="sobrevivencia-texto" style="margin:16px 0">
        Nenhum pagamento registrado no período.</p>`
      : `${[...porDia.entries()].map(([dia, itens]) => `
          <div class="cx-dia">
            <span class="cx-dia-data">${_cdDataHeader(dia)}</span>
            <span class="cx-dia-val">R$ ${formatarNumeroBR(itens.reduce((s, i) => s + i.valor, 0), 2)}</span>
          </div>
          <div class="cx-cartao">${itens.map(i => `
            <div class="cx-linha">
              <span class="fin-caixa-tag fin-caixa-tag-${i.origem}">${i.origem === "boleto" ? "boleto" : "custo"}</span>
              <div class="cx-texto">
                <span class="cx-nome">${_esc(i.nome)}</span>
                ${i.sub ? `<span class="cx-sub">${_esc(i.sub)}</span>` : ""}
              </div>
              <span class="cx-valor">R$ ${formatarNumeroBR(i.valor, 2)}</span>
            </div>`).join("")}</div>`).join("")}`}
  `;
}

/* ═══════════════════════════════════════════════════════════════════════════
   FLUXO — a tela que pergunta qual régua antes de mostrar número

   As duas réguas não são dois formatos da mesma coisa: são duas perguntas
   diferentes sobre o mesmo dinheiro. Por isso viraram tela própria, fora do
   Relatório financeiro, e por isso a escolha vem ANTES do número.

   Escondido dentro de um par de botões no meio de outros filtros, o produtor
   trocava de régua sem perceber que tinha trocado de pergunta — e aí os dois
   números viram "o sistema está errado".
   ═══════════════════════════════════════════════════════════════════════════ */
function abrirFluxo() {
  esconderMenu();
  if (!_finPeriodoInicializado) {
    _finPeriodoInicializado = true;
    const now = new Date();
    _finPeriodoIni = _dataLocalISO(new Date(now.getFullYear(), now.getMonth(), 1));
    _finPeriodoFim = _dataLocalISO(new Date(now.getFullYear(), now.getMonth() + 1, 0));
  }
  const area = document.getElementById("area-gestao");
  area.innerHTML = `
    <h3 class="titulo-secao">Fluxo</h3>
    <div class="cfg-wrap">
      <div class="fin-portas">
        <button class="fin-porta" onclick="abrirFluxoDe('competencia')">
          <span class="fin-porta-ico"><svg viewBox="0 0 24 24"><ellipse cx="12" cy="9" rx="9" ry="4"/><path d="M3 9v5c0 2.2 4 4 9 4s9-1.8 9-4V9"/></svg></span>
          <span class="fin-porta-txt"><b>Fluxo de competência</b></span>
          <svg class="fin-porta-seta" viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>
        </button>
        <button class="fin-porta" onclick="abrirFluxoDe('caixa')">
          <span class="fin-porta-ico"><svg viewBox="0 0 24 24"><rect x="2" y="6" width="20" height="13" rx="2"/><path d="M2 10h20M6 15h4"/></svg></span>
          <span class="fin-porta-txt"><b>Fluxo de caixa</b></span>
          <svg class="fin-porta-seta" viewBox="0 0 24 24"><polyline points="9 18 15 12 9 6"/></svg>
        </button>
      </div>
      <button class="botao-voltar-form" style="margin-top:14px" onclick="abrirMenuFinanceiro()">Voltar</button>
    </div>
  `;
}

function abrirFluxoDireto(regime) {
  esconderMenu();
  if (!_finPeriodoInicializado) {
    _finPeriodoInicializado = true;
    const now = new Date();
    _finPeriodoIni = _dataLocalISO(new Date(now.getFullYear(), now.getMonth(), 1));
    _finPeriodoFim = _dataLocalISO(new Date(now.getFullYear(), now.getMonth() + 1, 0));
  }
  abrirFluxoDe(regime);
}

function abrirFluxoDe(regime) {
  _finRegime = regime === "caixa" ? "caixa" : "competencia";
  _finEscopoFazenda = true;   // o Fluxo é da fazenda; ver _finEscopoFazenda
  const caixa = _finRegime === "caixa";
  const area = document.getElementById("area-gestao");
  /* O cabeçalho vai dentro de .fin-topo-acoes, e NÃO é enfeite: as 71 regras
   * do 100-financeiro-v2.css estão escopadas em
   * `#area-gestao:has(> .fin-topo-acoes)`. Sem esse elemento como filho
   * direto, esta tela cai fora de todas elas — foi o que fez a porcentagem
   * de cada categoria aparecer grudada no valor, em itálico, porque o
   * `.fin-linha-valor em` mora justamente lá. O sintoma era um; a causa
   * valia para a tela inteira. */
  area.innerHTML = `
    <div class="fin-topo-acoes">
      <h3 class="titulo-secao" style="margin:0">${caixa ? "Fluxo de caixa" : "Fluxo de competência"}</h3>
    </div>
    <div class="cfg-wrap">
      <div class="campo-form" style="margin-bottom:6px">
        <div class="campo-label">
          <svg class="campo-icone" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
          <label>Período</label>
        </div>
        <div class="fin-periodo-row">
          <input type="date" id="finPeriodoIni" value="${_finPeriodoIni}" onchange="_finSetPeriodo()">
          <span>até</span>
          <input type="date" id="finPeriodoFim" value="${_finPeriodoFim}" onchange="_finSetPeriodo()">
        </div>
      </div>
      ${caixa ? "" : `<div class="fin-modo-toggle" id="fin-modo-wrap">
        <button class="fin-modo-btn ${_financeiroModo === "detalhado" ? "ativo" : ""}" data-modo="detalhado" onclick="_finTrocarModo('detalhado')">Detalhado</button>
        <button class="fin-modo-btn ${_financeiroModo === "resumido" ? "ativo" : ""}" data-modo="resumido" onclick="_finTrocarModo('resumido')">Por tipo</button>
      </div>`}
      <div id="resultado-financeiro"></div>
      <button class="botao-voltar-form" style="margin-top:14px" onclick="abrirMenuFinanceiro()">Voltar</button>
    </div>
  `;
  mostrarCustosFinanceiro();
}

function _finTrocarModo(modo) {
  _financeiroModo = modo;
  if (modo === "detalhado") _finPagina = 0;
  document.querySelectorAll(".fin-modo-btn").forEach(b => {
    b.classList.toggle("ativo", b.dataset.modo === modo);
  });
  mostrarCustosFinanceiro();
}

function mostrarCustosFinanceiro() {
  const resultado = document.getElementById("resultado-financeiro");
  if (!resultado) return;

  if (_finRegime === "caixa") { _finRenderCaixa(resultado); return; }

  const { custos, porViveiro } = _finColetarCustos();

  if (custos.length === 0) {
    resultado.innerHTML = `<p class="sobrevivencia-texto" style="margin:16px 0">Nenhum custo lançado${porViveiro ? " para este viveiro" : ""} no período.<br><small>Ajuste os filtros ou lance custos dentro de cada viveiro.</small></p>`;
    return;
  }

  const total = custos.reduce((s, c) => s + Number(c.valor), 0);

  if (_financeiroModo === "resumido") {
    _finRenderPorTipo(resultado, custos, total);
  } else {
    _finRenderDetalhado(resultado, custos, total, porViveiro);
  }
}

// Agrupa custos por categoria (Larva, Ração, Mão de obra, Energia…), somando o
// valor de todos os viveiros. Usado na visão consolidada de "Todos os viveiros".
function _finGruposCategoria(custos) {
  const grupos = {};
  custos.forEach(c => {
    const chave = c.tipo === "fixo" ? (c.categoria || "Custos fixos")
      : (c.tipo === "outro" ? (c.categoria || c.nomeProduto || "Outro custo")
        : (c.categoria || "Outros"));
    if (!grupos[chave]) grupos[chave] = { nome: chave, total: 0, qtd: 0, viveiros: new Set(), itens: [] };
    grupos[chave].total += Number(c.valor);
    grupos[chave].qtd += 1;
    grupos[chave].itens.push(c);
    if (c.viveiroNome) grupos[chave].viveiros.add(c.viveiroNome);
  });
  return Object.values(grupos).sort((a, b) => b.total - a.total);
}

// Uma linha de grupo (produto/categoria) que ABRE ao toque, revelando os
// lançamentos que estão somados nela — ex.: clicar em "Probiótico · 43
// lançamentos" mostra os 43, com data e valor. O detalhe fica escondido até o
// toque (só troca o display, sem redesenhar a tela toda).
function _finGrupoLinhaHtml(g, idx, mostrarViveiro, total) {
  const subInfo = mostrarViveiro
    ? `${g.qtd} lançamento${g.qtd > 1 ? "s" : ""} · ${g.viveiros.size} viveiro${g.viveiros.size > 1 ? "s" : ""}`
    : `${g.qtd} lançamento${g.qtd > 1 ? "s" : ""}`;
  const itens = [...(g.itens || [])].sort((a, b) => (b.data || "").localeCompare(a.data || ""));
  const detalhe = itens.map(c => {
    // Mostra o NOME do produto lançado (ex.: o nome do probiótico), não o rótulo
    // genérico "Produto". Quando o nome é igual ao do grupo (ração, custos
    // avulsos), cai na observação ou no tipo, pra não repetir a mesma palavra.
    const nome = (c.nomeProduto || "").trim();
    const rotulo = c.virtual
      ? "Rateio · " + formatarData(c.periodoIni) + "–" + formatarData(c.periodoFim)
      : (nome && nome !== g.nome ? nome : (c.observacao || _finTipoLabel(c) || ""));
    return `<div class="fin-subitem">
      <span class="fin-subitem-data">${formatarData(c.data)}</span>
      <span class="fin-subitem-desc">${mostrarViveiro ? _esc(abreviarViveiro(c.viveiroNome || "")) + (rotulo ? " · " : "") : ""}${_esc(rotulo)}</span>
      <span class="fin-subitem-valor">R$ ${formatarNumeroBR(Number(c.valor), 2)}</span>
    </div>`;
  }).join("");
  // A fatia de cada categoria no total. É o que o cartão "Maior categoria"
  // dizia de uma só, e aqui diz de todas — sem gastar um cartão.
  const fatia = total > 0 ? (g.total / total) * 100 : 0;
  return `<button type="button" class="fin-linha fin-linha-cat fin-grupo" id="fin-grupo-btn-${idx}" onclick="_finToggleGrupo(${idx})">
      <span class="fin-linha-desc">${_esc(g.nome)}<small>${subInfo}</small>
        <span class="fin-fatia"><i style="width:${Math.max(fatia, 2).toFixed(1)}%"></i></span>
      </span>
      <span class="fin-linha-valor">R$ ${formatarNumeroBR(g.total, 2)}<em>${formatarNumeroBR(fatia, 0)}%</em></span>
      <svg class="fin-grupo-chevron" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>
    </button>
    <div class="fin-grupo-det" id="fin-grupo-det-${idx}" style="display:none">${detalhe}</div>`;
}

function _finToggleGrupo(idx) {
  const det = document.getElementById("fin-grupo-det-" + idx);
  const btn = document.getElementById("fin-grupo-btn-" + idx);
  if (!det) return;
  const aberto = det.style.display !== "none";
  det.style.display = aberto ? "none" : "block";
  if (btn) btn.classList.toggle("aberto", !aberto);
}

function _finRenderDetalhado(resultado, custos, total, porViveiro) {
  // No modo ciclo, a comparação "% do total do período" não se aplica (a tela
  // mostra um ciclo inteiro, não uma fatia do mês). Fora dele, mantém a conta
  // antiga: quanto este recorte representa do total geral no mesmo período.
  const modoCiclo = !!_finCicloWin;

  /* O "% do total" só diz alguma coisa quando a tela mostra UM viveiro: aí ele
     responde "quanto este viveiro pesou na fazenda neste período". Com "Todos
     os viveiros" a resposta é 100% por definição, e 100% não é informação.

     E o denominador estava errado. Ele lia v.custos cru, que NÃO tem ração — a
     ração mora em v.racoes e entra pelo _finCustosDoViveiro. Como ração é o
     maior gasto do ciclo, o total ficava maior que o "geral" e a tela
     anunciava coisas como "1117% do total". Agora os dois lados saem da mesma
     função, que é a única forma de a conta fechar. */
  let pct = null;
  if (!modoCiclo && porViveiro) {
    let custosGeral = viveiros.flatMap(_finCustosDoViveiro);
    if (_finPeriodoIni) custosGeral = custosGeral.filter(c => c.data >= _finPeriodoIni);
    if (_finPeriodoFim) custosGeral = custosGeral.filter(c => c.data <= _finPeriodoFim);
    custosGeral = custosGeral.concat(_finItensRateioFixo(viveiros));
    const totalGeral = custosGeral.reduce((s, c) => s + Number(c.valor), 0);
    if (totalGeral > 0) pct = Math.round((total / totalGeral) * 100);
  }

  // dias: no modo ciclo, os dias reais do ciclo (povoamento/preparação → fim);
  // fora dele, os dias do período escolhido.
  let dias;
  if (modoCiclo && _finCicloWin.ini && _finCicloWin.fim) {
    dias = Math.max(1, Math.round((_parseDataLocal(_finCicloWin.fim) - _parseDataLocal(_finCicloWin.ini)) / 86400000) + 1);
  } else if (_finPeriodoIni && _finPeriodoFim) {
    dias = Math.max(1, Math.round((_parseDataLocal(_finPeriodoFim) - _parseDataLocal(_finPeriodoIni)) / 86400000) + 1);
  } else {
    const datas = custos.map(c => c.data).sort();
    dias = Math.max(1, Math.round((_parseDataLocal(datas[datas.length - 1]) - _parseDataLocal(datas[0])) / 86400000) + 1);
  }
  const mediaDia = total / dias;
  const maior = custos.reduce((m, c) => Number(c.valor) > Number(m.valor) ? c : m, custos[0]);

  // Consolidação por produto/categoria — agora TAMBÉM na visão de um viveiro.
  // A lista deixou de ser lançamento a lançamento (esse detalhe fica no
  // Histórico de custos) e passa a somar tudo o que foi gasto com cada produto,
  // igual à impressão. Assim um ciclo longo não vira uma lista sem fim na tela.
  const grupos = _finGruposCategoria(custos);

  /* O 4º cartão era "Maior categoria" — e a maior categoria é, por definição,
     a PRIMEIRA LINHA da lista logo abaixo. O mesmo número duas vezes na mesma
     tela, a 200px de distância. Saiu; no lugar, cada linha da lista ganhou a
     barra da sua fatia, que conta a mesma coisa e mais.

     No modo "um viveiro" o cartão fica: ali a lista é por produto, e o maior
     LANÇAMENTO é outro dado — a nota fiscal mais cara do período. */
  const cardMaiorHtml = porViveiro
    ? `<div class="fin-card">
        <div class="fin-card-top"><svg viewBox="0 0 24 24"><polyline points="3 17 9 11 13 15 21 7"/><polyline points="15 7 21 7 21 13"/></svg><span>Maior lançamento</span></div>
        <strong>R$ ${formatarNumeroBR(Number(maior.valor), 2)}</strong>
        <small>${_esc(maior.nomeProduto || "—")} · ${formatarData(maior.data)}</small>
      </div>`
    : "";

  // Lista: por viveiro = lançamento a lançamento (com ordenação/paginação);
  // consolidado = um valor por categoria, somando todos os viveiros.
  const listaBlocoHtml = porViveiro
    ? `<div class="fin-lista-head">
        <span>Custos por produto</span>
        <small class="fin-lista-hint">Toque para ver os lançamentos</small>
      </div>
      <div class="fin-lista">
        ${grupos.map((g, idx) => _finGrupoLinhaHtml(g, idx, false, total)).join("")}
      </div>`
    : `<div class="fin-lista-head">
        <span>Custos por categoria</span>
        <small class="fin-lista-hint">Toque para ver os lançamentos</small>
      </div>
      <div class="fin-lista">
        ${grupos.map((g, idx) => _finGrupoLinhaHtml(g, idx, true, total)).join("")}
      </div>`;

  resultado.innerHTML = `
    <div class="fin-cards">
      <div class="fin-card">
        <div class="fin-card-top"><svg viewBox="0 0 24 24"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg><span>Total de custos</span></div>
        <strong>R$ ${formatarNumeroBR(total, 2)}</strong>
        <small>${modoCiclo ? "deste ciclo"
          : pct !== null ? `${pct}% do custo da fazenda no período`
          : `em ${dias} dia${dias !== 1 ? "s" : ""}`}</small>
      </div>
      <div class="fin-card">
        <div class="fin-card-top"><svg viewBox="0 0 24 24"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg><span>Lançamentos</span></div>
        <strong>${custos.length}</strong>
        <small>Itens registrados</small>
      </div>
      <div class="fin-card">
        <div class="fin-card-top"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg><span>Custo médio / dia</span></div>
        <strong>R$ ${formatarNumeroBR(mediaDia, 2)}</strong>
        <small>${modoCiclo ? "No ciclo" : "No período"}</small>
      </div>
      ${cardMaiorHtml}
    </div>

    ${listaBlocoHtml}
  `;
  /* O rodapé "Total geral no período" repetia, em letra menor, o mesmo número
     do cartão escuro do topo. Duas vezes o mesmo valor na mesma tela não
     confirma nada: só faz procurar a diferença entre os dois. */
}

function _finRenderPorTipo(resultado, custos, total) {
  // MESMA regra do "Detalhado", de propósito. Antes esta tela jogava TODO custo
  // avulso num balde chamado "Outro custo" — e como a pós-larva é o maior gasto
  // do ciclo, ela sozinha virava 87% de um pedaço sem nome, escondendo tudo o
  // que estava junto dela. Duas abas com contas diferentes é pior que uma aba
  // só: o produtor não sabe em qual acreditar.
  const lista = _finGruposCategoria(custos);
  const cores = ["rgb(6,107,99)", "#f59e0b", "#3b82f6", "#ef4444", "#8b5cf6", "#14b8a6", "#ec4899", "#84cc16"];

  // A rosca só aguenta umas 8 fatias antes de virar borrão. O que passa disso
  // entra somado como "Demais custos" — e o nome NÃO é "Outros" de propósito,
  // porque muita gente tem uma categoria chamada exatamente assim.
  const CABEM = cores.length - 1;
  const naPizza = lista.length > cores.length
    ? lista.slice(0, CABEM).concat([{
        nome: "Demais custos",
        total: lista.slice(CABEM).reduce((s, g) => s + g.total, 0),
        qtd: lista.slice(CABEM).reduce((s, g) => s + g.qtd, 0),
      }])
    : lista;

  resultado.innerHTML = `
    <div class="fin-secao-titulo" style="margin-top:4px">Resumo por tipo</div>
    <div class="fin-pizza-wrap">
      <div class="fin-pizza-canvas">
        <canvas id="finPizza"></canvas>
        <div class="fin-pizza-centro"><span>Total</span><strong>R$ ${formatarNumeroBR(total, 2)}</strong></div>
      </div>
      <div class="fin-pizza-legenda">
        ${naPizza.map((g, i) => `
          <div class="fin-leg-item">
            <span class="fin-leg-dot" style="background:${cores[i % cores.length]}"></span>
            <span class="fin-leg-nome">${_esc(g.nome)}</span>
            <span class="fin-leg-val">R$ ${formatarNumeroBR(g.total, 2)} <small>${total > 0 ? Math.round((g.total / total) * 100) : 0}%</small></span>
          </div>
        `).join("")}
      </div>
    </div>
    <div class="fin-ranking">
      <div class="fin-secao-titulo">Maiores custos</div>
      ${lista.map((g, i) => `
        <div class="fin-rank-linha">
          <span class="fin-rank-pos">${i + 1}</span>
          <span class="fin-rank-nome">${_esc(g.nome)}</span>
          <span class="fin-rank-val">R$ ${formatarNumeroBR(g.total, 2)}</span>
        </div>
      `).join("")}
    </div>
  `;

  setTimeout(() => {
    const cv = document.getElementById("finPizza");
    if (!cv || typeof Chart === "undefined") return;
    _prepararCanvasGrafico(cv);
    new Chart(cv.getContext("2d"), {
      type: "doughnut",
      data: {
        labels: naPizza.map(g => g.nome),
        datasets: [{ data: naPizza.map(g => g.total), backgroundColor: naPizza.map((_, i) => cores[i % cores.length]), borderWidth: 2, borderColor: "#fff" }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: true,
        cutout: "62%",
        plugins: {
          legend: { display: false },
          tooltip: { callbacks: { label: ctx => ` R$ ${formatarNumeroBR(ctx.parsed, 2)}` } }
        }
      }
    });
  }, 50);
}

function imprimirRelatorioFinanceiro() {
  const { custos, porViveiro } = _finColetarCustos();
  if (!custos.length) { _toastErro("Nenhum custo no período para imprimir."); return; }
  const total = custos.reduce((s, c) => s + Number(c.valor), 0);
  const periodoTxt = (_finPeriodoIni || _finPeriodoFim)
    ? `${_finPeriodoIni ? formatarData(_finPeriodoIni) : "início"} até ${_finPeriodoFim ? formatarData(_finPeriodoFim) : "hoje"}`
    : "Todo o período";
  let cabecalho, linhas, subtitulo;
  if (porViveiro) {
    // Um viveiro: CONSOLIDADO por produto/categoria (não lançamento a lançamento).
    // O detalhe linha-a-linha fica no Histórico de custos; aqui juntamos tudo o
    // que foi gasto com cada item (ex.: "Ração: R$ X", "Pós-larva: R$ Y") para
    // caber em poucas páginas mesmo num ciclo inteiro — antes um cultivo longo
    // saía com 20+ páginas de lançamentos.
    subtitulo = custos[0].viveiroNome || "";
    const grupos = _finGruposCategoria(custos);
    cabecalho = `<tr><th>Produto / categoria</th><th style="text-align:center">Lançamentos</th><th>Valor</th></tr>`;
    linhas = grupos.map(g => `<tr><td>${_esc(g.nome)}</td><td style="text-align:center">${g.qtd}</td><td style="text-align:right">R$ ${formatarNumeroBR(g.total, 2)}</td></tr>`).join("")
      + `<tr class="total-row"><td colspan="2">TOTAL</td><td style="text-align:right">R$ ${formatarNumeroBR(total, 2)}</td></tr>`;
  } else {
    // Todos os viveiros: consolidado por categoria
    subtitulo = "Todos os viveiros";
    const grupos = _finGruposCategoria(custos);
    cabecalho = `<tr><th>Categoria</th><th style="text-align:center">Lançamentos</th><th style="text-align:center">Viveiros</th><th>Valor</th></tr>`;
    linhas = grupos.map(g => `<tr><td>${_esc(g.nome)}</td><td style="text-align:center">${g.qtd}</td><td style="text-align:center">${g.viveiros.size}</td><td style="text-align:right">R$ ${formatarNumeroBR(g.total, 2)}</td></tr>`).join("")
      + `<tr class="total-row"><td colspan="3">TOTAL</td><td style="text-align:right">R$ ${formatarNumeroBR(total, 2)}</td></tr>`;
  }
  const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><title>Relatório financeiro</title>
    <style>body{font-family:Arial,sans-serif;padding:24px;color:#1f2937}h1{color:rgb(6,107,99);font-size:20px;margin-bottom:2px}.sub{color:#6b7280;font-size:13px;margin:0 0 4px}table{width:100%;border-collapse:collapse;margin-top:14px}th,td{padding:8px;border-bottom:1px solid #e5e7eb;font-size:13px;text-align:left}th{background:#f0fdf4}.total-row td{font-weight:700;border-top:2px solid rgb(6,107,99)}</style></head>
    <body><h1>Relatório financeiro</h1><p class="sub">${_esc(subtitulo)}</p><p>Período: ${periodoTxt}</p>
    <table><thead>${cabecalho}</thead>
    <tbody>${linhas}</tbody></table>
    <p class="sub" style="margin-top:14px">Valores consolidados por produto. O detalhamento lançamento a lançamento está no Histórico de custos.</p></body></html>`;
  _imprimirDoc(html);
}


function abrirEncerrarCiclo(index) {
  const viveiro = viveiros[index];
  const area = document.getElementById("area-gestao");

  const hoje = _hojeLocal();

  area.innerHTML = `
    <div class="form-lancamento">
      <div class="form-topo">
        <div class="form-icone-circulo">
          <svg viewBox="0 0 24 24"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>
        </div>
        <span class="form-caption">${abreviarViveiro(viveiro.nome)}</span>
        <h2 class="form-titulo">Encerrar Ciclo</h2>
      </div>
      <div class="form-corpo">
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            <label>Data de encerramento</label>
          </div>
          <input type="date" id="dataEncerramento" value="${hoje}">
        </div>
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
            <label>Produção final</label>
          </div>
          <div class="campo-input-unidade">
            <input type="text" inputmode="decimal" id="producaoFinal" placeholder="Ex: 1000">
            <span class="campo-unidade">kg</span>
          </div>
        </div>
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="M7 21h10"/><path d="M12 3v18"/><path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/></svg>
            <label>Peso médio final</label>
          </div>
          <div class="campo-input-unidade">
            <input type="text" inputmode="decimal" id="pesoFinal" placeholder="Ex: 12">
            <span class="campo-unidade">g</span>
          </div>
        </div>
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
            <label>Preço da despesca final (R$/kg)</label>
          </div>
          <div class="campo-input-unidade">
            <input type="text" inputmode="decimal" id="precoVendaCiclo" placeholder="Ex: 18,00" onblur="formatarMoedaBlur(this)">
            <span class="campo-unidade">R$</span>
          </div>
        </div>
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
            <label>Observações</label>
          </div>
          <input type="text" id="observacoesCiclo" placeholder="Opcional">
        </div>
        <div id="msg-encerrar-erro" style="display:none;color:#ef4444;font-size:13px;margin:4px 0 8px;text-align:center;font-weight:500"></div>
        <button class="botao-salvar botao-alerta" onclick="salvarEncerramentoCiclo(${index})">
          <svg viewBox="0 0 24 24" style="width:18px;height:18px;stroke:white;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><polyline points="17 1 21 5 17 9"/><path d="M3 11V9a4 4 0 0 1 4-4h14"/><polyline points="7 23 3 19 7 15"/><path d="M21 13v2a4 4 0 0 1-4 4H3"/></svg>
          Finalizar ciclo
        </button>
        <div class="separador-ou"><span>ou</span></div>
        <button class="botao-voltar-form" onclick="abrirViveiro(${index})">Voltar</button>
      </div>
    </div>
`;
}

async function salvarEncerramentoCiclo(index) {
  if (_bloqueioViveiro(index)) return;
  const botao = document.querySelector(".botao-salvar");
  if (botao?.disabled) return; // trava contra duplo toque

  const viveiro = viveiros[index];

  const dataEncerramento = document.getElementById("dataEncerramento").value;
  const producaoFinal = parseDecimalBR(document.getElementById("producaoFinal").value);
  const pesoFinal = parseDecimalBR(document.getElementById("pesoFinal").value);
  const precoVenda = parseMoedaBR(document.getElementById("precoVendaCiclo")?.value || "0") || 0;
  const observacoes = document.getElementById("observacoesCiclo").value;

  const erroEncerrar = document.getElementById("msg-encerrar-erro");
  const mostrarErroEncerrar = (msg) => { if (erroEncerrar) { erroEncerrar.textContent = msg; erroEncerrar.style.display = "block"; } };
  if (erroEncerrar) erroEncerrar.style.display = "none";

  if (!dataEncerramento || !(producaoFinal > 0) || !(pesoFinal > 0)) {
    mostrarErroEncerrar("Preencha data de encerramento, e produção final e peso médio final maiores que zero.");
    return;
  }
  const _eDataE = _erroDataCiclo(viveiro, dataEncerramento);
  if (_eDataE) { mostrarErroEncerrar(_eDataE); return; }

  const restaurar = _travarBotao(botao, "Encerrando...");

  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurar(); return; }

  const racoes = viveiro.racoes || [];
  const despescas = viveiro.despescas || [];
  const biometrias = viveiro.biometrias || [];

  const racaoConsumida = racoes.reduce((total, item) => total + item.racao, 0);
  const despescaParcial = despescas.reduce(
    (total, item) => total + item.quantidadeKg,
    0
  );

  const producaoTotal = despescaParcial + producaoFinal;
  const fca = producaoTotal > 0 ? racaoConsumida / producaoTotal : 0;

  // Protege contra tamanho/total povoado ausentes (evita Infinity/NaN no relatório)
  const tamanhoNum = parseFloat(viveiro.tamanho);
  const produtividade = tamanhoNum > 0 ? producaoTotal / tamanhoNum : 0;

  const totalPovoado = parseFloat(String(viveiro.totalPovoado).replace(/\./g, ""));
  // Sobrevivência correta: cada despesca parcial conta com o SEU peso médio,
  // não com o peso final. (Ex.: parcial 200kg@10g = 20.000 animais.)
  const qtdDespescasParciais = despescas.reduce((total, item) => {
    const kg = Number(item.quantidadeKg) || 0;
    const peso = Number(item.pesoMedio || item.gramatura || 0);
    if (kg <= 0 || peso <= 0) return total;
    return total + kg / (peso / 1000);
  }, 0);
  const qtdDespescaFinal = pesoFinal > 0 ? producaoFinal / (pesoFinal / 1000) : 0;
  const quantidadeFinal = qtdDespescasParciais + qtdDespescaFinal; // total de animais produzidos
  const sobrevivencia = totalPovoado > 0 ? (quantidadeFinal / totalPovoado) * 100 : 0;

  const diasCultivo = calcularDiasCultivo(
    viveiro.dataPovoamento,
    dataEncerramento
  );

  const cicloBanco = {
    viveiro_id: viveiro.id,
    user_id: usuario.id,
    nome_viveiro: viveiro.nome,
    laboratorio: viveiro.laboratorio,
    tamanho: viveiro.tamanho,
    total_povoado: viveiro.totalPovoado,
    data_povoamento: viveiro.dataPovoamento,
    data_encerramento: dataEncerramento,
    dias_cultivo: diasCultivo,
    producao_final: producaoFinal,
    despesca_parcial: despescaParcial,
    produtividade: produtividade,
    producao_total: producaoTotal,
    peso_final: pesoFinal,
    racao_consumida: racaoConsumida,
    custo_fixo_rateado: _custoFixoRateado(viveiro.dataPreparacao || viveiro.dataPovoamento, dataEncerramento, viveiro),
    fca: fca,
    sobrevivencia: sobrevivencia,
    observacoes: observacoes,
    preco_venda: precoVenda || null,
    data_preparacao: viveiro.dataPreparacao || null,
    ciclo_id: viveiro.cicloId || null,
    // Persiste o histórico do ciclo para os relatórios continuarem completos
    biometrias_json: biometrias,
    racoes_json: racoes,
    despescas_json: despescas,
  };

  // ═══ Encerramento ATÔMICO via RPC (função encerrar_ciclo no Postgres) ═══
  // Antes, os passos (gravar ciclo, apagar lançamentos, congelar ração, resetar
  // o viveiro) iam soltos: uma queda de internet no meio deixava estado pela
  // metade. Agora vão TODOS numa transação no banco — ou tudo, ou nada. A função
  // também é idempotente por ciclo_id: se a transação commitou mas a resposta se
  // perdeu na volta, tentar de novo não duplica o ciclo. Por isso, num erro aqui,
  // nada mudou no banco (ou já está tudo certo) — é seguro não avançar e o usuário
  // tenta de novo.
  const der = _racaoDerivada(viveiro);
  const iniCiclo = viveiro.dataPreparacao || viveiro.dataPovoamento || null;
  const congelaRacao = !!(der && viveiro.cicloId);
  // Novo ciclo_id para a preparação que começa agora — assim, se outro ciclo
  // iniciar no mesmo dia, os custos não se misturam com o ciclo recém-encerrado.
  const novoCicloIdPrep = _novoCicloId();

  const { data: rpcRes, error } = await supabaseClient.rpc("encerrar_ciclo", {
    p_viveiro: viveiro.id,
    p_ciclo_id: viveiro.cicloId || null,
    p_novo_ciclo_id: novoCicloIdPrep,
    p_data_encerramento: dataEncerramento,
    p_ciclo: cicloBanco,
    p_ini_ciclo: iniCiclo,
    p_racao_valor: congelaRacao ? der.valor : null,
    p_racao_qtd_g: congelaRacao ? der.qtdG : null,
    p_racao_data: congelaRacao ? der.data : null,
  });

  if (error) {
    console.log(error);
    restaurar();
    mostrarErroEncerrar("Erro ao encerrar ciclo: " + (error.message || "tente novamente."));
    return;
  }

  const rpc = rpcRes || {};

  // Atualiza o custo de Ração em memória com o id que a função devolveu (para
  // editar/excluir sem recarregar). Só quando ela realmente congelou o valor.
  if (congelaRacao && rpc.custo_id) {
    viveiro.custos = (viveiro.custos || []).filter(c => !(c.categoria === "Ração" && c.nomeProduto === "Ração" && (c.cicloId || null) === viveiro.cicloId));
    viveiro.custos.push({ id: rpc.custo_id, tipo: "produto", produtoId: null, nomeProduto: "Ração", quantidadeG: der.qtdG, valor: der.valor, categoria: "Ração", data: der.data || dataEncerramento, observacao: null, cicloId: viveiro.cicloId });
  }

  // Montar cicloFinalizado ANTES de zerar o viveiro (para preservar dados no objeto local)
  const cicloFinalizado = {
    // id do banco (vem da função encerrar_ciclo): sem ele, a exclusão trataria o
    // ciclo como só-local e ele reapareceria no próximo carregamento.
    id: rpc.ciclo_id_row || null,
    nomeViveiro: viveiro.nome,
    laboratorio: viveiro.laboratorio,
    tamanho: viveiro.tamanho,
    totalPovoado: viveiro.totalPovoado,
    dataPovoamento: viveiro.dataPovoamento,
    dataEncerramento: dataEncerramento,
    diasCultivo: diasCultivo,
    producaoFinal: producaoFinal,
    despescaParcial: despescaParcial,
    produtividade: produtividade,
    producaoTotal: producaoTotal,
    pesoFinal: pesoFinal,
    racaoConsumida: racaoConsumida,
    fca: fca,
    sobrevivencia: sobrevivencia,
    precoVenda: precoVenda || 0,
    dataPreparacao: viveiro.dataPreparacao || null,
    cicloId: viveiro.cicloId || null,
    // Rateio de custo fixo CONGELADO — o mesmo valor gravado no banco. Sem ele, o
    // relatório recém-encerrado recalculava ao vivo e mudava se o custo mensal
    // fosse alterado na mesma sessão, antes de recarregar (auditoria).
    custoFixoRateado: cicloBanco.custo_fixo_rateado,
    biometrias: [...biometrias],
    racoes: [...racoes],
    despescas: [...despescas],
    // Já está tudo em mãos: o relatório aberto logo abaixo não precisa ir
    // buscar o histórico no servidor.
    historicoCarregado: true,
    observacoes: observacoes,
  };

  // Sucesso total no banco: a função encerrar_ciclo já apagou os lançamentos e
  // resetou o viveiro para "em preparação" na mesma transação. Aqui só espelhamos
  // isso no estado local.
  viveiro.racoes = [];
  viveiro.biometrias = [];
  viveiro.despescas = [];
  viveiro.dataPovoamento = null;
  viveiro.totalPovoado = null;
  viveiro.laboratorio = null;
  viveiro.dataPreparacao = dataEncerramento;
  // Despescou: o "esperando despesca" acabou. Daqui pra frente este viveiro é
  // um viveiro normal, com histórico desde o próximo povoamento. A RPC
  // encerrar_ciclo não conhece esta coluna, então a limpeza vem num update à
  // parte — se ele falhar, o ciclo já está encerrado do mesmo jeito e o pior
  // que acontece é a tela curta aparecer de novo até o próximo carregamento.
  if (viveiro.semHistorico) {
    viveiro.semHistorico = false;
    supabaseClient.from("viveiros").update({ sem_historico: false })
      .eq("id", viveiro.id).eq("user_id", usuario.id)
      .then(({ error }) => { if (error) console.log("limpar sem_historico:", error); });
  }
  // Adota o id de preparação que a RPC confirma ter gravado. Numa repetição
  // após resposta perdida, o banco pode ter guardado o id da PRIMEIRA tentativa;
  // usar o id local (gerado de novo agora) desalinharia o viveiro e faria custos
  // caírem no ciclo errado (#3). Fallback pro id gerado se a RPC antiga não
  // devolver o campo — aí segue o comportamento anterior, sem quebrar.
  viveiro.cicloId = rpc.novo_ciclo_id_atual || novoCicloIdPrep;
  _montarCustoRacaoVirtual(); // ciclo novo começa sem custo de ração derivado

  if (!viveiro.ciclosFinalizados) {
    viveiro.ciclosFinalizados = [];
  }

  viveiro.ciclosFinalizados.push(cicloFinalizado);

  mostrarRelatorioCiclo(index, cicloFinalizado, "viveiro");
}

/* ───────────────────────────────────────────────────────────────────────────
   PARAR E RETOMAR UM VIVEIRO (reforma)

   Só vale para viveiro em PREPARAÇÃO. Viveiro em cultivo não se pausa: tem
   camarão dentro, o funcionário continua indo lá todo dia, e tirá-lo do rateio
   seria mentir. Viveiro vazio já não entra no rateio, então não há o que
   parar.

   Guardado como período, nunca como interruptor — ver _viveiroPausadoEm.
   ─────────────────────────────────────────────────────────────────────────── */

// Dia em que a pausa em aberto começou (ou null se não há).
function _pausaAbertaDe(v) {
  const ps = (v && v.pausas) || [];
  for (let i = ps.length - 1; i >= 0; i--) {
    if (ps[i] && ps[i].de && !ps[i].ate) return ps[i].de;
  }
  return null;
}

// Dias de preparação DESCONTANDO o que ficou parado. Sem isto, um viveiro
// parado há dois meses apareceria como "90 dias em preparação" — número que
// não quer dizer nada e assusta quem olha.
function _diasEmPreparacao(v) {
  if (!v || !v.dataPreparacao) return 0;
  const hoje = _hojeLocal();
  let dias = 0, cur = v.dataPreparacao, guard = 0;
  while (cur <= hoje && guard < 5000) {
    if (!_viveiroPausadoEm(v, cur)) dias++;
    cur = _maAddDias(cur, 1);
    guard++;
  }
  return dias;
}

async function _gravarPausas(index, pausas) {
  const v = viveiros[index];
  const usuario = await pegarUsuarioLogado();
  if (!usuario) return false;
  const { error } = await supabaseClient.from("viveiros")
    .update({ pausas })
    .eq("id", v.id).eq("user_id", usuario.id);
  if (error) {
    console.log(error);
    _toastErro("Erro ao salvar. Tente de novo.");
    return false;
  }
  v.pausas = pausas;
  return true;
}

// Abre e fecha o painel de confirmação, no mesmo padrão do resto do app
// (ver confirmarExcluirViveiro e _maConfirmDesfazer).
function _confirmarPausa(index) {
  const painel = document.getElementById(`prep-confirm-pausa-${index}`);
  if (painel) painel.style.display = painel.style.display === "none" ? "block" : "none";
}

async function _pausarViveiro(index) {
  const v = viveiros[index];
  if (_bloqueioViveiro(index)) return;
  const pausas = [...(v.pausas || []), { de: _hojeLocal(), ate: null }];
  if (await _gravarPausas(index, pausas)) {
    _toastSucesso(`${v.nome} parado para reforma.`);
    mostrarViveiroSemCiclo(index);
  }
}

async function _retomarViveiro(index) {
  const v = viveiros[index];
  if (_bloqueioViveiro(index)) return;
  // Fecha a pausa em aberto ONTEM, não hoje: hoje o viveiro já voltou a
  // trabalhar, então hoje já conta pro rateio.
  //
  // E se ela começou HOJE, some com ela: parar e retomar no mesmo dia é uma
  // pausa de zero dia, ou seja, não houve pausa. Fechando-a em si mesma o dia
  // de hoje ficava marcado como parado e a tela continuava dizendo "parado
  // para reforma" depois de retomar.
  const hoje = _hojeLocal();
  const ontem = _maAddDias(hoje, -1);
  const pausas = (v.pausas || [])
    .filter(p => !(p && p.de && !p.ate && p.de >= hoje))
    .map(p => (p && p.de && !p.ate) ? { de: p.de, ate: ontem } : p);
  if (await _gravarPausas(index, pausas)) {
    _toastSucesso(`${v.nome} voltou para a preparação.`);
    mostrarViveiroSemCiclo(index);
  }
}

function mostrarViveiroSemCiclo(index) {
  const viveiro = viveiros[index];
  const area = document.getElementById("area-gestao");
  const temCicloAnterior = viveiro.ciclosFinalizados && viveiro.ciclosFinalizados.length > 0;

  area.innerHTML = `
    <div class="form-lancamento vsc-tela">
      <div class="vsc-cab">
        <div class="vsc-cab-ico">
          <svg viewBox="0 0 24 24"><path d="M12 2L2 7l10 5 10-5-10-5z"/><path d="M2 17l10 5 10-5"/><path d="M2 12l10 5 10-5"/></svg>
        </div>
        <div class="vsc-cab-txt">
          <h2>${_esc(viveiro.nome)}</h2>
          ${viveiro.tamanho ? `<span>${_fmtHa(viveiro.tamanho)} ha</span>` : ""}
        </div>
      </div>
      ${viveiro.dataPreparacao ? (_viveiroPausadoHoje(viveiro) ? `
      <div class="prep-status prep-status-pausado">
        <div class="prep-status-ico"><svg viewBox="0 0 24 24"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg></div>
        <span class="prep-status-txt"><strong>Parado</strong> para reforma</span>
        <small class="prep-status-desde">desde ${formatarData(_pausaAbertaDe(viveiro))}</small>
      </div>
      <p class="prep-pausa-nota">Enquanto estiver parado, este viveiro não entra na divisão dos custos fixos — nem recebe, nem divide com os outros.</p>
      <button class="botao-salvar" onclick="_executarSalvamento(this, () => _retomarViveiro(${index}))" style="margin-top:4px">
        <svg viewBox="0 0 24 24" style="width:18px;height:18px;stroke:white;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><polygon points="6 4 20 12 6 20 6 4"/></svg>
        Retomar preparação
      </button>
      ` : `
      <div class="prep-status">
        <div class="prep-status-ico"><svg viewBox="0 0 24 24"><path d="M3 3v5h5"/><path d="M3.05 13A9 9 0 1 0 6 5.3L3 8"/><line x1="12" y1="7" x2="12" y2="12"/><line x1="12" y1="12" x2="15" y2="14"/></svg></div>
        <span class="prep-status-txt"><strong>${_diasEmPreparacao(viveiro)} dias</strong> em preparação</span>
        <small class="prep-status-desde">desde ${formatarData(viveiro.dataPreparacao)}</small>
      </div>

      <button class="botao-salvar" onclick="mostrarFormularioReinicio(${index}, 'povoar')" style="margin-top:4px">
        <svg viewBox="0 0 24 24" style="width:18px;height:18px;stroke:white;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><ellipse cx="12" cy="9" rx="9" ry="4"/><path d="M3 9v5c0 2.2 4 4 9 4s9-1.8 9-4V9"/></svg>
        Povoar viveiro
      </button>
      <button class="botao-voltar-form" onclick="abrirLancarCusto(${index})" style="margin-top:8px">
        <svg viewBox="0 0 24 24" style="width:17px;height:17px;stroke:rgb(6,107,99);fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;vertical-align:-3px;margin-right:4px"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
        Lançar custo de preparação
      </button>
      <button class="botao-voltar-form" onclick="verCustosPreparacao(${index})" style="margin-top:8px">
        <svg viewBox="0 0 24 24" style="width:17px;height:17px;stroke:rgb(6,107,99);fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;vertical-align:-3px;margin-right:4px"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>
        Ver custo de preparação
      </button>
      <button class="botao-voltar-form prep-btn-pausar" onclick="_confirmarPausa(${index})" style="margin-top:8px">
        <svg viewBox="0 0 24 24" style="width:16px;height:16px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;vertical-align:-3px;margin-right:5px"><rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/></svg>
        Parar para reforma
      </button>
      <div id="prep-confirm-pausa-${index}" class="prep-confirm-pausa" style="display:none">
        <span>Enquanto estiver parado, este viveiro <b>não entra na divisão dos custos fixos</b> — nem recebe a parte dele, nem divide com os outros. Os dias parados também não contam como preparação.</span>
        <div class="prep-confirm-btns">
          <button class="prep-confirm-nao" onclick="_confirmarPausa(${index})">Cancelar</button>
          <button class="prep-confirm-sim" onclick="_executarSalvamento(this, () => _pausarViveiro(${index}))">Parar</button>
        </div>
      </div>
      `) : `
      <div class="viveiro-sem-ciclo-msg">
        <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
        <span>Nenhum ciclo ativo. Inicie um novo ciclo para começar os lançamentos.</span>
      </div>

      <button class="botao-salvar" onclick="mostrarFormularioReinicio(${index})" style="margin-top:4px">
        <svg viewBox="0 0 24 24" style="width:18px;height:18px;stroke:white;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
        Iniciar novo ciclo
      </button>
      `}

      <button class="botao-voltar-form botao-perigo-outline" onclick="mostrarConfirmExcluirViveiro(${index})" style="margin-top:8px">
        <svg viewBox="0 0 24 24" style="width:16px;height:16px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;vertical-align:-3px;margin-right:6px"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>Excluir viveiro
      </button>

      <div id="confirm-excluir-viveiro-${index}" style="display:none;margin-top:10px;padding:9px 11px;background:#fef2f2;border-radius:10px;border:1px solid #fecaca">
        <p style="margin:0 0 1px;font-size:12px;font-weight:700;color:#dc2626">Excluir "${_esc(viveiro.nome)}"?</p>
        <p style="margin:0 0 7px;font-size:10.5px;color:#7f1d1d;line-height:1.3">Os dados serão desativados (recuperáveis pelo suporte).</p>
        <div style="display:flex;gap:6px">
          <button class="ciclo-btn-excluir" style="flex:1" onclick="excluirViveiro(${index}, this)">Sim, excluir</button>
          <button class="ciclo-btn-relatorio" style="flex:1" onclick="mostrarViveiroSemCiclo(${index})">Cancelar</button>
        </div>
      </div>

      ${temCicloAnterior ? `
      <button class="botao-voltar-form" onclick="mostrarRelatorioCiclo(${index}, viveiros[${index}].ciclosFinalizados[viveiros[${index}].ciclosFinalizados.length - 1], 'viveiro')" style="margin-top:8px">
        📋 Ver relatório do último ciclo
      </button>
      ` : ""}

      <button class="botao-voltar-form" onclick="mostrarListaViveiros(posicaoNaLista(${index}))" style="margin-top:8px">Voltar</button>
    </div>
  `;
}

function mostrarConfirmExcluirViveiro(index) {
  document.getElementById(`confirm-excluir-viveiro-${index}`).style.display = "block";
}

let _relImpCiclo = null;
let _relImpIndex = null;

// Busca o histórico de UM ciclo encerrado — o que ficou de fora da abertura do
// app. Uma vez por ciclo: depois fica na memória.
async function _carregarHistoricoCiclo(ciclo) {
  const usuario = await pegarUsuarioLogado();
  if (!usuario) return false;
  const { data, error } = await supabaseClient
    .from("ciclos")
    .select("biometrias_json, racoes_json, despescas_json")
    .eq("id", ciclo.id).eq("user_id", usuario.id)
    .maybeSingle();
  if (error) { console.log("histórico do ciclo:", error); return false; }

  const d = data || {}; // ciclo antigo, salvo antes de existirem esses campos
  ciclo.biometrias = Array.isArray(d.biometrias_json) ? d.biometrias_json.map(b => ({
    data: b.data, gramatura: Number(b.gramatura),
  })) : [];
  ciclo.racoes = Array.isArray(d.racoes_json) ? d.racoes_json.map(r => ({
    data: r.data, racao: Number(r.racao), nomeRacao: r.nomeRacao || null, tipoRacaoId: r.tipoRacaoId || null,
  })) : [];
  ciclo.despescas = Array.isArray(d.despescas_json) ? d.despescas_json.map(x => ({
    data: x.data, tipo: x.tipo || "Parcial",
    quantidadeKg: Number(x.quantidadeKg), pesoMedio: Number(x.pesoMedio),
    precoKg: x.precoKg != null ? Number(x.precoKg) : null,
  })) : [];
  ciclo.historicoCarregado = true;
  return true;
}

async function mostrarRelatorioCiclo(index, ciclo, origem = "historico") {
  // Sem o histórico o relatório sairia com os gráficos vazios e a tabela de
  // biometrias em branco — então busca antes de desenhar, não depois.
  if (ciclo && ciclo.id && !ciclo.historicoCarregado) {
    const espera = document.getElementById("area-gestao");
    if (espera) espera.innerHTML = `<p class="rel-carregando">Carregando o relatório…</p>`;
    if (!(await _carregarHistoricoCiclo(ciclo))) {
      if (espera) espera.innerHTML = `
        <div class="rel-carregando">Não foi possível carregar o histórico deste ciclo.<br>Verifique a internet e tente de novo.
          <button class="botao-voltar-form" style="margin-top:14px" onclick="mostrarCiclosDoViveiro(${index})">Voltar</button>
        </div>`;
      return;
    }
  }
  _renderRelatorioCiclo(index, ciclo, origem);
}

function _renderRelatorioCiclo(index, ciclo, origem = "historico") {
  const area = document.getElementById("area-gestao");
  _relImpCiclo = ciclo;
  _relImpIndex = index;
  const _serieRel = _seriesCiclo(ciclo);

  // ── Custos (fonte única) e financeiro automático (preços das despescas) ──
  const _cc = _custosCicloAtivo(
    viveiros[index] || { custos: [] }, ciclo.cicloId,
    ciclo.dataPreparacao || ciclo.dataPovoamento, ciclo.dataEncerramento,
    ciclo.custoFixoRateado
  );
  const custoTotal = _cc.total, custoManuais = _cc.totalManuais, rateioFixo = _cc.rateioFixo;

  const producaoTotal = Number(ciclo.producaoTotal) || 0;
  const precoFinal = Number(ciclo.precoVenda) || 0; // preço da despesca final
  const _despRel = ciclo.despescas || [];
  // Receita pela fonte única — a mesma que o ranking e a tela inicial usam.
  // O fallback para registros antigos mora lá dentro.
  const receitaBruta = _receitaDoCiclo(ciclo);
  const temPreco = receitaBruta > 0;
  const precoMedio = producaoTotal > 0 ? receitaBruta / producaoTotal : 0;
  const lucro = receitaBruta - custoTotal;
  const custoPorKg = producaoTotal > 0 ? custoTotal / producaoTotal : 0;

  // Lucro por dia e por mês: o que o viveiro rendeu por dia OCUPADO — da
  // preparação ao encerramento, não só do povoamento. O tanque parado na
  // preparação também é tempo em que ele não pôde render outra coisa, e é
  // isso que torna dois ciclos de durações diferentes comparáveis.
  // Área do viveiro para o lucro/ha. Passa pelo _tamanhoHa porque ciclo antigo
  // pode ter gravado "2,5" como texto — Number("2,5") dá NaN.
  const _haRel = _tamanhoHa(ciclo.tamanho) || 0;

  const diasRendimento = _diasOcupado(ciclo);
  const lucroDia = diasRendimento > 0 ? lucro / diasRendimento : 0;
  const rs = (v) => temPreco ? "R$ " + formatarNumeroBR(v, 2) : "—";

  area.innerHTML = `
    <div class="rc2-report">

      <div class="rc2-head">
        <h2 class="rc2-titulo">RELATÓRIO DE CICLO</h2>
        <div class="rc2-viveiro">${_esc(ciclo.nomeViveiro)}${(() => { const n = _numeroCicloEncerrado(viveiros[index], ciclo); return n ? ` · Ciclo ${n}` : ""; })()}</div>
        <div class="rc2-periodo">${formatarData(ciclo.dataPovoamento)} a ${formatarData(ciclo.dataEncerramento)} · ${ciclo.diasCultivo} dias</div>
      </div>

      <div class="rc2-sec-tit">Informações gerais</div>
      <div class="rc2-grid">
        <div class="rc2-cell"><small>Povoamento</small><b>${formatarData(ciclo.dataPovoamento)}</b></div>
        <!-- O total vem gravado como texto com ponto de milhar ("420.000").
             Number("420.000") lê o ponto como decimal e devolve 420 — o
             relatório mostrava 420 PLs onde eram 420 mil. -->
        <div class="rc2-cell"><small>PLs</small><b>${Number(String(ciclo.totalPovoado || "").replace(/\./g, "") || 0).toLocaleString("pt-BR")}</b></div>
        <div class="rc2-cell"><small>Laboratório</small><b>${_esc(ciclo.laboratorio || "—")}</b></div>
        <div class="rc2-cell"><small>Área</small><b>${_fmtHa(ciclo.tamanho)} ha</b></div>
        ${ciclo.dataPreparacao && ciclo.dataPovoamento ? `<div class="rc2-cell"><small>Preparação</small><b>${calcularDiasCultivo(ciclo.dataPreparacao, ciclo.dataPovoamento)} dias</b></div>` : ""}
        <!-- Fecha a última linha da grade e repete, em tamanho legível, a
             duração do ciclo que no topo aparece bem pequena. -->
        <div class="rc2-cell"><small>Dias de cultivo</small><b>${ciclo.diasCultivo || "—"} dias</b></div>
      </div>

      <div class="rc2-sec-tit">Indicadores produtivos</div>
      <div class="rc2-band">
        <div><b>${formatarNumeroBR(ciclo.produtividade, 0)}</b><small>kg/ha</small><span>Produtividade</span></div>
        <div><b>${formatarNumeroBR(ciclo.pesoFinal, 1)} g</b><span>Peso final</span></div>
        <div><b style="color:${ciclo.sobrevivencia > 0 ? (ciclo.sobrevivencia >= 70 ? "#16a34a" : ciclo.sobrevivencia >= 50 ? "#d97706" : "#dc2626") : "inherit"}">${formatarNumeroBR(ciclo.sobrevivencia, 1)}%</b><span>Sobrevivência</span></div>
        <div><b style="color:${ciclo.fca > 0 ? (ciclo.fca <= 1.5 ? "#16a34a" : ciclo.fca <= 2.0 ? "#d97706" : "#dc2626") : "inherit"}">${formatarNumeroBR(ciclo.fca, 2)}</b><span>FCA</span></div>
      </div>

      <div class="rc2-sec-tit">Resumo operacional</div>
      <div class="rc2-lines">
        <div class="rc2-line"><span>Ração consumida</span><b>${formatarNumeroBR(ciclo.racaoConsumida, 1)} kg</b></div>
        <div class="rc2-line"><span>Despescas parciais</span><b>${formatarNumeroBR(ciclo.despescaParcial, 1)} kg</b></div>
        <div class="rc2-line"><span>Despesca final</span><b>${formatarNumeroBR(ciclo.producaoFinal, 1)} kg</b></div>
        ${custoManuais > 0 ? `<div class="rc2-line"><span>Custos manuais</span><b>R$ ${formatarNumeroBR(custoManuais, 2)}</b></div>` : ""}
        ${rateioFixo > 0 ? `<div class="rc2-line"><span>Rateio de custos fixos</span><b>R$ ${formatarNumeroBR(rateioFixo, 2)}</b></div>` : ""}
        ${custoTotal > 0 ? `<div class="rc2-line rc2-line-total"><span>Custo total</span><b>R$ ${formatarNumeroBR(custoTotal, 2)}</b></div>` : ""}
      </div>

      ${_serieRel.dias.length ? `
      <div class="rc2-sec-tit">Evolução do cultivo</div>
      <div class="rc-graficos">
        <div class="rc-graf-box"><h5>Peso médio (g)</h5><div class="rc-graf-canvas"><canvas id="rcPeso"></canvas></div></div>
        <div class="rc-graf-box"><h5>Consumo acumulado de ração (kg)</h5><div class="rc-graf-canvas"><canvas id="rcRacao"></canvas></div></div>
        <div class="rc-graf-box rc-graf-box-largo"><h5>Biomassa × Ração consumida (kg)</h5><div class="rc-graf-canvas"><canvas id="rcBioRacao"></canvas></div></div>
      </div>
      ` : ""}

      <div class="rc2-sec-tit">Produção e desempenho financeiro</div>
      <div class="rc2-prodfinal"><span>Produção final do ciclo</span><b>${formatarNumeroBR(producaoTotal, 1)} kg</b></div>
      <div class="rc2-fin">
        <div><small>Preço médio</small><b>${temPreco ? "R$ " + formatarNumeroBR(precoMedio, 2) + "/kg" : "—"}</b></div>
        <div><small>Receita bruta</small><b>${rs(receitaBruta)}</b></div>
        <div><small>Lucro líquido</small><b class="${temPreco ? (lucro < 0 ? "rc2-neg" : "rc2-pos") : ""}">${rs(lucro)}</b></div>
        <div><small>Custo por kg</small><b>${custoTotal > 0 ? "R$ " + formatarNumeroBR(custoPorKg, 2) : "—"}</b></div>
        <div><small>Lucro por kg</small><b class="${temPreco && producaoTotal > 0 ? (lucro < 0 ? "rc2-neg" : "rc2-pos") : ""}">${temPreco && producaoTotal > 0 ? "R$ " + formatarNumeroBR(lucro / producaoTotal, 2) : "—"}</b></div>
        <div><small>Lucro por hectare</small><b class="${temPreco && _haRel > 0 ? (lucro < 0 ? "rc2-neg" : "rc2-pos") : ""}">${temPreco && _haRel > 0 ? "R$ " + formatarNumeroBR(lucro / _haRel, 2) : "—"}</b></div>
        <div><small>Lucro por dia</small><b class="${temPreco && diasRendimento > 0 ? (lucro < 0 ? "rc2-neg" : "rc2-pos") : ""}">${temPreco && diasRendimento > 0 ? "R$ " + formatarNumeroBR(lucroDia, 2) : "—"}</b></div>
        <div><small>Lucro por mês</small><b class="${temPreco && diasRendimento > 0 ? (lucro < 0 ? "rc2-neg" : "rc2-pos") : ""}">${temPreco && diasRendimento > 0 ? "R$ " + formatarNumeroBR(lucroDia * 30, 2) : "—"}</b></div>
      </div>
      ${!temPreco
        ? `<p class="rc2-fin-nota">Informe o preço de venda nas despescas (ou no encerramento) para calcular receita e lucro.</p>`
        : (diasRendimento > 0 ? `<p class="rc2-fin-nota">Lucro por dia = lucro líquido ÷ ${diasRendimento} dias de viveiro ocupado${ciclo.dataPreparacao ? " (preparação + cultivo)" : ""}. O lucro por mês é esse valor × 30.</p>` : "")}

      <div class="rc2-acoes">
        <button class="botao-salvar" style="padding:11px 10px;font-size:14px;gap:6px" onclick="gerarRelatorioImpressao()">
          <svg viewBox="0 0 24 24" style="width:15px;height:15px;stroke:white;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>
          Imprimir relatório
        </button>
        ${(ciclo.racoes || []).length ? `
        <button class="botao-voltar-form" style="padding:11px 10px;font-size:14px;display:flex;align-items:center;justify-content:center;gap:8px" onclick="imprimirHistoricoRacaoCiclo()">
          <svg viewBox="0 0 24 24" style="width:15px;height:15px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>
          Imprimir histórico de ração
        </button>` : ""}
        <button class="botao-voltar-form" style="padding:11px 10px;font-size:14px;display:flex;align-items:center;justify-content:center;gap:8px" onclick="abrirCustosDoCicloEncerrado(${index},'${_jsAttr(ciclo.cicloId || "")}','${_jsAttr(origem)}')">
          <svg viewBox="0 0 24 24" style="width:15px;height:15px;stroke:currentColor;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
          Custos deste ciclo
        </button>
        <button class="botao-voltar-form" style="padding:11px 10px;font-size:14px" onclick="${origem === 'viveiro' ? `mostrarViveiroSemCiclo(${index})` : `mostrarCiclosDoViveiro(${index})`}">Voltar</button>
      </div>

    </div>
  `;

  setTimeout(() => _renderGraficosCiclo(_serieRel), 60);
}

// Séries do ciclo para os gráficos — biomassa/FCA estimados descontando as
// despescas parciais reais (cada uma com seu peso médio) até cada data.
// Crescimento médio semanal — FONTE ÚNICA. É o mesmo número que o relatório
// impresso mostra em "Crescimento médio semanal": ganho de peso entre a 1ª e a
// última biometria, trazido para base de 7 dias. Mede a engorda real, sem
// chutar o peso da PL no povoamento.
// Vive aqui, e não copiado dentro de cada tela, porque duas contas parecidas
// para a mesma coisa viram dois números diferentes no primeiro ajuste.
// Dias de viveiro OCUPADO — da preparação ao encerramento, não só do
// povoamento. O tanque em preparação também é tempo em que ele não pôde render
// outra coisa; ignorá-lo inflaria o rendimento de quem prepara devagar.
// Fonte única do lucro por dia: o relatório do ciclo e o ranking usam esta.
function _diasOcupado(ciclo) {
  const ini = ciclo.dataPreparacao || ciclo.dataPovoamento;
  return (ini && ciclo.dataEncerramento)
    ? Math.max(1, calcularDiasCultivo(ini, ciclo.dataEncerramento))
    : (Number(ciclo.diasCultivo) || 0);
}

function _crescSemanalSerie(s) {
  const n = ((s && s.peso) || []).length;
  if (n < 2) return null;
  const dDias = s.dias[n - 1] - s.dias[0];
  if (!(dDias > 0)) return null;
  return (s.peso[n - 1] - s.peso[0]) / dDias * 7;
}

function _crescSemanalCiclo(ciclo) {
  return _crescSemanalSerie(_seriesCiclo(ciclo));
}

function _seriesCiclo(ciclo) {
  const bios = [...(ciclo.biometrias || [])].sort((a, b) => a.data.localeCompare(b.data));
  const racoesSorted = [...(ciclo.racoes || [])].sort((a, b) => a.data.localeCompare(b.data));
  const despescasSorted = [...(ciclo.despescas || [])].sort((a, b) => a.data.localeCompare(b.data));
  const popNum = ciclo.totalPovoado ? Number(String(ciclo.totalPovoado).replace(/\./g, "")) : 0;
  const producaoTotal = Number(ciclo.producaoTotal) || 0;
  const diaDe = d => calcularDiasCultivo(ciclo.dataPovoamento, d);
  const racaoAcumAte = ds => racoesSorted.filter(r => r.data <= ds).reduce((s, r) => s + r.racao, 0);
  // Animais já despescados (parciais) até uma data — cada despesca com seu peso médio
  const qtdDespescadaAte = ds => despescasSorted.filter(d => d.data <= ds).reduce((s, d) => {
    const kg = Number(d.quantidadeKg) || 0;
    const peso = Number(d.pesoMedio || d.gramatura || 0);
    return (kg > 0 && peso > 0) ? s + kg / (peso / 1000) : s;
  }, 0);
  const diasArr = bios.map(b => diaDe(b.data));
  const dias = [], peso = [], cresc = [], biomassa = [], fca = [], racaoAcum = [], obs = [], datas = [];
  bios.forEach((b, i) => {
    const racAcum = racaoAcumAte(b.data);
    const dia = diasArr[i];
    const restante = Math.max(0, popNum - qtdDespescadaAte(b.data));
    const bm = restante * b.gramatura / 1000; // biomassa em pé estimada na data
    datas.push(formatarData(b.data));
    dias.push(dia);
    peso.push(Number(b.gramatura));
    cresc.push(i > 0 ? Number((b.gramatura - bios[i - 1].gramatura).toFixed(2)) : null);
    biomassa.push(Number(bm.toFixed(1)));
    fca.push(Number((bm > 0 ? racAcum / bm : 0).toFixed(2)));
    racaoAcum.push(Number(racAcum.toFixed(1)));
    // Ganho médio por dia no intervalo entre as duas biometrias. Normaliza o
    // crescimento quando as pesagens não são igualmente espaçadas — e, ao
    // contrário de g/semana, não repete a coluna de crescimento quando as
    // biometrias são semanais.
    if (i === 0) {
      obs.push("—");
    } else {
      const dDias = dia - diasArr[i - 1];
      const dPeso = b.gramatura - bios[i - 1].gramatura;
      obs.push(dDias > 0 ? `${(dPeso / dDias).toFixed(2).replace(".", ",")}` : "—");
    }
  });
  // ── Conversão alimentar ao longo do ciclo ────────────────────────────────
  // Base: a sobrevivência FINAL, aplicada como constante desde o início. Não é
  // possível saber quando os animais morreram, e supor uma mortalidade
  // progressiva seria pior: o "ganho de biomassa" de cada período passaria a
  // embutir a morte inventada pela hipótese, inflando o FCA do fim do ciclo e
  // fazendo parecer que a conversão piorou quando talvez só tenha morrido
  // camarão. Com a sobrevivência fixa, o ganho vem apenas do peso subindo —
  // então o FCA do período mede conversão, que é o que se quer diagnosticar.
  // O último ponto usa a despesca final (dado real), e nele o FCA acumulado
  // cai exatamente sobre o FCA do relatório.
  const sobrFinal = (Number(ciclo.sobrevivencia) || 0) / 100;

  // Biomassa estimada em cada biometria, pela MESMA base do FCA acima
  // (sobrevivência final aplicada como constante): vivos × peso médio.
  // Alimenta o gráfico "Biomassa × Ração consumida".
  const biomassaEst = bios.map(b => {
    if (!(sobrFinal > 0) || !(popNum > 0)) return null;
    const vivos = Math.max(0, popNum * sobrFinal - qtdDespescadaAte(b.data));
    return Number((vivos * (Number(b.gramatura) || 0) / 1000).toFixed(1));
  });

  const fcaDias = [], fcaAcum = [], fcaPeriodo = [];
  if (sobrFinal > 0 && popNum > 0) {
    const pontos = bios.map((b, i) => ({ data: b.data, dia: diasArr[i], peso: Number(b.gramatura) }));
    if (ciclo.dataEncerramento && Number(ciclo.pesoFinal) > 0) {
      pontos.push({ data: ciclo.dataEncerramento, dia: diaDe(ciclo.dataEncerramento), peso: Number(ciclo.pesoFinal), fim: true });
    }
    let antRac = null, antProd = null;
    for (const pt of pontos) {
      const kgDespescado = despescasSorted.filter(d => d.data <= pt.data)
        .reduce((s, d) => s + (Number(d.quantidadeKg) || 0), 0);
      // Vivos = povoado × sobrevivência final, menos os que já saíram nas parciais
      const vivos = Math.max(0, popNum * sobrFinal - qtdDespescadaAte(pt.data));
      // Produzido = o que está na água + o que já saiu (também foi produzido)
      const produzido = pt.fim ? producaoTotal : (vivos * pt.peso / 1000 + kgDespescado);
      const rac = racaoAcumAte(pt.data);
      if (produzido <= 0) continue;
      fcaDias.push(pt.dia);
      fcaAcum.push(Number((rac / produzido).toFixed(2)));
      const dRac = antRac === null ? null : rac - antRac;
      const dProd = antProd === null ? null : produzido - antProd;
      // Sem ração no período (ou sem ganho de biomassa) não há conversão a
      // medir: vira lacuna no gráfico, não um zero que pareceria um tombo.
      fcaPeriodo.push((dProd > 0 && dRac > 0) ? Number((dRac / dProd).toFixed(2)) : null);
      antRac = rac; antProd = produzido;
    }
  }

  return { bios, dias, peso, cresc, biomassa, biomassaEst, fca, racaoAcum, obs, datas, popNum, producaoTotal,
           fcaDias, fcaAcum, fcaPeriodo };
}

function _renderGraficosCiclo(serie) {
  if (typeof Chart === "undefined" || !serie.dias.length) return;
  const op = (cor, fill) => ({
    responsive: true, maintainAspectRatio: false,
    plugins: { legend: { display: false } },
    scales: { x: { ticks: { font: { size: 9 }, color: "#9ca3af" }, grid: { display: false } }, y: { beginAtZero: true, ticks: { font: { size: 9 }, color: "#9ca3af" }, grid: { color: "rgba(0,0,0,0.05)" } } },
  });
  const linha = (id, data, cor, fill) => {
    const el = document.getElementById(id); if (!el) return;
    _prepararCanvasGrafico(el);
    new Chart(el.getContext("2d"), { type: "line", data: { labels: serie.dias, datasets: [{ data, borderColor: cor, backgroundColor: fill || "transparent", fill: !!fill, tension: 0.3, pointRadius: 3, pointBackgroundColor: cor, borderWidth: 2 }] }, options: op() });
  };
  // Relatório final: apenas Peso médio e Consumo acumulado de ração (sem
  // gráficos estimados de FCA/biomassa).
  linha("rcPeso", serie.peso, "#16a34a", "rgba(22,163,74,.08)");
  const elR = document.getElementById("rcRacao");
  if (elR) _prepararCanvasGrafico(elR);
  if (elR) new Chart(elR.getContext("2d"), { type: "bar", data: { labels: serie.dias, datasets: [{ data: serie.racaoAcum, backgroundColor: "rgb(6,107,99)" }] }, options: op() });

  // Biomassa × Ração: duas curvas no mesmo eixo (ambas em kg e em ordem de
  // grandeza parecida). Mostra se a ração está acompanhando o crescimento da
  // biomassa — a distância entre as linhas é o FCA acontecendo. A biomassa usa
  // a sobrevivência final como constante (ver nota em _seriesCiclo).
  const elBR = document.getElementById("rcBioRacao");
  if (elBR && (serie.biomassaEst || []).some(v => v !== null)) {
    _prepararCanvasGrafico(elBR);
    const opBR = op();
    opBR.plugins.legend = {
      display: true, position: "bottom",
      labels: { boxWidth: 10, boxHeight: 10, usePointStyle: true, pointStyle: "circle", font: { size: 10 }, color: "#6b7280", padding: 10 },
    };
    new Chart(elBR.getContext("2d"), {
      type: "line",
      data: {
        labels: serie.dias,
        datasets: [
          { label: "Biomassa", data: serie.biomassaEst, borderColor: "#16a34a", backgroundColor: "transparent", fill: false, tension: 0.3, pointRadius: 3, pointBackgroundColor: "#16a34a", borderWidth: 2 },
          { label: "Ração consumida", data: serie.racaoAcum, borderColor: "#dc2626", backgroundColor: "transparent", fill: false, tension: 0.3, pointRadius: 3, pointBackgroundColor: "#dc2626", borderWidth: 2, borderDash: [5, 4] },
        ],
      },
      options: opBR,
    });
  }
}

function gerarRelatorioImpressao() {
  const ciclo = _relImpCiclo;
  const index = _relImpIndex;
  if (!ciclo) { _toastErro("Relatório indisponível."); return; }

  // Preço automático: usa o preço da despesca final (encerramento); cada despesca
  // parcial pode ter o seu próprio preço (tratado abaixo no cálculo da receita).
  const precoKg = Number(ciclo.precoVenda) || 0;

  // ── Custos do ciclo (fonte única: manuais por ciclo_id/janela + rateio fixo) ──
  const custos = _custosManuaisDoCiclo(
    viveiros[index]?.custos, ciclo.cicloId,
    ciclo.dataPreparacao || ciclo.dataPovoamento, ciclo.dataEncerramento
  );
  const custoFixoRateado = (ciclo.custoFixoRateado != null && !isNaN(Number(ciclo.custoFixoRateado)))
    ? Number(ciclo.custoFixoRateado)
    : _custoFixoRateado(ciclo.dataPreparacao || ciclo.dataPovoamento, ciclo.dataEncerramento, viveiros[index]);
  const custoTotal = custos.reduce((s, c) => s + Number(c.valor), 0) + custoFixoRateado;

  // Agrupa por nome normalizado: sem isso, "Análise de água" e "Analise de
  // água" viravam duas fatias separadas, cada uma com metade do percentual.
  const grupos = {};
  const _addGrupo = (rotulo, valor) => {
    const chave = _normNomeCusto(rotulo);
    if (!grupos[chave]) grupos[chave] = { nome: rotulo, total: 0 };
    else grupos[chave].nome = _melhorRotulo(grupos[chave].nome, rotulo);
    grupos[chave].total += Number(valor) || 0;
  };
  custos.forEach(c => _addGrupo(c.tipo === "outro" ? (c.categoria || c.nomeProduto || "Outros") : (c.categoria || "Outros"), c.valor));
  if (custoFixoRateado > 0) _addGrupo("Mão de obra e custos fixos", custoFixoRateado);
  const distLista = Object.values(grupos).sort((a, b) => b.total - a.total);

  // ── Indicadores ──
  const producaoTotal = Number(ciclo.producaoTotal) || 0;
  const custoPorKg = producaoTotal > 0 ? custoTotal / producaoTotal : 0;
  // Receita: cada despesca parcial usa o SEU preço (quando informado), senão o
  // preço geral do relatório. A despesca final usa o preço geral (do encerramento).
  const precoGeral = precoKg;
  const despescasArr = [...(ciclo.despescas || [])];
  const receitaDespescasParciais = despescasArr.reduce((s, d) => {
    const p = Number(d.precoKg) > 0 ? Number(d.precoKg) : precoGeral;
    return s + (Number(d.quantidadeKg) || 0) * p;
  }, 0);
  const producaoFinalKg = Number(ciclo.producaoFinal) || 0;
  const receitaDespescaFinal = producaoFinalKg * precoGeral;
  const receitaBruta = receitaDespescasParciais + receitaDespescaFinal;
  const lucroLiquido = receitaBruta - custoTotal;
  const tamanhoNum = parseFloat(ciclo.tamanho) || 0;
  const temPreco = receitaBruta > 0;

  const fmt = (v, d = 2) => formatarNumeroBR(v, d);
  const rs = (v) => temPreco ? "R$ " + formatarNumeroBR(v, 2) : "—";
  const hoje = new Date();
  const dataEmissao = `${String(hoje.getDate()).padStart(2, "0")}/${String(hoje.getMonth() + 1).padStart(2, "0")}/${hoje.getFullYear()}`;


  // Gráfico de COLUNAS (torre) colorido dos custos, em SVG inline (sem Chart.js).
  const _coresCusto = ["#0b6b63", "#2563eb", "#f59e0b", "#10b981", "#a16207", "#9ca3af", "#ec4899", "#84cc16"];

  /* ═══ A DISCRIMINAÇÃO PRESTA CONTAS DO TOTAL ═══════════════════════════════
     Aqui havia `distLista.slice(0, 6)`, e essa mesma lista cortada alimentava
     o gráfico E a discriminação dos custos. Num ciclo com nove categorias o
     produtor somava as seis impressas, chegava a R$ 15.706,44, e lia
     "Custo total R$ 16.317,31" na linha de baixo — R$ 610,87 sem nada na folha
     que explicasse de onde vinham. O total sempre esteve certo: ele sai de
     `custos` inteiro mais o rateio fixo, e não desta lista.

     Na base, 18 dos 133 ciclos com custo têm mais de seis categorias, e um tem
     dezenove. Não é caso de borda.

     Agora as duas coisas se separam, porque elas têm obrigações diferentes:

     - a DISCRIMINAÇÃO lista TODAS as categorias. Ela é a prestação de contas
       do custo total, e a soma do que está impresso tem de fechar com ele;
     - o GRÁFICO aguenta umas oito colunas antes de virar grade de palitos. O
       que passa disso entra somado como "Demais custos" — mesmo nome e mesmo
       motivo da rosca do painel financeiro, onde "Outros" não serve porque
       muita gente tem uma categoria chamada exatamente assim.
  ═══════════════════════════════════════════════════════════════════════════ */

  /* Centavos. Cada linha sai com duas casas e o total também, mas nem todo
     custo chega aqui com duas: o rateio do custo fixo é dividido por dias do
     mês e por viveiros ativos, e a ração derivada dos lançamentos é quantidade
     vezes preço. Arredondando linha a linha, a conta do produtor pode fechar um
     ou dois centavos abaixo do total impresso — e num relatório que está sendo
     consertado justamente por não fechar, isso reabriria a ferida.

     A sobra em centavos é distribuída entre as categorias de maior resto. Não é
     mudança de fórmula nem de registro: `custoTotal` continua exatamente o que
     era e é ele que vai para custo por kg e lucro líquido. O que se ajusta é o
     último centavo de cada LINHA IMPRESSA, em no máximo um centavo cada. */
  const _distExibida = (() => {
    if (!distLista.length) return [];
    const alvoCent = Math.round(custoTotal * 100);
    const itens = distLista.map((d) => {
      const exato = (Number(d.total) || 0) * 100;
      const piso = Math.floor(exato + 1e-6);
      return { nome: d.nome, cent: piso, resto: exato - piso };
    });
    let sobra = alvoCent - itens.reduce((s, d) => s + d.cent, 0);
    const porResto = itens.map((_, i) => i)
      .sort((a, b) => itens[b].resto - itens[a].resto || a - b);
    for (let k = 0; sobra > 0 && k < porResto.length; k++, sobra--) itens[porResto[k]].cent++;
    return itens.map((d) => ({ nome: d.nome, total: d.cent / 100 }));
  })();

  const _NO_GRAFICO = _coresCusto.length;          // oito colunas, oito cores
  const _COR_DEMAIS = "#6b7280";                   // fora da paleta, de propósito
  const _temDemais = _distExibida.length > _NO_GRAFICO;
  const _qtdDemais = _temDemais ? _distExibida.length - (_NO_GRAFICO - 1) : 0;
  const _itensCusto = _temDemais
    ? _distExibida.slice(0, _NO_GRAFICO - 1).concat([{
        nome: "Demais custos",
        total: _distExibida.slice(_NO_GRAFICO - 1).reduce((s, g) => s + g.total, 0),
      }])
    : _distExibida;
  // Cor de cada linha da discriminação: a da SUA coluna. As que foram somadas
  // em "Demais custos" recebem a cor dessa coluna, para a lista continuar sendo
  // a chave do gráfico em vez de um arco-íris que não corresponde a nada.
  const _corCusto = (i) => (_temDemais && i >= _NO_GRAFICO - 1) ? _COR_DEMAIS : _coresCusto[i % _coresCusto.length];
  /* Lista longa entra em modo compacto, em dois níveis, como a torre de peso já
     faz com o tamanho da fonte. Isto não é enfeite: é o que mantém o documento
     numa folha A4 agora que a lista não é mais cortada.

     Medido em PDF de verdade, em A4, não estimado. Altura do documento com 14
     biometrias (ciclo longo, pesagem semanal), que é o caso mais apertado:

        6 categorias  → 1.010 px   (A4 tem 1.123)
       19 categorias  → 1.144 px   sem estes dois níveis: virava duas folhas
       19 categorias  → 1.104 px   com eles

     Acima de ~22 categorias o relatório passa para duas folhas. Fica assim, e
     está dito no documento: imprimir em duas folhas é honesto, esconder
     R$ 610,87 de custo não era. O maior ciclo da base tem 19 categorias. */
  const _legNivel = _distExibida.length > 14 ? 2 : _distExibida.length > 8 ? 1 : 0;
  const _legFs = [10.5, 9, 8.5][_legNivel];
  const _legPad = ["2px", "0.5px", "0"][_legNivel];
  // Nível 0 não declara line-height: fica exatamente como era, para o relatório
  // de quem tem seis categorias sair igual ao de antes, pixel por pixel.
  const _legLh = [null, 1.3, 1.15][_legNivel];
  const _legPonto = [9, 7, 6][_legNivel];
  const _gCustos = (() => {
    if (!_itensCusto.length) return `<p style="color:#999;font-size:11px;margin-top:6px">Nenhum custo lançado neste ciclo.</p>`;
    const W = 300, H = 100, padB = 16, padT = 14;
    // Pelo maior item, não pelo primeiro: "Demais custos" entra no fim da lista
    // e costuma ser maior que a última categoria individual — somando três ou
    // quatro, chega a passar da maior de todas. Lendo só o primeiro, essa coluna
    // era desenhada acima do topo do desenho, cortada e sem o rótulo de %.
    const max = Math.max(..._itensCusto.map(d => Number(d.total) || 0), 1);
    const n = _itensCusto.length;
    const bw = Math.min(40, (W - 10) / n - 8);
    const gap = ((W - 10) - bw * n) / (n + 1);
    const bars = _itensCusto.map((d, i) => {
      const h = Math.max(1, (d.total / max) * (H - padB - padT));
      const x = 5 + gap + i * (bw + gap);
      const y = (H - padB) - h;
      const pct = custoTotal > 0 ? Math.round(d.total / custoTotal * 100) : 0;
      return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${_corCusto(i)}"/><text x="${(x + bw / 2).toFixed(1)}" y="${(y - 3).toFixed(1)}" font-size="8" fill="#555" text-anchor="middle">${pct}%</text>`;
    }).join("");
    return `<svg viewBox="0 0 ${W} ${H}"><line x1="5" y1="${H - padB}" x2="${W - 5}" y2="${H - padB}" stroke="#ddd"/>${bars}</svg>`;
  })();
  // TODAS as categorias, sempre: é esta lista que presta contas do custo total.
  const _legCustos = _distExibida.map((d, i) => `<div class="cst" style="font-size:${_legFs}px;padding:${_legPad} 0${_legLh ? `;line-height:${_legLh}` : ""}"><span style="width:${_legPonto}px;height:${_legPonto}px;background:${_corCusto(i)}"></span><span class="cst-nome">${_esc(d.nome)}</span><b>R$ ${fmt(d.total, 2)}</b></div>`).join("");

  const _numCiclo = viveiros[index] ? _numeroCicloEncerrado(viveiros[index], ciclo) : null;
  const _tituloViv = `${_esc(ciclo.nomeViveiro || "")}${_numCiclo ? ` &middot; Ciclo ${_numCiclo}` : ""}`;

  // Resumo técnico ENXUTO (2-3 frases) — preenche o espaço ao lado do gráfico.
  const _resumoTec = (() => {
    const p = [];
    p.push(`Ciclo de ${ciclo.diasCultivo} dias, sobrevivência de ${fmt(ciclo.sobrevivencia, 1)}% e FCA de ${fmt(ciclo.fca, 2)}.`);
    p.push(`Produção de ${fmt(producaoTotal, 1)} kg (${fmt(ciclo.produtividade, 0)} kg/ha), a um custo de R$ ${fmt(custoPorKg, 2)}/kg.`);
    if (temPreco) p.push(lucroLiquido >= 0 ? `Resultado positivo, lucro de ${rs(lucroLiquido)}.` : `Resultado negativo, prejuízo de R$ ${fmt(Math.abs(lucroLiquido), 2)}.`);
    else p.push(`Preço de venda não informado — sem cálculo de resultado.`);
    return p.join(" ");
  })();

  // ── Semáforo de indicadores (mesmos limites do painel do ciclo) ──
  const _corSobre = ciclo.sobrevivencia > 0 ? (ciclo.sobrevivencia >= 70 ? "#16a34a" : ciclo.sobrevivencia >= 50 ? "#d97706" : "#dc2626") : "inherit";
  const _corFca = ciclo.fca > 0 ? (ciclo.fca <= 1.5 ? "#16a34a" : ciclo.fca <= 2.0 ? "#d97706" : "#dc2626") : "inherit";
  const _corLucro = temPreco ? (lucroLiquido >= 0 ? "#16a34a" : "#dc2626") : "inherit";

  // ── Histórico de biometria: tabela + torre do peso + crescimento semanal ──
  const _sBio = _seriesCiclo(ciclo);
  // Ciclo longo (ex.: 130 dias, pesagem semanal) chega a ~13-14 biometrias: a
  // tabela entra em modo compacto pra não estourar a página de impressão.
  const _bioMuitas = _sBio.bios.length > 8;
  const _bioLinhas = _sBio.bios.map((b, i) =>
    `<tr><td>${_sBio.datas[i]}</td><td>${_sBio.dias[i]}</td><td><b>${fmt(_sBio.peso[i], 1)}</b></td><td>${_sBio.obs[i] === "—" ? "—" : _sBio.obs[i] + " g"}</td></tr>`
  ).join("");
  // Crescimento médio semanal (mesma conta do ranking no relatório geral).
  const _cresSemanal = _crescSemanalSerie(_sBio);
  // Torre do peso médio: uma coluna por biometria, verde escurecendo conforme o
  // peso sobe (progressão), com o peso em cima e o dia de cultivo embaixo.
  const _gBio = (() => {
    const n = _sBio.peso.length;
    if (n < 1) return `<p style="color:#999;font-size:11px;margin-top:6px">Sem biometrias registradas neste ciclo.</p>`;
    const W = 300, H = 110, padB = 18, padT = 13;
    const max = Math.max(..._sBio.peso, 1);
    const bw = Math.min(40, (W - 10) / n - 8);
    const gap = ((W - 10) - bw * n) / (n + 1);
    const verde = (t) => {
      const a = [159, 213, 205], b = [11, 107, 99]; // #9fd5cd → #0b6b63
      const c = a.map((v, k) => Math.round(v + (b[k] - v) * t));
      return `rgb(${c[0]},${c[1]},${c[2]})`;
    };
    // O peso aparece em cima de TODA barra; com muita biometria ele só encolhe
    // pra não embolar. O dia embaixo aparece de 2 em 2 quando há muitas colunas.
    const fsPeso = n > 10 ? 6 : n > 8 ? 7 : 8;
    const mostraDia = (i) => n <= 10 || i % 2 === 0 || i === n - 1;
    const bars = _sBio.peso.map((p, i) => {
      const h = Math.max(1, (p / max) * (H - padB - padT));
      const x = 5 + gap + i * (bw + gap);
      const y = (H - padB) - h;
      const cor = n > 1 ? verde(i / (n - 1)) : "#0b6b63";
      const cx = (x + bw / 2).toFixed(1);
      return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="${cor}"/>` +
        `<text x="${cx}" y="${(y - 3).toFixed(1)}" font-size="${fsPeso}" fill="#555" text-anchor="middle">${fmt(p, 1)}</text>` +
        (mostraDia(i) ? `<text x="${cx}" y="${(H - padB + 11).toFixed(1)}" font-size="8" fill="#999" text-anchor="middle">D${_sBio.dias[i]}</text>` : "");
    }).join("");
    return `<svg viewBox="0 0 ${W} ${H}"><line x1="5" y1="${H - padB}" x2="${W - 5}" y2="${H - padB}" stroke="#ddd"/>${bars}</svg>`;
  })();

  const htmlEnxuto = `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8">
<title>Relatório de Ciclo — ${_esc(ciclo.nomeViveiro || "")}</title>
<style>
  @page { size: A4; margin: 0; }
  * { box-sizing: border-box; }
  body { font-family: "Segoe UI", Arial, Helvetica, sans-serif; color: #1a1a1a; margin: 0; padding: 16px 30px; font-size: 12px; }
  .cab { text-align: center; border-bottom: 2px solid #0b6b63; padding-bottom: 9px; }
  .cab .marca { font-size: 11px; font-weight: 800; color: #0b6b63; letter-spacing: .1em; }
  .cab h1 { font-size: 18px; font-weight: 700; margin: 4px 0 2px; }
  .cab .sub { font-size: 11.5px; color: #555; }
  .cab .sub b { color: #1a1a1a; }
  h2 { font-size: 11px; font-weight: 700; color: #0b6b63; text-transform: uppercase; letter-spacing: .05em; margin: 11px 0 5px; padding-bottom: 3px; border-bottom: 1px solid #d8dcdb; }
  table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
  td { padding: 3px 4px; border-bottom: 1px solid #eee; }
  td.lbl { color: #555; width: 52%; }
  td.val { text-align: right; font-weight: 700; }
  .cols { display: flex; gap: 30px; }
  .cols > div { flex: 1; }
  .ind { display: grid; grid-template-columns: repeat(4, 1fr); border: 1px solid #d8dcdb; }
  .ind > div { padding: 7px 6px; text-align: center; border-right: 1px solid #d8dcdb; }
  .ind > div:last-child { border-right: none; }
  .ind small { display: block; font-size: 9px; color: #555; text-transform: uppercase; }
  .ind b { display: block; font-size: 16px; font-weight: 800; margin-top: 3px; }
  svg { width: 100%; height: auto; display: block; }
  .custos td.bar { width: 32%; }
  .trilho { height: 6px; background: #eee; border-radius: 2px; overflow: hidden; }
  .fill { height: 100%; background: #0b6b63; border-radius: 2px; }
  .custos td.pct { text-align: right; color: #555; width: 13%; }
  .concl { font-size: 11.5px; line-height: 1.6; color: #333; text-align: justify; margin-top: 4px; }
  .bio-tab td, .bio-tab th { font-size: 11px; }
  .bio-tab th { color: #555; font-size: 9px; text-transform: uppercase; letter-spacing: .03em; text-align: right; padding: 4px; border-bottom: 1px solid #d8dcdb; }
  .bio-tab th:first-child { text-align: left; }
  .bio-tab td { padding: 3px 4px; text-align: right; border-bottom: 1px solid #f0f0f0; }
  .bio-tab td:first-child { text-align: left; color: #555; }
  .bio-compacta td, .bio-compacta th { font-size: 9.5px; padding: 2.5px 4px; }
  .bio-cresc { display: flex; align-items: center; justify-content: space-between; margin-top: 6px; padding: 6px 2px 0; border-top: 1px solid #d8dcdb; }
  .bio-cresc span { font-size: 10.5px; color: #0b6b63; font-weight: 700; text-transform: uppercase; letter-spacing: .03em; }
  .bio-cresc b { font-size: 16px; color: #0b6b63; font-weight: 800; }
  .cst { display: flex; align-items: center; gap: 7px; border-bottom: 1px solid #f0f0f0; }
  .cst > span:first-child { border-radius: 2px; flex-shrink: 0; }
  .cst-nome { flex: 1; color: #333; }
  .rodape { margin-top: 12px; padding-top: 7px; border-top: 1px solid #d8dcdb; display: flex; justify-content: space-between; font-size: 10px; color: #999; }
</style></head><body>
  <div class="cab">
    <div class="marca">WA AQUA GESTÃO</div>
    <h1>Relatório de Ciclo — ${_tituloViv}</h1>
    <div class="sub">${formatarData(ciclo.dataPovoamento)} a ${formatarData(ciclo.dataEncerramento)} &middot; <b>${ciclo.diasCultivo} dias de cultivo</b></div>
  </div>
  <div class="cols">
    <div>
      <h2>Dados do ciclo</h2>
      <table>
        <tr><td class="lbl">Povoamento</td><td class="val">${formatarData(ciclo.dataPovoamento)}</td></tr>
        <tr><td class="lbl">Encerramento</td><td class="val">${formatarData(ciclo.dataEncerramento)}</td></tr>
        <tr><td class="lbl">PLs povoadas</td><td class="val">${Number(String(ciclo.totalPovoado || "").replace(/\./g, "") || 0).toLocaleString("pt-BR")}</td></tr>
        <tr><td class="lbl">Laboratório</td><td class="val">${_esc(ciclo.laboratorio || "-")}</td></tr>
        <tr><td class="lbl">Área</td><td class="val">${fmt(tamanhoNum, 1)} ha</td></tr>
      </table>
    </div>
    <div>
      <h2>Produção</h2>
      <table>
        <tr><td class="lbl">Produção total</td><td class="val">${fmt(producaoTotal, 1)} kg</td></tr>
        <tr><td class="lbl">Peso médio final</td><td class="val">${fmt(ciclo.pesoFinal, 1)} g</td></tr>
        <tr><td class="lbl">Produtividade</td><td class="val">${fmt(ciclo.produtividade, 0)} kg/ha</td></tr>
        <tr><td class="lbl">Ração consumida</td><td class="val">${fmt(ciclo.racaoConsumida, 1)} kg</td></tr>
        <tr><td class="lbl">Sobrevivência</td><td class="val">${fmt(ciclo.sobrevivencia, 1)} %</td></tr>
      </table>
    </div>
  </div>
  <h2>Indicadores finais</h2>
  <div class="ind">
    <div><small>Produtividade</small><b>${fmt(ciclo.produtividade, 0)}</b></div>
    <div><small>Peso final</small><b>${fmt(ciclo.pesoFinal, 1)} g</b></div>
    <div><small>Sobrevivência</small><b style="color:${_corSobre}">${fmt(ciclo.sobrevivencia, 1)}%</b></div>
    <div><small>FCA</small><b style="color:${_corFca}">${fmt(ciclo.fca, 2)}</b></div>
  </div>
  <div class="cols" style="margin-top:4px">
    <div>
      <h2>Resultado financeiro</h2>
      <table>
        <tr><td class="lbl">Receita bruta</td><td class="val">${rs(receitaBruta)}</td></tr>
        <tr><td class="lbl">Custo total</td><td class="val">R$ ${fmt(custoTotal, 2)}</td></tr>
        <tr><td class="lbl">Preço médio de venda</td><td class="val">${temPreco ? "R$ " + fmt(precoGeral, 2) + "/kg" : "—"}</td></tr>
        <tr><td class="lbl">Custo por kg</td><td class="val">R$ ${fmt(custoPorKg, 2)}</td></tr>
        <tr><td class="lbl">Lucro líquido</td><td class="val" style="color:${_corLucro}">${rs(lucroLiquido)}</td></tr>
      </table>
      <h2>Resumo técnico</h2>
      <p class="concl">${_resumoTec}</p>
    </div>
    <div>
      <h2>Custos do ciclo</h2>
      ${_gCustos}
      ${_temDemais ? `<p style="font-size:8.5px;color:#777;margin:3px 0 0;text-align:center">Coluna cinza: demais custos &mdash; as ${_qtdDemais} categorias menores, discriminadas abaixo uma a uma.</p>` : ""}
      <div style="margin-top:8px">${_legCustos}<div style="display:flex;justify-content:space-between;font-size:11px;font-weight:800;color:#0b6b63;padding-top:5px;margin-top:2px;border-top:1px solid #d8dcdb"><span>Custo total</span><span>R$ ${fmt(custoTotal, 2)}</span></div></div>
    </div>
  </div>
  <div class="cols" style="margin-top:4px">
    <div>
      <h2>Histórico de biometria</h2>
      <table class="bio-tab${_bioMuitas ? " bio-compacta" : ""}">
        <thead><tr><th>Data</th><th>Dia</th><th>Peso (g)</th><th>Ganho/dia</th></tr></thead>
        <tbody>${_bioLinhas || `<tr><td colspan="4" style="text-align:center;color:#999">Sem biometrias registradas.</td></tr>`}</tbody>
      </table>
      ${_cresSemanal != null ? `<div class="bio-cresc"><span>Crescimento médio semanal</span><b>${fmt(_cresSemanal, 2)} g/sem</b></div>` : ""}
    </div>
    <div>
      <h2>Evolução do peso médio (g)</h2>
      ${_gBio}
    </div>
  </div>
  <div class="rodape">
    <span>WA Aqua Gestão — Tecnologia para aquicultura</span>
    <span>Emitido em ${dataEmissao}</span>
  </div>
</body></html>`;

  _imprimirDoc(htmlEnxuto);
}

// ═══════════════════════════════════════════════════════════════════════════
//  MANEJO AUTOMÁTICO (protocolos por viveiro)
// ═══════════════════════════════════════════════════════════════════════════

const _MA_DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];

function _maYmd(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function _maParse(s) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}
function _maAddDias(s, n) {
  const d = _maParse(s); d.setDate(d.getDate() + n); return _maYmd(d);
}

// ─── CÁLCULO DOS CUSTOS FIXOS MENSAIS ─────────────────────────────────────────
// Cada custo fixo tem um valor mensal. O sistema rateia esse valor por dia
// entre os viveiros que estavam ativos (em preparação OU em cultivo) em cada
// data, e acumula a parcela de cada viveiro ao longo do seu ciclo.

function _custoFixoMensalTotal() {
  const hoje = _hojeLocal();
  return custosFixos.reduce((s, c) => s + (_custoFixoValeNaData(c, hoje) ? (Number(c.valorMensal) || 0) : 0), 0);
}
// Um custo fixo vale numa data se já tinha começado e ainda não terminou.
// Desativar passa a gravar uma data de fim: assim o funcionário que trabalhou
// junho e julho continua contando nesses meses, em vez de sumir do cultivo
// inteiro. Registros antigos, desativados antes de existir data de fim, mantêm
// o comportamento anterior (ficam fora de todas as datas).
function _custoFixoValeNaData(c, ymd) {
  if (c.dataInicio && ymd && c.dataInicio > ymd) return false; // ainda não começou
  if (c.dataFim && ymd && ymd > c.dataFim) return false;       // já encerrou
  if (!c.dataFim && c.ativo === false) return false;           // legado sem data de fim
  return true;
}

// Soma mensal dos custos vigentes numa data
function _custoFixoMensalNaData(ymd) {
  return custosFixos.reduce((s, c) =>
    _custoFixoValeNaData(c, ymd) ? s + (Number(c.valorMensal) || 0) : s, 0);
}
// Dias reais do mês civil de uma data (28/29/30/31)
function _diasNoMes(ymd) {
  const [y, m] = ymd.split("-").map(Number);
  return new Date(y, m, 0).getDate(); // dia 0 do mês seguinte = último dia do mês m
}
// FUNÇÃO-BASE do rateio diário (fonte única): valor mensal ÷ dias reais do mês
// ÷ viveiros ativos no dia. Sem arredondar aqui — o arredondamento é só na exibição.
function _rateioFixoDia(valorMensal, ymd, nAtivos) {
  return nAtivos > 0 ? (Number(valorMensal) || 0) / _diasNoMes(ymd) / nAtivos : 0;
}
function _custoFixoDiaTotalNaData(ymd) {
  return _custoFixoMensalNaData(ymd) / _diasNoMes(ymd);
}

/*
 * PAUSA DE VIVEIRO (reforma)
 *
 * Guardado como PERÍODOS, não como um interruptor, e a diferença não é
 * preciosismo: o rateio do custo fixo não é gravado em lugar nenhum — ele é
 * recalculado do zero, dia a dia, toda vez que alguém abre a tela. Com um
 * campo "pausado: sim", pausar hoje apagaria o viveiro de TODOS os dias
 * anteriores, e o custo de ciclos já encerrados (já impressos, já mostrados ao
 * cliente) mudaria sozinho. Com [{de, ate}], cada dia do passado continua
 * sabendo se o viveiro estava parado NAQUELE dia.
 *
 * "ate" nulo = pausa em aberto, vale até hoje.
 */
function _viveiroPausadoEm(v, ymd) {
  const ps = (v && v.pausas) || [];
  for (const p of ps) {
    if (!p || !p.de || p.de > ymd) continue;
    if (!p.ate || ymd <= p.ate) return true;
  }
  return false;
}

function _viveiroPausadoHoje(v) {
  return _viveiroPausadoEm(v, _hojeLocal());
}

// Quantos viveiros estavam ativos (preparação ou cultivo) numa data (YYYY-MM-DD)
function _viveirosAtivosNaData(ymd, hojeYmd) {
  let n = 0;
  for (const v of viveiros) {
    // Parado naquele dia (reforma): não recebe rateio e, principalmente, não
    // entra no divisor. Se entrasse, ele barateava o custo fixo de quem estava
    // produzindo — e ninguém veria, porque não dá erro, só dá número errado.
    if (_viveiroPausadoEm(v, ymd)) continue;
    // Ciclo atual em andamento (preparação ou cultivo)
    const ini = v.dataPreparacao || v.dataPovoamento;
    if (ini && ini <= ymd && ymd <= hojeYmd) { n++; continue; }
    // Ciclos já finalizados desse viveiro (períodos passados)
    const teve = (v.ciclosFinalizados || []).some(cf => {
      const ci = cf.dataPreparacao || cf.dataPovoamento;
      return ci && cf.dataEncerramento && ci <= ymd && ymd <= cf.dataEncerramento;
    });
    if (teve) n++;
  }
  return n;
}

/*
 * Custo fixo rateado acumulado para UM viveiro no período [iniYmd, fimYmd].
 *
 * O `viveiro` não é enfeite: sem ele, um viveiro parado para reforma saía do
 * DIVISOR (não barateava mais o custo dos outros) mas continuava RECEBENDO a
 * parte dele, porque a função só conhecia a janela de datas. Os dias em que
 * ESTE viveiro esteve parado valem zero para ele.
 *
 * Sem o parâmetro a conta é a de antes — nenhum dia é pulado.
 */
function _custoFixoRateado(iniYmd, fimYmd, viveiro) {
  if (!iniYmd || !fimYmd || iniYmd > fimYmd) return 0;
  if (!custosFixos.some(c => c.dataFim || c.ativo !== false)) return 0;
  const hoje = _hojeLocal();
  let total = 0, cur = iniYmd, guard = 0;
  while (cur <= fimYmd && guard < 5000) {
    const mensalNoDia = _custoFixoMensalNaData(cur); // soma dos custos que já valiam nesse dia
    if (mensalNoDia > 0 && !(viveiro && _viveiroPausadoEm(viveiro, cur))) {
      total += _rateioFixoDia(mensalNoDia, cur, _viveirosAtivosNaData(cur, hoje));
    }
    cur = _maAddDias(cur, 1);
    guard++;
  }
  return total;
}

// Igual ao _custoFixoRateado, mas SEPARADO por item (funcionário, energia,
// limpeza…): acumula a parcela diária de CADA custo fixo no seu próprio balde.
// Como cada parcela é valorMensal/dias/ativos, a soma dos itens bate exatamente
// com o total do _custoFixoRateado. Devolve [{ nome, categoria, valor }] ordenado
// do maior para o menor.
function _custoFixoRateadoPorItem(iniYmd, fimYmd, viveiro) {
  if (!iniYmd || !fimYmd || iniYmd > fimYmd) return [];
  if (!custosFixos.some(c => c.dataFim || c.ativo !== false)) return [];
  const hoje = _hojeLocal();
  const acc = new Map(); // chave do custo fixo -> { nome, categoria, valor }
  let cur = iniYmd, guard = 0;
  while (cur <= fimYmd && guard < 5000) {
    const nAtivos = _viveirosAtivosNaData(cur, hoje);
    if (nAtivos > 0 && !(viveiro && _viveiroPausadoEm(viveiro, cur))) {
      for (const cf of custosFixos) {
        if (!_custoFixoValeNaData(cf, cur)) continue;
        const parcela = _rateioFixoDia(cf.valorMensal, cur, nAtivos);
        if (parcela <= 0) continue;
        const chave = cf.id || cf.nome;
        // A `chave` SAI junto com o item. Antes o acumulador agrupava por ela
        // e devolvia só os valores, jogando fora a identificação — e aí o
        // extrato mostrava "Mão de obra · R$ 320" sem ter como saber QUAL
        // custo fixo gerou aquilo, então não dava para oferecer editar.
        const at = acc.get(chave) || {
          chave,
          nome: cf.nome || _custoFixoCatLabel(cf.categoria),
          categoria: _custoFixoCatLabel(cf.categoria),
          valor: 0,
        };
        at.valor += parcela;
        acc.set(chave, at);
      }
    }
    cur = _maAddDias(cur, 1);
    guard++;
  }
  return [...acc.values()].filter(x => x.valor > 0.005).sort((a, b) => b.valor - a.valor);
}

/*
 * ABRIR O CUSTO FIXO A PARTIR DA LINHA DO EXTRATO
 *
 * No extrato, a linha "Mão de obra · R$ 320" não é um lançamento: é a FATIA
 * daquele viveiro no custo fixo do mês. Não existe editar o rateio — o que
 * se edita é o custo fixo que o gerou, e a fatia se recalcula sozinha.
 *
 * Por isso aqui a chave vira índice em custosFixos e a tela que abre é a
 * mesma de sempre. O produtor não precisa saber dessa diferença; precisa
 * tocar no número errado e chegar onde se conserta.
 *
 * Quando não acha, AVISA. O caso real é o ciclo encerrado: o rateio dele
 * fica congelado no histórico, e o custo fixo que o originou pode ter sido
 * apagado meses atrás. Abrir o formulário vazio ali seria pior que o aviso.
 */
function abrirCustoFixoPelaChave(chaveEnc) {
  // Chega codificada, como todas as chaves que viajam dentro de um onclick
  // (ver _encArg). Sem o decode, "Mão de obra" chegaria "M%C3%A3o%20de%20obra"
  // e nunca casaria com o cadastro — o menu abriria o aviso de "não está mais
  // cadastrado" justamente nos custos que existem.
  const alvo = decodeURIComponent(String(chaveEnc || ""));
  const i = (custosFixos || []).findIndex(c => String(c.id || c.nome) === alvo);
  if (i < 0) {
    // _toastErro, e nao mostrarErro: esta ultima NAO EXISTE como funcao
    // global — e so uma variavel local dentro de salvarCustoFixo. Chamar
    // aqui quebrava calado em vez de avisar.
    _toastErro("Este custo fixo não está mais cadastrado. Veja em Custos fixos.");
    return;
  }
  abrirFormCustoFixo(i);
}

// Rótulo amigável da categoria
function _custoFixoCatLabel(cat) {
  return ({ mao_de_obra: "Mão de obra", energia: "Energia", aluguel: "Aluguel", agua: "Água", manutencao: "Manutenção", outro: "Outro" })[cat] || "Outro";
}

// Custos MANUAIS (reais) que pertencem a um ciclo. Casam pelo ciclo_id quando
// ambos têm; senão (legados sem ciclo_id, criados antes do backfill) usam a
// janela de datas [ini, fim]. Corrige a regressão em que o backfill deu ciclo_id
// ao viveiro mas os custos antigos ficaram null e sumiam do filtro exato.
function _custosManuaisDoCiclo(custos, cicloId, iniYmd, fimYmd) {
  const dentroJanela = (c) => (!iniYmd || !fimYmd) ? true : (c.data >= iniYmd && c.data <= fimYmd);
  return (custos || []).filter(c => {
    if (cicloId && c.cicloId) return c.cicloId === cicloId; // ambos têm id casa exato
    return dentroJanela(c);                                  // legado/sem id janela de datas
  });
}

// FONTE ÚNICA dos custos de um ciclo: manuais válidos + custo fixo rateado.
// Alimenta o card "Custo parcial", o "Custo por kg", o relatório do ciclo e a
// impressão — garantindo o mesmo valor em todos os pontos para a mesma janela.
// rateioCongelado: valor gravado no encerramento. O rateio é recalculado a
// partir dos custos fixos ATUAIS, então desativar um funcionário ou reajustar
// um salário reescrevia o custo de ciclos já fechados — o mesmo relatório dava
// número diferente a cada dia. Ciclo encerrado é registro histórico: usa o
// valor congelado quando existe, e só recalcula para os ciclos antigos que
// fecharam antes deste campo passar a ser gravado.
function _custosCicloAtivo(viveiro, cicloId, iniYmd, fimYmd, rateioCongelado) {
  const manuais = _custosManuaisDoCiclo(viveiro.custos, cicloId, iniYmd, fimYmd);
  const totalProdutos = manuais.filter(c => c.tipo === "produto").reduce((s, c) => s + Number(c.valor), 0);
  const totalOutros = manuais.filter(c => c.tipo !== "produto").reduce((s, c) => s + Number(c.valor), 0);
  const totalManuais = totalProdutos + totalOutros;
  const rateioFixo = (rateioCongelado !== null && rateioCongelado !== undefined && !isNaN(Number(rateioCongelado)))
    ? Number(rateioCongelado)
    : _custoFixoRateado(iniYmd, fimYmd, viveiro);
  return { manuais, totalProdutos, totalOutros, totalManuais, rateioFixo, total: totalManuais + rateioFixo };
}

async function salvarProtocolos(index) {
  if (_bloqueioViveiro(index)) return;
  const usuario = await pegarUsuarioLogado();
  if (!usuario) return false;
  const { error } = await supabaseClient.from("viveiros")
    .update({ protocolos: viveiros[index].protocolos || [] })
    .eq("id", viveiros[index].id).eq("user_id", usuario.id);
  if (error) { console.log(error); _toastErro("Erro ao salvar (rode o SQL da coluna protocolos): " + error.message); return false; }
  return true;
}

// Fila dos lançamentos automáticos. "Já lancei isso?" e "grava" são dois passos
// com uma ida ao servidor no meio. Se duas rotinas correm juntas — a varredura
// que roda ao abrir o app e o salvar de um protocolo, por exemplo — as duas
// consultam antes de qualquer uma gravar, as duas acham que não existe, e o
// custo entra DUPLICADO. A fila garante que uma termine antes da outra começar.
let _maFila = Promise.resolve();
function _maSerial(fn) {
  const proximo = _maFila.then(fn, fn);
  _maFila = proximo.then(() => {}, () => {}); // a fila nunca "quebra" por um erro
  return proximo;
}

// Devolve "ok" (lançou), "pulado" (nada a fazer / já existia) ou "erro" (falhou
// no banco). Quem chama PRECISA distinguir os dois últimos: tratar erro como
// "pulado" fazia a varredura semanal marcar o dia como resolvido e nunca mais
// tentar — o custo desaparecia em silêncio quando a internet oscilava.
function _lancarCustoAuto(index, produto, quantidadeG, data, obs) {
  return _maSerial(() => _lancarCustoAutoSerial(index, produto, quantidadeG, data, obs));
}

async function _lancarCustoAutoSerial(index, produto, quantidadeG, data, obs) {
  if (!quantidadeG || quantidadeG <= 0) return "pulado";
  const observacao = obs || "Automático";
  // Não repete o mesmo lançamento automático: mesmo produto, mesma data e mesma
  // origem. Comparar a observação inteira (e não só o prefixo "Automático")
  // permite que um protocolo semanal e um atrelado à ração usem o mesmo produto
  // no mesmo dia sem que um anule o outro.
  const jaTem = (viveiros[index].custos || []).some(c =>
    c.data === data && c.produtoId === produto.id && (c.observacao || "") === observacao);
  if (jaTem) return "pulado";
  const usuario = await pegarUsuarioLogado();
  if (!usuario) return "erro";
  const valor = (produto.custoPorGrama || 0) * quantidadeG;
  // Marca o ciclo ativo. Sem isto, o custo automático sem ciclo caía na janela
  // de datas e, quando um ciclo encerrava e outro começava no MESMO dia, era
  // contado nos dois (auditoria). Custo manual já leva ciclo_id — agora igual.
  const cicloId = viveiros[index].cicloId || null;
  const { data: salvo, error } = await supabaseClient.from("custos").insert([{
    user_id: usuario.id, viveiro_id: viveiros[index].id, tipo: "produto",
    produto_id: produto.id, nome_produto: produto.nome, quantidade_g: quantidadeG,
    valor, categoria: produto.categoria, data, observacao, ciclo_id: cicloId,
  }]).select();
  if (error) { console.log(error); return "erro"; }
  if (!salvo || !salvo.length) return "erro"; // RLS pode barrar sem devolver erro
  if (!viveiros[index].custos) viveiros[index].custos = [];
  viveiros[index].custos.push({ id: salvo[0].id, tipo: "produto", produtoId: produto.id, nomeProduto: produto.nome, quantidadeG, valor, categoria: produto.categoria, data, observacao, cicloId });
  return "ok";
}

// Remove os custos que os protocolos de ração geraram numa data. Necessário
// porque a dose é proporcional aos kg lançados: se o lançamento de ração é
// corrigido ou apagado, o custo derivado dele tem de acompanhar — senão fica
// cobrando pela quantidade antiga, ou órfão no ciclo.
function _removerCustosAutoRacao(index, data) {
  // Entra na mesma fila dos lançamentos: apagar enquanto outro lançamento está
  // gravando deixaria um custo órfão (ou apagaria o que acabou de entrar).
  return _maSerial(() => _removerCustosAutoRacaoSerial(index, data));
}

async function _removerCustosAutoRacaoSerial(index, data) {
  const v = viveiros[index];
  const alvos = (v.custos || []).filter(c => c.data === data && (c.observacao || "") === "Automático (ração)");
  if (!alvos.length) return true;
  const usuario = await pegarUsuarioLogado();
  if (!usuario) return false;
  const ids = alvos.map(c => c.id).filter(Boolean);
  if (ids.length) {
    const { error } = await supabaseClient.from("custos").delete().in("id", ids).eq("user_id", usuario.id);
    if (error) { console.log(error); return false; }
  }
  v.custos = (v.custos || []).filter(c => !alvos.includes(c));
  return true;
}

// Dispara ao lançar ração (tipo "racao") — dose por kg de ração
async function _aplicarProtocolosRacao(index, racaoKg, data) {
  const prots = (viveiros[index].protocolos || []).filter(p => p.ativo && p.tipo === "racao");
  const wd = _maParse(data).getDay();
  const aplicados = [];
  const falhas = [];
  for (const p of prots) {
    if (p.inicio && data < p.inicio) continue;
    if (Array.isArray(p.dias) && p.dias.length > 0 && !p.dias.includes(wd)) continue;
    const produto = produtos.find(pr => pr.id === p.produtoId);
    if (!produto) continue;
    const quantidadeG = (Number(p.dosePorKgG) || 0) * racaoKg;
    const r = await _lancarCustoAuto(index, produto, quantidadeG, data, "Automático (ração)");
    if (r === "ok") aplicados.push({ nome: produto.nome, quantidadeG, valor: (produto.custoPorGrama || 0) * quantidadeG });
    else if (r === "erro") falhas.push(produto.nome); // "pulado" = já existia, não é falha
  }
  return { aplicados, falhas };
}

// Aplica um protocolo de ração aos lançamentos de ração já existentes.
// Retorna { n: quantos custos criou, valor: soma, pulados: já existentes, total: rações no período }
async function _aplicarProtocoloRacaoRetroativo(index, prot) {
  const produto = produtos.find(pr => pr.id === prot.produtoId);
  if (!produto) return { n: 0, valor: 0, pulados: 0, total: 0 };
  const v = viveiros[index];
  const minData = prot.inicio || v.dataPovoamento || "0000-00-00";
  const racoes = (v.racoes || []).filter(r => r.data >= minData && r.racao > 0).sort((a, b) => a.data.localeCompare(b.data));
  let n = 0, valor = 0, pulados = 0;
  for (const r of racoes) {
    const wd = _maParse(r.data).getDay();
    if (Array.isArray(prot.dias) && prot.dias.length > 0 && !prot.dias.includes(wd)) continue;
    const jaTem = (v.custos || []).some(c => c.data === r.data && c.produtoId === produto.id && (c.observacao || "").startsWith("Automático"));
    if (jaTem) { pulados++; continue; }
    const quantidadeG = (Number(prot.dosePorKgG) || 0) * r.racao;
    const res = await _lancarCustoAuto(index, produto, quantidadeG, r.data, "Automático (ração)");
    if (res === "ok") { n++; valor += (produto.custoPorGrama || 0) * quantidadeG; }
  }
  return { n, valor, pulados, total: racoes.length };
}

// Põe em dia os protocolos semanais.
// indexAlvo definido = roda só naquele viveiro (é o caso quando o usuário acaba
// de salvar ou ativar um manejo: o manejo pertence àquele viveiro, então não faz
// sentido disparar lançamento automático nos outros).
// indexAlvo indefinido = varredura de todos ao abrir o app (põe em dia).
// Teto de dias por protocolo numa única varredura, para o app não travar quando
// alguém abre depois de meses. O que sobrar é avisado e continua na próxima vez.
const _MA_MAX_DIAS_VARREDURA = 400;
let _maPreviaIndex = 0; // viveiro do formulário aberto, usado pela prévia de custo

// Uma varredura por vez. A da abertura do app roda em segundo plano; se o
// usuário ativa ou salva um manejo enquanto ela corre, a segunda varredura
// esperava nada e lançava os mesmos dias de novo. Aqui a segunda espera a
// primeira: quando começa, a marca de progresso já está em dia e ela não repete
// nada. Fila própria (separada da dos lançamentos) para não travar a si mesma.
let _maVarredura = Promise.resolve();
function aplicarProtocolosSemanais(indexAlvo) {
  const proximo = _maVarredura.then(
    () => _varrerProtocolosSemanais(indexAlvo),
    () => _varrerProtocolosSemanais(indexAlvo));
  _maVarredura = proximo.then(() => {}, () => {});
  return proximo;
}

async function _varrerProtocolosSemanais(indexAlvo) {
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const hojeStr = _maYmd(hoje);
  const aSalvar = [];
  let _maLancados = 0, _maFalhou = false, _maTruncou = false;
  const soUm = Number.isInteger(indexAlvo);
  const ini = soUm ? indexAlvo : 0;
  const fim = soUm ? indexAlvo + 1 : viveiros.length;
  for (let index = ini; index < fim; index++) {
    const v = viveiros[index];
    if (!v) continue;
    if (!v.dataPovoamento) continue;
    // Viveiro fora do plano é somente leitura: não lança custo automático nele.
    if (_viveiroForaDoLimite(index)) continue;
    const prots = (v.protocolos || []).filter(p => p.ativo && ((p.tipo === "semanal" && Array.isArray(p.dias) && p.dias.length) || (p.tipo === "quinzenal" && p.inicio)));
    let alterou = false;
    for (const p of prots) {
      const produto = produtos.find(pr => pr.id === p.produtoId);
      if (!produto) continue;
      let inicio = p.ultimoLancamento ? _maAddDias(p.ultimoLancamento, 1) : v.dataPovoamento;
      if (inicio < v.dataPovoamento) inicio = v.dataPovoamento;
      if (p.inicio && inicio < p.inicio) inicio = p.inicio;
      let cur = _maParse(inicio);
      const ultimoDia = _maParse(hojeStr); // nome próprio: `fim` é o limite do laço de viveiros
      // Marca de progresso: só avança até o último dia REALMENTE resolvido. Se um
      // lançamento falha (internet, permissão), o laço para ali e a marca fica no
      // dia anterior — assim a próxima abertura do app tenta de novo.
      let ultimoOk = p.ultimoLancamento || null;
      let diasVaridos = 0;
      while (cur <= ultimoDia) {
        if (diasVaridos++ >= _MA_MAX_DIAS_VARREDURA) { _maTruncou = true; break; }
        const ds = _maYmd(cur);
        if (_maAplicacaoNaData(p, ds, cur.getDay())) {
          const r = await _lancarCustoAuto(index, produto, Number(p.quantidadeG) || 0, ds, p.tipo === "quinzenal" ? "Automático (quinzenal)" : "Automático (semanal)");
          if (r === "erro") { _maFalhou = true; break; }
          if (r === "ok") _maLancados++;
        }
        ultimoOk = ds;
        cur.setDate(cur.getDate() + 1);
      }
      if (ultimoOk && p.ultimoLancamento !== ultimoOk) { p.ultimoLancamento = ultimoOk; alterou = true; }
    }
    if (alterou) aSalvar.push(index);
  }
  for (const idx of aSalvar) await salvarProtocolos(idx);

  // Nada de corte silencioso: se algo ficou pendente, o usuário fica sabendo.
  if (_maFalhou) {
    _toastErro("Alguns lançamentos automáticos não foram salvos. Serão tentados de novo quando você abrir o app com internet.");
  } else if (_maTruncou) {
    _toastErro("Havia muitos dias em atraso no manejo automático. Parte foi lançada agora; abra o app novamente para continuar.");
  }
  return { lancados: _maLancados, falhou: _maFalhou, truncou: _maTruncou };
}

function _maAplicacaoNaData(p, data, diaSemana) {
  if (p.tipo === "semanal") return p.dias.includes(diaSemana);
  if (p.tipo !== "quinzenal" || !p.inicio || data < p.inicio) return false;
  // As duas datas ISO representam dias civis em UTC, inclusive na virada do ano.
  const dias = (Date.parse(data) - Date.parse(p.inicio)) / 86400000;
  return dias % 14 === 0;
}

function _maResumoProtocolo(p) {
  const dias = (p.dias || []).map(d => _MA_DIAS[d]).join(", ");
  const desde = p.inicio ? ` · desde ${formatarData(p.inicio)}` : "";
  if (p.tipo === "racao") {
    const doseTxt = (p.doseModo === "pct" && p.dosePct)
      ? `${formatarNumeroBR(p.dosePct, 2)}% da ração`
      : `${formatarNumeroBR(p.dosePorKgG, 2)} g por kg de ração`;
    return `${doseTxt} · ${dias || "todos os dias"}${desde}`;
  }
  return `${formatarNumeroBR(p.quantidadeG, 0)} g · ${dias || "—"}${desde}`;
}

// O que o manejo automático já lançou no ciclo ABERTO do viveiro.
//
// Fonte única: a tela conta por aqui e o "desfazer" apaga por aqui. Se cada um
// tivesse seu próprio filtro, o produtor leria "18 lançamentos", mandaria
// apagar, e sumiria outra coisa — ou sobraria lançamento que ele achou que
// tinha ido embora. Função pura -> tem teste.
function _maLancamentosDoCiclo(viveiro) {
  if (!viveiro) return [];
  const iniCiclo = viveiro.dataPreparacao || viveiro.dataPovoamento || "";
  return (viveiro.custos || []).filter(c =>
    (c.observacao || "").startsWith("Automático") &&
    ((viveiro.cicloId && c.cicloId) ? c.cicloId === viveiro.cicloId : (!iniCiclo || String(c.data || "") >= iniCiclo)));
}

function abrirManejoAutomatico(index) {
  const viveiro = viveiros[index];
  const area = document.getElementById("area-gestao");
  const prots = viveiro.protocolos || [];

  // O que o manejo já lançou neste ciclo — sem isso o produtor não tinha como
  // saber se os protocolos estavam realmente funcionando nem quanto custaram.
  const lancados = _maLancamentosDoCiclo(viveiro);
  const totalLancado = lancados.reduce((s, c) => s + (Number(c.valor) || 0), 0);

  area.innerHTML = `
    <h3 class="titulo-secao">Manejo automático — ${abreviarViveiro(viveiro.nome)}</h3>
    <div class="cfg-wrap">
      <p class="cfg-secao-desc">Produtos lançados automaticamente neste viveiro. Os lançamentos viram custos e podem ser editados/excluídos no histórico de custos.
      Pausar interrompe os lançamentos enquanto estiver pausado; excluir um protocolo não apaga o que já foi lançado — para isso use "Desfazer estes lançamentos".</p>
      ${produtos.length === 0 ? `<div class="viveiro-sem-ciclo-msg"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg><span>Cadastre um produto em Insumos antes de criar um protocolo.</span></div>` : ""}
      ${lancados.length > 0 ? `<div class="ma-resumo">
        <span>${lancados.length} lançamento${lancados.length !== 1 ? "s" : ""} automático${lancados.length !== 1 ? "s" : ""} neste ciclo</span>
        <b>R$ ${formatarNumeroBR(totalLancado, 2)}</b>
      </div>
      <button class="ma-desfazer" onclick="_maConfirmDesfazer(${index})">Desfazer estes lançamentos</button>
      <div id="ma-confirm-desfazer-${index}" class="ma-confirm" style="display:none">
        <p>Isto apaga <b>${lancados.length} lançamento${lancados.length !== 1 ? "s" : ""}</b>, somando
        <b>R$ ${formatarNumeroBR(totalLancado, 2)}</b>, do histórico de custos deste ciclo. Não tem como voltar atrás.</p>
        <p class="ma-confirm-nota">Os protocolos ficam como estão. O que já passou não volta a ser lançado;
        do próximo dia em diante eles seguem normalmente. Para parar de lançar, pause ou exclua o protocolo.</p>
        <div class="ma-confirm-acoes">
          <button class="botao-voltar-form botao-perigo-outline" onclick="_maDesfazerLancamentos(${index}, this)">Sim, apagar tudo</button>
          <button class="botao-voltar-form" onclick="_maConfirmDesfazer(${index})">Cancelar</button>
        </div>
      </div>` : ""}
      <div class="ma-lista">
        ${prots.length === 0 ? `<p class="ma-vazio">Nenhum protocolo configurado.</p>` : prots.map(p => {
          const prod = produtos.find(pr => pr.id === p.produtoId);
          const orfao = !prod; // produto foi excluído dos Insumos
          return `<div class="ma-item ${p.ativo && !orfao ? "" : "ma-inativo"}${orfao ? " ma-orfao" : ""}">
            <div class="ma-item-info">
              <span class="ma-item-nome">${_esc(prod ? prod.nome : (p.nomeProduto || "Produto removido"))}${orfao ? ` <span class="ma-badge-alerta">produto excluído</span>` : ""}</span>
              <span class="ma-item-regra">${orfao
                ? "Não está lançando — o produto saiu dos Insumos. Edite para escolher outro, ou exclua o protocolo."
                : `${p.tipo === "racao" ? "Atrelado à ração" : p.tipo === "quinzenal" ? "A cada 14 dias" : "Programado semanal"} · ${_maResumoProtocolo(p)}`}</span>
            </div>
            <div class="ma-item-acoes">
              ${orfao ? "" : `<button class="ma-toggle ${p.ativo ? "on" : ""}" onclick="toggleProtocolo(${index},'${_jsAttr(p.id)}', this)" title="${p.ativo ? "Pausar" : "Ativar"}"><span></span></button>`}
              <button class="ma-btn-ic" onclick="abrirFormProtocolo(${index},'${_jsAttr(p.id)}')">✏️</button>
              <button class="ma-btn-ic" onclick="excluirProtocolo(${index},'${_jsAttr(p.id)}', this)">🗑️</button>
            </div>
          </div>`;
        }).join("")}
      </div>
      ${produtos.length > 0 ? `<button class="botao-salvar" style="margin-top:12px" onclick="abrirFormProtocolo(${index})"><svg viewBox="0 0 24 24" style="width:18px;height:18px;stroke:white;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg> Adicionar produto automático</button>` : ""}
      <button class="botao-voltar-form" style="margin-top:10px" onclick="abrirViveiro(${index})">Voltar</button>
    </div>
  `;
}

function _maConfirmDesfazer(index) {
  const painel = document.getElementById(`ma-confirm-desfazer-${index}`);
  if (painel) painel.style.display = painel.style.display === "none" ? "block" : "none";
}

/*
 * Apaga de uma vez tudo que o manejo automático lançou no ciclo aberto.
 *
 * Por que existe: até aqui, desfazer um manejo que entrou errado (dose trocada,
 * protocolo criado por engano) era caçar lançamento por lançamento no histórico
 * de custos. Num ciclo de quatro meses com dois produtos, são mais de cem.
 *
 * O que NÃO faz, de propósito: não mexe nos protocolos nem na marca de
 * progresso deles. Zerar a marca faria a varredura relançar amanhã tudo que o
 * produtor acabou de apagar — desfazer que se desfaz sozinho. Quem quer parar
 * de lançar pausa ou exclui o protocolo, e a tela diz isso.
 */
async function _maDesfazerLancamentos(index, botao) {
  if (_bloqueioViveiro(index)) return;
  if (botao?.disabled) return;              // trava contra duplo toque
  const restaurar = _travarBotao(botao, "Apagando...");

  // Entra na mesma fila dos lançamentos: apagar enquanto um protocolo está
  // gravando deixaria o custo novo órfão, fora da conta que o produtor viu.
  const r = await _maSerial(() => _maDesfazerSerial(index));

  if (r.apagados > 0) {
    _toastSucesso(`${r.apagados} lançamento${r.apagados !== 1 ? "s" : ""} apagado${r.apagados !== 1 ? "s" : ""}.`);
  }
  if (!r.ok) {
    restaurar();
    // Parcial é o caso perigoso: o produtor precisa saber que sobrou coisa,
    // senão fecha a tela achando que limpou tudo.
    _toastErro(r.apagados > 0
      ? `Apaguei ${r.apagados}, mas o resto não foi. Confira a conexão e tente de novo.`
      : "Não deu para apagar. Confira a conexão e tente de novo.");
  }
  abrirManejoAutomatico(index);             // redesenha com a conta nova
}

async function _maDesfazerSerial(index) {
  const v = viveiros[index];
  const alvos = _maLancamentosDoCiclo(v);
  if (!alvos.length) return { ok: true, apagados: 0 };

  const usuario = await pegarUsuarioLogado();
  if (!usuario) return { ok: false, apagados: 0 };

  const ids = alvos.map(c => c.id).filter(Boolean);
  // Em lotes: um ciclo longo com dois protocolos diários passa de 200 custos, e
  // 200 ids num .in() estouram o tamanho da URL. O lote some do banco e da
  // memória junto, então uma falha no meio deixa a tela contando certo o que
  // ainda resta.
  const LOTE = 50;
  const apagadosIds = new Set();
  for (let i = 0; i < ids.length; i += LOTE) {
    const fatia = ids.slice(i, i + LOTE);
    const { error } = await supabaseClient
      .from("custos").delete().in("id", fatia).eq("user_id", usuario.id);
    if (error) {
      console.log(error);
      _maEsquecerCustos(v, apagadosIds);
      return { ok: false, apagados: apagadosIds.size };
    }
    fatia.forEach(id => apagadosIds.add(id));
  }

  _maEsquecerCustos(v, apagadosIds);
  return { ok: true, apagados: apagadosIds.size };
}

// Tira da memória só o que o banco confirmou. Nunca apagar da memória antes da
// resposta: numa falha, o custo sumia da tela e continuava lá no banco.
function _maEsquecerCustos(viveiro, idsApagados) {
  if (!viveiro || !idsApagados.size) return;
  viveiro.custos = (viveiro.custos || []).filter(c => !idsApagados.has(c.id));
}

async function toggleProtocolo(index, protId, botao) {
  if (_bloqueioViveiro(index)) return;
  if (botao?.disabled) return; // evita duplo toque (ativar/pausar em sequência)
  const p = (viveiros[index].protocolos || []).find(x => x.id === protId);
  if (!p) return;
  // Chavinha: só desabilita (sem trocar o conteúdo, senão o desenho do switch some)
  if (botao) botao.disabled = true;
  const liberar = () => { if (botao) botao.disabled = false; };
  const marcaAntes = p.ultimoLancamento;
  p.ativo = !p.ativo;
  // Ao RETOMAR, a varredura recomeçaria no dia seguinte ao último lançamento —
  // ou seja, lançaria retroativamente todo o período em que ficou pausado, e o
  // produtor pagaria por aplicações que não fez. Pausar tem que significar
  // "não lançar nesses dias", então a marca de progresso pula para ontem e a
  // retomada começa hoje.
  if (p.ativo) p.ultimoLancamento = _maAddDias(_hojeLocal(), -1);
  const ok = await salvarProtocolos(index);
  if (!ok) { p.ativo = !p.ativo; p.ultimoLancamento = marcaAntes; liberar(); return; } // desfaz na memória
  // Ao ATIVAR um manejo semanal, põe em dia os lançamentos — só deste viveiro.
  if (p.ativo && (p.tipo === "semanal" || p.tipo === "quinzenal")) await aplicarProtocolosSemanais(index);
  abrirManejoAutomatico(index); // redesenha a tela — a chavinha nova já vem liberada
}

async function excluirProtocolo(index, protId, botao) {
  if (_bloqueioViveiro(index)) return;
  if (botao?.disabled) return;
  _travarBotao(botao, "…");
  viveiros[index].protocolos = (viveiros[index].protocolos || []).filter(x => x.id !== protId);
  await salvarProtocolos(index);
  abrirManejoAutomatico(index);
}

function abrirFormProtocolo(index, protId) {
  const viveiro = viveiros[index];
  _maPreviaIndex = index;
  const p = protId ? (viveiro.protocolos || []).find(x => x.id === protId) : null;
  const tipo = p ? p.tipo : "racao";
  const _protDoseModo = (p && p.tipo === "racao" && p.doseModo === "pct") ? "pct" : "gkg";
  const diasSel = p && p.dias ? p.dias : [];
  const area = document.getElementById("area-gestao");
  area.innerHTML = `
    <h3 class="titulo-secao">${p ? "Editar protocolo" : "Novo protocolo"}</h3>
    <div class="cfg-wrap">
      <div class="campo-form">
        <div class="campo-label"><svg class="campo-icone" viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg><label>Produto</label></div>
        <select id="protProduto" onchange="_protPrevia()">
          ${produtos.map(pr => `<option value="${pr.id}" ${p && p.produtoId === pr.id ? "selected" : ""}>${_esc(pr.nome)} (${_esc(pr.categoria)})</option>`).join("")}
        </select>
      </div>
      <div class="campo-form">
        <div class="campo-label"><svg class="campo-icone" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/></svg><label>Tipo de lançamento</label></div>
        <select id="protTipo" onchange="_protToggleTipo()">
          <option value="racao" ${tipo === "racao" ? "selected" : ""}>Atrelado à ração (por kg)</option>
          <option value="semanal" ${tipo === "semanal" ? "selected" : ""}>Programado (dias da semana)</option>
          <option value="quinzenal" ${tipo === "quinzenal" ? "selected" : ""}>Quinzenal (a cada 14 dias)</option>
        </select>
      </div>

      <div id="prot-racao" style="display:${tipo === "racao" ? "block" : "none"}">
        <div class="campo-form">
          <div class="campo-label"><svg class="campo-icone" viewBox="0 0 24 24"><path d="M3 11h18M5 11a7 7 0 0 0 14 0"/></svg><label>Como calcular a dose</label></div>
          <select id="protDoseModo" onchange="_protToggleDose()">
            <option value="gkg" ${_protDoseModo !== "pct" ? "selected" : ""}>Gramas por kg de ração (g/kg)</option>
            <option value="pct" ${_protDoseModo === "pct" ? "selected" : ""}>Porcentagem da ração (%)</option>
          </select>
        </div>
        <div class="campo-form" id="prot-dose-gkg" style="display:${_protDoseModo === "pct" ? "none" : "block"}">
          <div class="campo-label"><svg class="campo-icone" viewBox="0 0 24 24"><path d="M3 11h18M5 11a7 7 0 0 0 14 0"/></svg><label>Dose por kg de ração (g)</label></div>
          <input type="text" inputmode="decimal" id="protDosePorKg" step="any" oninput="_protPrevia()" placeholder="Ex: 5" value="${_protDoseModo !== "pct" && p && p.tipo === "racao" ? (p.dosePorKgG ?? "") : ""}">
          <p class="rc-print-dica">Ex.: 5 g de produto para cada kg de ração lançada.</p>
        </div>
        <div class="campo-form" id="prot-dose-pct" style="display:${_protDoseModo === "pct" ? "block" : "none"}">
          <div class="campo-label"><svg class="campo-icone" viewBox="0 0 24 24"><line x1="19" y1="5" x2="5" y2="19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/></svg><label>Porcentagem da ração (%)</label></div>
          <input type="text" inputmode="decimal" id="protDosePct" step="any" oninput="_protPrevia()" placeholder="Ex: 2" value="${_protDoseModo === "pct" && p ? (p.dosePct ?? "") : ""}">
          <p class="rc-print-dica">Ex.: 2% 2 g de produto para cada 100 g de ração.</p>
        </div>
      </div>

      <div id="prot-semanal" style="display:${tipo !== "racao" ? "block" : "none"}">
        <div class="campo-form">
          <div class="campo-label"><svg class="campo-icone" viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg><label>Quantidade por aplicação (g)</label></div>
          <input type="text" inputmode="decimal" id="protQtd" step="any" oninput="_protPrevia()" placeholder="Ex: 250" value="${p && p.tipo !== "racao" ? p.quantidadeG : ""}">
        </div>
      </div>

      <div class="ma-previa" id="prot-previa"></div>
      <div id="prot-dias" style="display:${tipo === "quinzenal" ? "none" : "block"}">
      <div class="campo-label" style="margin-bottom:6px"><label>Dias da semana</label></div>
      <div class="ma-dias">
        ${_MA_DIAS.map((d, i) => `<button type="button" class="ma-dia ${diasSel.includes(i) ? "sel" : ""}" data-dia="${i}" onclick="this.classList.toggle('sel'); _protPrevia()">${d}</button>`).join("")}
      </div>
      <p class="rc-print-dica" id="prot-dias-dica">Atrelado à ração: deixe vazio para aplicar sempre que lançar ração. Programado: selecione os dias.</p>
      </div>

      <div class="campo-form" style="margin-top:12px">
        <div class="campo-label"><svg class="campo-icone" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg><label for="protInicio" id="prot-inicio-label">${tipo === "quinzenal" ? "Primeira aplicação" : "Aplicar a partir de (opcional)"}</label></div>
        <input type="date" id="protInicio" value="${p && p.inicio ? p.inicio : ""}">
      </div>
      <p id="prot-inicio-dica" class="rc-print-dica">${tipo === "quinzenal" ? "A aplicação se repete a cada 14 dias a partir desta data." : "Deixe vazio para valer desde o início do cultivo."}</p>

      <label class="ma-check"><input type="checkbox" id="protRetroativo"> Aplicar aos dias anteriores (lança o que já passou)</label>

      <div id="msg-prot-erro" style="display:none;color:#ef4444;font-size:13px;margin:8px 0;text-align:center;font-weight:500"></div>
      <button class="botao-salvar" style="margin-top:12px" onclick="salvarProtocolo(${index}, ${protId ? `'${protId}'` : "null"}, this)">Salvar protocolo</button>
      <button class="botao-voltar-form" style="margin-top:10px" onclick="abrirManejoAutomatico(${index})">Voltar</button>
    </div>
  `;
  _protPrevia();
}

function _protToggleTipo() {
  const tipo = document.getElementById("protTipo").value;
  document.getElementById("prot-dias").style.display = tipo === "quinzenal" ? "none" : "block";
  document.getElementById("prot-inicio-label").textContent = tipo === "quinzenal" ? "Primeira aplicação" : "Aplicar a partir de (opcional)";
  document.getElementById("prot-inicio-dica").textContent = tipo === "quinzenal" ? "A aplicação se repete a cada 14 dias a partir desta data." : "Deixe vazio para valer desde o início do cultivo.";
  document.getElementById("prot-racao").style.display = tipo === "racao" ? "block" : "none";
  document.getElementById("prot-semanal").style.display = tipo !== "racao" ? "block" : "none";
  _protPrevia();
}

// Prévia do custo enquanto o usuário configura: antes disso, só se descobria o
// impacto no bolso depois que os lançamentos já tinham acontecido.
function _protPrevia() {
  const el = document.getElementById("prot-previa");
  if (!el) return;
  const prod = produtos.find(pr => pr.id === document.getElementById("protProduto")?.value);
  const tipo = document.getElementById("protTipo")?.value || "racao";
  if (!prod) { el.innerHTML = ""; return; }
  const rs = (v) => "R$ " + formatarNumeroBR(v, 2);
  const porG = Number(prod.custoPorGrama) || 0;

  if (tipo === "racao") {
    const modo = document.getElementById("protDoseModo")?.value || "gkg";
    const dosePorKgG = modo === "pct"
      ? (parseDecimalBR(document.getElementById("protDosePct")?.value) || 0) * 10
      : (parseDecimalBR(document.getElementById("protDosePorKg")?.value) || 0);
    if (dosePorKgG <= 0) { el.innerHTML = ""; return; }
    // Referência: quanto de ração o viveiro costuma lançar por vez
    const rac = (viveiros[_maPreviaIndex]?.racoes || []).filter(r => r.racao > 0);
    const refKg = rac.length ? rac.reduce((s, r) => s + r.racao, 0) / rac.length : 50;
    el.innerHTML = `<b>${formatarNumeroBR(dosePorKgG, 2)} g</b> de ${_esc(prod.nome)} por kg de ração
      · custo <b>${rs(dosePorKgG * porG)}</b> por kg lançado<br>
      <small>Num lançamento de ${formatarNumeroBR(refKg, 1)} kg${rac.length ? " (média deste viveiro)" : ""}: ${formatarNumeroBR(dosePorKgG * refKg, 0)} g — ${rs(dosePorKgG * refKg * porG)}</small>`;
  } else {
    const qtd = parseDecimalBR(document.getElementById("protQtd")?.value) || 0;
    if (qtd <= 0) { el.innerHTML = ""; return; }
    if (tipo === "quinzenal") {
      el.innerHTML = `<b>${formatarNumeroBR(qtd, 0)} g</b> por aplicação · <b>${rs(qtd * porG)}</b> a cada 14 dias`;
      return;
    }
    const nDias = document.querySelectorAll(".ma-dia.sel").length || 1;
    el.innerHTML = `<b>${formatarNumeroBR(qtd, 0)} g</b> de ${_esc(prod.nome)} por aplicação
      · <b>${rs(qtd * porG)}</b> cada<br>
      <small>Com ${nDias} dia${nDias !== 1 ? "s" : ""} por semana: ${rs(qtd * porG * nDias)}/semana — ${rs(qtd * porG * nDias * 4.3)}/mês</small>`;
  }
}

function _protToggleDose() {
  const modo = document.getElementById("protDoseModo").value;
  document.getElementById("prot-dose-gkg").style.display = modo === "pct" ? "none" : "block";
  document.getElementById("prot-dose-pct").style.display = modo === "pct" ? "block" : "none";
  _protPrevia();
}

async function salvarProtocolo(index, protId, botao) {
  if (_bloqueioViveiro(index)) return;
  if (botao?.disabled) return; // evita duplo toque: criava DOIS protocolos iguais
  const msg = document.getElementById("msg-prot-erro");
  const erro = t => { if (msg) { msg.textContent = t; msg.style.display = "block"; } };
  if (msg) msg.style.display = "none";

  const produtoId = document.getElementById("protProduto").value;
  const produto = produtos.find(pr => pr.id === produtoId);
  if (!produto) { erro("Escolha um produto."); return; }
  const tipo = document.getElementById("protTipo").value;
  const retro = !!document.getElementById("protRetroativo")?.checked;
  const hojeStr = _maYmd(new Date());

  const prot = { id: protId || ("p" + Date.now()), produtoId, nomeProduto: produto.nome, tipo, ativo: true, ultimoLancamento: null };
  if (protId) {
    const antigo = (viveiros[index].protocolos || []).find(x => x.id === protId);
    if (antigo) { prot.ativo = antigo.ativo; prot.ultimoLancamento = antigo.ultimoLancamento; }
  }

  prot.inicio = document.getElementById("protInicio").value || null;
  const dias = [...document.querySelectorAll(".ma-dia.sel")].map(b => Number(b.dataset.dia));
  if (tipo === "racao") {
    const modo = document.getElementById("protDoseModo").value;
    if (modo === "pct") {
      const pct = parseDecimalBR(document.getElementById("protDosePct").value);
      if (!pct || pct <= 0) { erro("Informe a porcentagem da ração."); return; }
      prot.doseModo = "pct";
      prot.dosePct = pct;
      prot.dosePorKgG = pct * 10; // pct% de 1000 g de ração = pct×10 g por kg
    } else {
      const dose = parseDecimalBR(document.getElementById("protDosePorKg").value);
      if (!dose || dose <= 0) { erro("Informe a dose por kg de ração."); return; }
      prot.doseModo = "gkg";
      prot.dosePct = null;
      prot.dosePorKgG = dose;
    }
    prot.dias = dias; // vazio = todo dia que lançar ração
  } else {
    const qtd = parseDecimalBR(document.getElementById("protQtd").value);
    if (!qtd || qtd <= 0) { erro("Informe a quantidade por aplicação."); return; }
    if (tipo === "quinzenal" && !prot.inicio) { erro("Informe a data da primeira aplicação."); return; }
    if (tipo === "semanal" && dias.length === 0) { erro("Selecione ao menos um dia da semana."); return; }
    prot.quantidadeG = qtd;
    prot.dias = tipo === "quinzenal" ? [_maParse(prot.inicio).getDay()] : dias;
    // Retroativo: backfill desde o início; senão, começa de hoje em diante
    prot.ultimoLancamento = retro ? null : _maAddDias(hojeStr, -1);
  }

  if (!viveiros[index].protocolos) viveiros[index].protocolos = [];
  if (protId) {
    const i = viveiros[index].protocolos.findIndex(x => x.id === protId);
    if (i >= 0) viveiros[index].protocolos[i] = prot; else viveiros[index].protocolos.push(prot);
  } else {
    viveiros[index].protocolos.push(prot);
  }
  // Trava só aqui: as validações acima são instantâneas e devolvem sem gravar.
  const restaurar = _travarBotao(botao, "Salvando...");
  const ok = await salvarProtocolos(index);
  if (!ok) { restaurar(); return; }
  _toastSucesso("Manejo salvo!");
  // Aplica lançamentos (pode envolver vários custos) — só neste viveiro
  if (tipo === "semanal" || tipo === "quinzenal") {
    await aplicarProtocolosSemanais(index);
  } else if (retro) {
    const r = await _aplicarProtocoloRacaoRetroativo(index, prot);
    if (r.n > 0) {
      setTimeout(() => _toastSucesso(`${r.n} lançamento(s) anterior(es) aplicados no custo — R$ ${formatarNumeroBR(r.valor, 2)}.`), 500);
    } else if (r.pulados > 0) {
      setTimeout(() => _toastErro("Esses lançamentos já tinham o custo aplicado (nada novo a lançar)."), 500);
    } else {
      setTimeout(() => _toastErro('Nenhuma ração anterior encontrada. Confira a data em "Aplicar a partir de" e se há ração lançada.'), 500);
    }
  }
  abrirManejoAutomatico(index);
}

// ═══ CUSTOS E INSUMOS ══════════════════════════════════════════════════════════

function abrirCustosInsumos() {
  esconderMenu();
  const area = document.getElementById("area-gestao");
  area.innerHTML = `
    <div class="form-lancamento">
      <div class="form-topo">
        <div class="form-icone-circulo">
          <svg viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>
        </div>
        <h2 class="form-titulo">Insumos</h2>
      </div>
      <div class="form-corpo">
        <div class="historico-opcoes-grid">
          <button class="botao-historico-opcao" onclick="abrirCadastrarProduto()">
            <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="16"/><line x1="8" y1="12" x2="16" y2="12"/></svg>
            Cadastrar produto
          </button>
          <button class="botao-historico-opcao" onclick="abrirVerProdutos()">
            <svg viewBox="0 0 24 24"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/></svg>
            Ver produtos
          </button>
        </div>
        <div class="separador-ou"><span>ou</span></div>
        <button class="botao-voltar-form" onclick="voltarMenuGestao()">Voltar</button>
      </div>
    </div>
  `;
}

// Guarda se a pessoa já viu o aviso e insistiu. Zera a cada tela aberta e a
// cada produto salvo — confirmação de um produto não vale para o seguinte.
let _produtoConfirmado = false;
let _TXT_SALVAR_PRODUTO = "";

function abrirCadastrarProduto() {
  _produtoConfirmado = false;
  const area = document.getElementById("area-gestao");
  area.innerHTML = `
    <div class="form-lancamento">
      <div class="form-topo">
        <div class="form-icone-circulo">
          <svg viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>
        </div>
        <h2 class="form-titulo">Cadastrar Produto</h2>
      </div>
      <div class="form-corpo">
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>
            <label>Nome do produto</label>
          </div>
          <input type="text" id="nomeProduto" placeholder="Ex: Probiótico">
        </div>
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>
            <label>Categoria</label>
          </div>
          <select id="categoriaProduto">
            <option value="Probiótico">Probiótico</option>
            <option value="Calcário">Calcário</option>
            <option value="Outros">Outros</option>
          </select>
        </div>
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
            <label>Peso do saco / embalagem</label>
          </div>
          <div class="campo-input-unidade">
            <input type="text" inputmode="decimal" id="pesoKgProduto" placeholder="Ex: 25" oninput="calcularPreviaKg()">
            <span class="campo-unidade">kg</span>
          </div>
        </div>
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
            <label>Valor pago por saco / embalagem</label>
          </div>
          <div class="campo-input-unidade">
            <input type="text" inputmode="decimal" id="valorPagoProduto" placeholder="Ex: 85,00" oninput="calcularPreviaKg()" onblur="formatarMoedaBlur(this); calcularPreviaKg()">
            <span class="campo-unidade">R$</span>
          </div>
        </div>
        <div id="previa-custo-kg" class="custo-por-grama-preview" style="display:none">
          Custo por kg: <strong id="previa-custo-kg-valor">—</strong>
        </div>
        <div id="aviso-produto" class="aviso-cadastro" style="display:none"></div>
        <div id="erro-produto" style="display:none;background:#fef2f2;border:1px solid #fecaca;border-radius:8px;padding:10px 12px;font-size:13px;color:#dc2626;margin-bottom:12px"></div>
        <button class="botao-salvar" onclick="salvarProduto()">
          <svg viewBox="0 0 24 24" style="width:18px;height:18px;stroke:white;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>
          Salvar produto
        </button>
        <div class="separador-ou"><span>ou</span></div>
        <button class="botao-voltar-form" onclick="abrirCustosInsumos()">Voltar</button>
      </div>
    </div>
  `;
  _TXT_SALVAR_PRODUTO = document.querySelector(".botao-salvar")?.innerHTML || "Salvar produto";
}

/* ═══ CONFERÊNCIA DO CADASTRO DE PRODUTO ═════════════════════════════════════
   Um cliente cadastrou um balde de 1 kg como "1000" — pensando em gramas, num
   campo que pede quilo. O sistema aceitou sem piscar, e a partir dali o preço
   por grama daquele produto saiu mil vezes mais barato para sempre.

   Aconteceu uma vez, acontece de novo. Aqui o sistema olha o que foi digitado
   e AVISA quando o número está fora do que existe no mundo real.

   Aviso, e nunca bloqueio: big bag de uma tonelada existe, produto caro
   existe. Quem manda é o produtor — o sistema só se recusa a deixar passar
   batido.
═════════════════════════════════════════════════════════════════════════════ */

function _conferirCadastroProduto(pesoKg, valorPago) {
  const avisos = [];

  // O erro clássico: grama digitada no campo de quilo. 25 kg é saco de ração,
  // 1000 kg é big bag. Acima disso, quase sempre é engano.
  if (pesoKg >= 200) {
    avisos.push(`<b>${formatarNumeroBR(pesoKg, 0)} kg</b> é mais de ${Math.floor(pesoKg / 25)} sacos de ração juntos. ` +
      `Se o produto vem num balde de ${formatarNumeroBR(pesoKg / 1000, 2).replace(/,00$/, "")} kg, o certo é digitar <b>${formatarNumeroBR(pesoKg / 1000, 3).replace(/,000$/, "")}</b>.`);
  } else if (pesoKg > 0 && pesoKg < 0.1) {
    avisos.push(`<b>${formatarNumeroBR(pesoKg, 3)} kg</b> é menos de 100 gramas. Confira se não era para ser em quilo.`);
  }

  // Vírgula no lugar errado: R$ 5.000 onde se quis R$ 50,00.
  if (valorPago >= 5000) {
    avisos.push(`<b>R$ ${formatarNumeroBR(valorPago, 2)}</b> por embalagem é muito alto. Confira a vírgula.`);
  }

  // A conta final é a que mais denuncia: os dois erros juntos podem se anular
  // no preço da embalagem e só aparecer aqui.
  if (pesoKg > 0 && valorPago > 0) {
    const porKg = valorPago / pesoKg;
    if (porKg < 0.05) {
      avisos.push(`Isso dá <b>R$ ${formatarNumeroBR(porKg, 4)} por quilo</b> — praticamente de graça. Confira o peso.`);
    } else if (porKg > 5000) {
      avisos.push(`Isso dá <b>R$ ${formatarNumeroBR(porKg, 2)} por quilo</b>. Confira o peso e o valor.`);
    }
  }

  return avisos;
}

// Desenha o aviso embaixo do formulário. Devolve true se há algo a conferir.
function _mostrarAvisoProduto(idCaixa, pesoKg, valorPago) {
  const caixa = document.getElementById(idCaixa);
  if (!caixa) return false;
  const avisos = _conferirCadastroProduto(pesoKg, valorPago);
  if (!avisos.length) { caixa.style.display = "none"; caixa.innerHTML = ""; return false; }
  caixa.innerHTML = `<strong>Confere isto antes de salvar</strong>` +
    avisos.map(a => `<span>${a}</span>`).join("");
  caixa.style.display = "block";
  return true;
}

function calcularPreviaKg() {
  const peso = parseDecimalBR(document.getElementById("pesoKgProduto").value);
  const valor = parseMoedaBR(document.getElementById("valorPagoProduto").value);
  const div = document.getElementById("previa-custo-kg");
  const el = document.getElementById("previa-custo-kg-valor");
  if (peso > 0 && valor > 0) {
    el.textContent = `R$ ${formatarNumeroBR(valor / peso, 2)} / kg`;
    div.style.display = "block";
  } else {
    div.style.display = "none";
  }
  _mostrarAvisoProduto("aviso-produto", peso, valor);
}

async function salvarProduto() {
  if (_bloqueioEdicao()) return;
  // Trava ANTES de qualquer await: a checagem de duplicado lê o array em memória,
  // que só é atualizado depois do insert. Dois toques rápidos passavam os dois
  // pela checagem e gravavam o mesmo insumo duas vezes.
  const botaoTopo = document.querySelector(".botao-salvar");
  if (botaoTopo?.disabled) return;
  const nome = document.getElementById("nomeProduto").value.trim();
  const categoria = document.getElementById("categoriaProduto").value;
  const pesoKg = parseDecimalBR(document.getElementById("pesoKgProduto").value);
  const valorPago = parseMoedaBR(document.getElementById("valorPagoProduto").value);
  const erroProd = document.getElementById("erro-produto");

  if (!nome || !(pesoKg > 0) || !(valorPago > 0)) {
    if (erroProd) { erroProd.textContent = "Preencha nome, peso e valor (maiores que zero)."; erroProd.style.display = "block"; }
    return;
  }
  // Trava contra duplicado: mesmo nome na mesma categoria
  const nomeNorm = nome.toLowerCase();
  if (produtos.some(p => (p.nome || "").trim().toLowerCase() === nomeNorm && p.categoria === categoria)) {
    if (erroProd) { erroProd.textContent = `Já existe um produto "${nome}" nessa categoria. Edite o existente em vez de duplicar.`; erroProd.style.display = "block"; }
    return;
  }
  if (erroProd) erroProd.style.display = "none";

  // Número fora do mundo real: mostra o aviso e SEGURA o primeiro toque. O
  // segundo toque grava. Aviso que não segura nada é enfeite — a pessoa toca
  // em salvar antes de ler, e foi assim que o balde de 1 kg virou uma tonelada.
  if (_mostrarAvisoProduto("aviso-produto", pesoKg, valorPago) && !_produtoConfirmado) {
    _produtoConfirmado = true;
    if (botaoTopo) botaoTopo.innerHTML = "Confirmar mesmo assim";
    return;
  }

  // Passou nas validações: fecha a porta antes do primeiro await. Mostra
  // "Salvando..." com spinner — antes o botão só apagava um pouco, sem texto,
  // e numa conexão lenta parecia travado ("não salvou"), até aparecer o ✅.
  const botao = botaoTopo;
  if (botao) {
    botao.disabled = true; botao.style.opacity = "0.65";
    botao.innerHTML = `<span class="btn-spinner"></span>Salvando...`;
  }

  const usuario = await pegarUsuarioLogado();
  if (!usuario) {
    if (botao) { botao.disabled = false; botao.style.opacity = ""; botao.innerHTML = _TXT_SALVAR_PRODUTO; }
    return;
  }

  const custoPorGrama = valorPago / (pesoKg * 1000);

  const { data: salvo, error } = await supabaseClient
    .from("produtos")
    .insert([{ user_id: usuario.id, nome, categoria, peso_kg: pesoKg, valor_pago: valorPago, custo_por_grama: custoPorGrama }])
    .select();

  if (error) {
    if (botao) { botao.disabled = false; botao.style.opacity = ""; botao.innerHTML = _TXT_SALVAR_PRODUTO; }
    const erroEl = document.getElementById("erro-produto");
    if (erroEl) {
      erroEl.textContent = error.code === "42P01"
        ? "Tabela 'produtos' não existe ainda. Crie-a no Supabase conforme instruções."
        : "Erro ao salvar: " + error.message;
      erroEl.style.display = "block";
    }
    return;
  }

  document.getElementById("erro-produto").style.display = "none";
  produtos.push({ id: salvo[0].id, nome, categoria, pesoKg, valorPago, custoPorGrama });

  document.getElementById("nomeProduto").value = "";
  document.getElementById("pesoKgProduto").value = "";
  document.getElementById("valorPagoProduto").value = "";
  document.getElementById("previa-custo-kg").style.display = "none";
  const avisoCad = document.getElementById("aviso-produto");
  if (avisoCad) avisoCad.style.display = "none";
  _produtoConfirmado = false;
  if (botao) botao.innerHTML = _TXT_SALVAR_PRODUTO;
  if (botao) { botao.disabled = false; botao.style.opacity = ""; }

  _toastSucesso("Produto cadastrado!");   // flutuante: não empurra o botão
}

// Cor da pastilha de categoria do produto (só visual; agrupa por família).
function _prodCatClasse(cat) {
  const c = (cat || "").toLowerCase();
  if (c.includes("probi")) return "verde";
  if (c.includes("calc")) return "azul";
  if (c.includes("raç") || c.includes("rac")) return "ambar";
  return "roxo";
}

function abrirVerProdutos() {
  const area = document.getElementById("area-gestao");
  const ordenados = produtos.map((p, i) => ({ p, i }))
    .sort((a, b) => a.p.nome.localeCompare(b.p.nome, "pt-BR", { sensitivity: "base" }));

  const cardsHtml = ordenados.map(({ p, i }) => {
    const custoKg = p.pesoKg ? p.valorPago / p.pesoKg : 0;
    const catCls = _prodCatClasse(p.categoria);
    return `
      <div class="produto-card" id="produto-item-${i}" data-nome="${_attr((p.nome || "").toLowerCase())}">
        <div class="produto-card-corpo">
          <div class="produto-card-head">
            <span class="produto-nome">${_esc(p.nome)}</span>
            <span class="prod-cat prod-cat-${catCls}">${_esc(p.categoria || "—")}</span>
          </div>
          <div class="produto-stats">
            <div class="produto-stat"><small>Peso</small><b>${formatarNumeroBR(p.pesoKg, 0)} kg</b></div>
            <div class="produto-stat"><small>Valor pago</small><b>R$ ${formatarNumeroBR(p.valorPago, 2)}</b></div>
            <div class="produto-stat produto-stat-destaque"><small>Custo por kg</small><b>R$ ${formatarNumeroBR(custoKg, 2)}</b></div>
          </div>
        </div>
        <div class="produto-acoes">
          <button class="prod-acao" onclick="abrirEdicaoProduto(${i})" aria-label="Editar">
            <svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4 12.5-12.5z"/></svg>
          </button>
          <button class="prod-acao prod-acao-del" onclick="confirmarExcluirProduto(${i})" aria-label="Excluir">
            <svg viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
          </button>
        </div>
      </div>`;
  }).join("");

  area.innerHTML = `
    <div class="form-lancamento">
      <div class="form-topo">
        <div class="form-icone-circulo">
          <svg viewBox="0 0 24 24"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/></svg>
        </div>
        <h2 class="form-titulo">Produtos cadastrados</h2>
      </div>
      <div class="form-corpo">
        ${produtos.length === 0
          ? `<p class="sobrevivencia-texto">Nenhum produto cadastrado.</p>`
          : `<div class="prod-busca">
              <svg viewBox="0 0 24 24"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
              <input type="text" id="prod-busca-input" value="${_attr(_produtosBusca)}" placeholder="Buscar produto pelo nome..." oninput="_filtrarProdutos(this.value)">
            </div>
            <div class="prod-contagem" id="prod-contagem">${ordenados.length} produto${ordenados.length === 1 ? "" : "s"}</div>
            <div class="lista-produtos" id="lista-produtos">${cardsHtml}</div>
            <p id="prod-busca-vazio" class="sobrevivencia-texto" style="display:none">Nenhum produto encontrado.</p>`
        }
        <div class="separador-ou"><span>ou</span></div>
        <button class="botao-voltar-form" onclick="abrirCustosInsumos()">Voltar</button>
      </div>
    </div>
  `;
  if (produtos.length) _filtrarProdutos(_produtosBusca);
}

// Filtra os cards de produto pelo nome, ao vivo. Atualiza a contagem e mostra
// um aviso quando nada bate — sem redesenhar a lista (só troca display).
function _filtrarProdutos(termo) {
  _produtosBusca = termo || "";
  const t = (termo || "").trim().toLowerCase();
  let vis = 0;
  document.querySelectorAll("#lista-produtos .produto-card").forEach(el => {
    const ok = !t || (el.dataset.nome || "").includes(t);
    el.style.display = ok ? "" : "none";
    if (ok) vis++;
  });
  const cont = document.getElementById("prod-contagem");
  if (cont) cont.textContent = `${vis} produto${vis === 1 ? "" : "s"}${t ? " encontrado" + (vis === 1 ? "" : "s") : ""}`;
  const vazio = document.getElementById("prod-busca-vazio");
  if (vazio) vazio.style.display = vis === 0 ? "block" : "none";
}

function confirmarExcluirProduto(i) {
  const item = document.getElementById(`produto-item-${i}`);
  if (!item) return;
  item.innerHTML = `
    <div class="confirmar-exclusao-custo">
      <span>Excluir <strong>${_esc(produtos[i].nome)}</strong>?</span>
      <div style="display:flex;gap:8px;margin-top:8px">
        <button class="ciclo-btn-excluir" style="flex:1" onclick="excluirProduto(${i}, this)">Sim, excluir</button>
        <button class="ciclo-btn-relatorio" style="flex:1" onclick="abrirVerProdutos()">Cancelar</button>
      </div>
    </div>
  `;
}

async function excluirProduto(i, botao) {
  if (_bloqueioEdicao()) return;
  if (botao?.disabled) return;
  const restaurar = _travarBotao(botao, "Excluindo...");
  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurar(); return; }
  const { data: del, error } = await supabaseClient.from("produtos")
    .delete().eq("id", produtos[i].id).eq("user_id", usuario.id).select();
  if (error) { restaurar(); _toastErro("Erro ao excluir: " + error.message); return; }
  if (!del || del.length === 0) {
    restaurar();
    _toastErro("Não foi possível excluir no banco (falta a política de exclusão em 'produtos'). Rode o SQL enviado.");
    return;
  }
  produtos.splice(i, 1);
  abrirVerProdutos();
}

function abrirEdicaoProduto(i) {
  const p = produtos[i];
  const area = document.getElementById("area-gestao");
  area.innerHTML = `
    <div class="form-lancamento">
      <div class="form-topo">
        <div class="form-icone-circulo">
          <svg viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>
        </div>
        <h2 class="form-titulo">Editar Produto</h2>
      </div>
      <div class="form-corpo">
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>
            <label>Nome do produto</label>
          </div>
          <input type="text" id="editNomeProduto" value="${_attr(p.nome)}">
        </div>
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>
            <label>Categoria</label>
          </div>
          <select id="editCategoriaProduto">
            ${p.categoria === "Ração" ? `<option value="Ração" selected>Ração</option>` : ""}
            <option value="Probiótico" ${p.categoria === "Probiótico" ? "selected" : ""}>Probiótico</option>
            <option value="Calcário" ${p.categoria === "Calcário" ? "selected" : ""}>Calcário</option>
            <option value="Outros" ${p.categoria === "Outros" ? "selected" : ""}>Outros</option>
          </select>
        </div>
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
            <label>Peso do saco / embalagem</label>
          </div>
          <div class="campo-input-unidade">
            <input type="text" inputmode="decimal" id="editPesoKgProduto" value="${p.pesoKg}" oninput="_conferirEdicaoProduto()">
            <span class="campo-unidade">kg</span>
          </div>
        </div>
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
            <label>Valor pago por saco / embalagem</label>
          </div>
          <div class="campo-input-unidade">
            <input type="text" inputmode="decimal" id="editValorPagoProduto" value="${p.valorPago ? p.valorPago.toLocaleString('pt-BR', {minimumFractionDigits:2,maximumFractionDigits:2}) : ''}" oninput="_conferirEdicaoProduto()" onblur="formatarMoedaBlur(this); _conferirEdicaoProduto()">
            <span class="campo-unidade">R$</span>
          </div>
        </div>
        <div id="aviso-edit-produto" class="aviso-cadastro" style="display:none"></div>
        <div id="erro-edit-produto" style="display:none;background:#fef2f2;border:1px solid #fecaca;border-radius:8px;padding:10px 12px;font-size:13px;color:#dc2626;margin-bottom:4px"></div>
        <button class="botao-salvar" onclick="salvarEdicaoProduto(${i})">
          <svg viewBox="0 0 24 24" style="width:18px;height:18px;stroke:white;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>
          Salvar
        </button>
        <div class="separador-ou"><span>ou</span></div>
        <button class="botao-voltar-form" onclick="abrirVerProdutos()">Voltar</button>
      </div>
    </div>
  `;
}

function _conferirEdicaoProduto() {
  _mostrarAvisoProduto("aviso-edit-produto",
    parseDecimalBR(document.getElementById("editPesoKgProduto")?.value),
    parseMoedaBR(document.getElementById("editValorPagoProduto")?.value));
}

async function salvarEdicaoProduto(i) {
  if (_bloqueioEdicao()) return;
  const botao = document.querySelector(".botao-salvar");
  if (botao?.disabled) return; // trava contra duplo toque
  const nome = document.getElementById("editNomeProduto").value.trim();
  const categoria = document.getElementById("editCategoriaProduto").value;
  const pesoKg = parseDecimalBR(document.getElementById("editPesoKgProduto").value);
  const valorPago = parseMoedaBR(document.getElementById("editValorPagoProduto").value);
  const erroEditProd = document.getElementById("erro-edit-produto");
  const _erroEditProd = (msg) => { if (erroEditProd) { erroEditProd.textContent = msg; erroEditProd.style.display = "block"; } };
  if (erroEditProd) erroEditProd.style.display = "none";

  if (!nome || !(pesoKg > 0) || !(valorPago > 0)) { _erroEditProd("Preencha nome, peso e valor (maiores que zero)."); return; }

  if (_mostrarAvisoProduto("aviso-edit-produto", pesoKg, valorPago) && !_produtoConfirmado) {
    _produtoConfirmado = true;
    if (botao) botao.innerHTML = "Confirmar mesmo assim";
    return;
  }

  const custoPorGrama = valorPago / (pesoKg * 1000);
  const restaurar = _travarBotao(botao, "Salvando...");
  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurar(); return; }

  const { error } = await supabaseClient
    .from("produtos")
    .update({ nome, categoria, peso_kg: pesoKg, valor_pago: valorPago, custo_por_grama: custoPorGrama })
    .eq("id", produtos[i].id)
    .eq("user_id", usuario.id);

  restaurar();

  if (error) { _erroEditProd("Erro ao salvar: " + error.message); return; }

  produtos[i] = { ...produtos[i], nome, categoria, pesoKg, valorPago, custoPorGrama };
  abrirVerProdutos();
}

function abrirLancarCusto(index) {
  const viveiro = viveiros[index];
  const area = document.getElementById("area-gestao");
  area.innerHTML = `
    <div class="form-lancamento">
      <div class="form-topo">
        <div class="form-icone-circulo">
          <svg viewBox="0 0 24 24"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
        </div>
        <span class="form-caption">${abreviarViveiro(viveiro.nome)}</span>
        <h2 class="form-titulo">Lançar Custo</h2>
      </div>
      <div class="form-corpo">
        <div class="historico-opcoes-grid">
          <button class="botao-historico-opcao" onclick="abrirLancarCustoProduto(${index})">
            <svg viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>
            Produto cadastrado
          </button>
          <button class="botao-historico-opcao" onclick="abrirLancarOutroCusto(${index})">
            <svg viewBox="0 0 24 24"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
            Outro custo
          </button>
        </div>
        <div class="separador-ou"><span>ou</span></div>
        <button class="botao-voltar-form" onclick="abrirViveiro(${index}); restaurarScroll()">Voltar</button>
      </div>
    </div>
  `;
}

function abrirLancarCustoProduto(index = "") {
  const dentro = index !== "" && index !== null && index !== undefined;
  const area = document.getElementById("area-gestao");
  const hoje = _hojeLocal();
  const ativos = viveiros.map((v, i) => ({ v, i })).filter(x => x.v.dataPovoamento || x.v.dataPreparacao);
  if (!dentro && ativos.length === 0) {
    area.innerHTML = `
      <div class="form-lancamento">
        <div class="form-topo">
          <div class="form-icone-circulo"><svg viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg></div>
          <h2 class="form-titulo">Lançar Produto</h2>
        </div>
        <div class="viveiro-sem-ciclo-msg">
          <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
          <span>Nenhum viveiro com ciclo ativo. Inicie um ciclo antes de lançar custo.</span>
        </div>
        <button class="botao-voltar-form" onclick="abrirMenuCusto()">Voltar</button>
      </div>`;
    return;
  }
  const viveiro = dentro ? viveiros[index] : null;

  // A unidade é lembrada numa variável do arquivo, e a tela é redesenhada com
  // "g" marcado sempre. Sem zerar aqui, quem lançasse em saco, saísse e
  // voltasse veria "g" na tela enquanto a conta continuava em saco — e 300
  // (que a pessoa quis em gramas) viraria 7.500.000 g, vinte e cinco mil vezes
  // o valor. Vale para kg também, que já errava mil vezes antes do saco existir.
  _unidadeCusto = "g";

  if (produtos.length === 0) {
    area.innerHTML = `
      <div class="form-lancamento">
        <div class="form-topo">
          <div class="form-icone-circulo">
            <svg viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>
          </div>
          <h2 class="form-titulo">Lançar Produto</h2>
        </div>
        <div class="form-corpo">
          <div class="viveiro-sem-ciclo-msg">
            <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
            <span>Nenhum produto cadastrado. Vá em Custos e Insumos Cadastrar produto primeiro.</span>
          </div>
          <button class="botao-voltar-form" onclick="${dentro ? `abrirLancarCusto(${index})` : "abrirMenuCusto()"}">Voltar</button>
        </div>
      </div>
    `;
    return;
  }

  area.innerHTML = `
    <div class="form-lancamento">
      <div class="form-topo">
        <div class="form-icone-circulo">
          <svg viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>
        </div>
        ${dentro ? `<span class="form-caption">${abreviarViveiro(viveiro.nome)}</span>` : ""}
        <h2 class="form-titulo">Lançar Produto</h2>
      </div>
      <div class="form-corpo">
        ${dentro ? "" : `
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><ellipse cx="12" cy="9" rx="9" ry="4"/><path d="M3 9v5c0 2.2 4 4 9 4s9-1.8 9-4V9"/></svg>
            <label>Viveiro</label>
          </div>
          <select id="viveiroCustoProduto">
            ${ativos.map(x => `<option value="${x.i}">${_esc(x.v.nome)}</option>`).join("")}
          </select>
        </div>`}
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            <label>Data</label>
          </div>
          <input type="date" id="dataCustoProduto" value="${hoje}">
        </div>
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/></svg>
            <label>Produto</label>
          </div>
          <select id="selectProduto" onchange="atualizarPreviaCusto()">
            <option value="">Escolha um produto</option>
            ${produtos.map((p, i) => `<option value="${i}">${_esc(p.nome)} (${_esc(p.categoria)})</option>`).join("")}
          </select>
        </div>
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
            <label>Quantidade utilizada</label>
            <div class="unidade-toggle">
              <button type="button" class="unidade-btn ativo" id="btnUnidadeG" onclick="selecionarUnidade('g')">g</button>
              <button type="button" class="unidade-btn" id="btnUnidadeKg" onclick="selecionarUnidade('kg')">kg</button>
              <!-- Só aparece depois de escolher o produto: "saco" só quer dizer
                   alguma coisa quando o sistema sabe quantos quilos ele tem. -->
              <button type="button" class="unidade-btn" id="btnUnidadeSaco" style="display:none" onclick="selecionarUnidade('saco')">saco</button>
            </div>
          </div>
          <input type="text" inputmode="decimal" id="qtdCustoProduto" placeholder="Ex: 300" min="0" step="any" oninput="atualizarPreviaCusto()">
        </div>
        <div id="previa-custo-produto" class="custo-por-grama-preview" style="display:none">
          Valor calculado: <strong id="previa-custo-valor">—</strong>
          <span id="previa-custo-equiv" class="previa-equiv" style="display:none"></span>
        </div>
        <div id="msg-custo-produto-erro" style="display:none;color:#ef4444;font-size:13px;margin:4px 0 8px;text-align:center;font-weight:500"></div>
        <button class="botao-salvar" onclick="_executarSalvamento(this, () => salvarCustoProduto(${dentro ? index : ""}))">
          <svg viewBox="0 0 24 24" style="width:18px;height:18px;stroke:white;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>
          Salvar lançamento
        </button>
        <div class="separador-ou"><span>ou</span></div>
        <button class="botao-voltar-form" onclick="${dentro ? `abrirLancarCusto(${index})` : "abrirMenuCusto()"}">Voltar</button>
      </div>
    </div>
  `;
}

let _unidadeCusto = "g";
let _editCustoUnidade = "kg";

/* ═══ UNIDADES DE LANÇAMENTO ═════════════════════════════════════════════════
   Tudo é guardado em GRAMAS no banco — o preço do produto é custo por grama, e
   é assim que todos os relatórios somam. As unidades são só o jeito de digitar.

   "saco" existe porque ninguém compra silicone em grama: compra em saco. Sem
   essa opção, o produtor tinha que abrir a calculadora, multiplicar por 25.000
   e digitar o resultado — e errar um zero ali estraga o custo do ciclo inteiro.

   O peso do saco vem do cadastro do produto, que já pede "Peso do saco /
   embalagem". Por isso a opção só aparece DEPOIS de escolher o produto: antes
   disso, "saco" não quer dizer nada.
═════════════════════════════════════════════════════════════════════════════ */

function _paraGramas(qtd, unidade, produto) {
  if (unidade === "kg") return qtd * 1000;
  if (unidade === "saco") {
    const pesoKg = Number(produto?.pesoKg) || 0;
    if (pesoKg <= 0) return null;   // sem peso cadastrado não dá para converter
    return qtd * pesoKg * 1000;
  }
  return qtd;
}

// Mostra ou esconde o botão "saco" conforme o produto escolhido.
function _ajustarBotaoSaco() {
  const btn = document.getElementById("btnUnidadeSaco");
  if (!btn) return;
  const i = document.getElementById("selectProduto")?.value;
  const prod = (i !== "" && i !== undefined) ? produtos[i] : null;
  const pesoKg = Number(prod?.pesoKg) || 0;
  btn.style.display = pesoKg > 0 ? "" : "none";
  btn.textContent = "saco";
  // Trocou para um produto sem peso de saco com "saco" selecionado? Volta para
  // grama, senão a conta ficaria pendurada numa unidade que não existe mais.
  if (pesoKg <= 0 && _unidadeCusto === "saco") selecionarUnidade("g");
}

function selecionarUnidadeEdit(u, index, chaveEnc) {
  const anterior = _editCustoUnidade;
  const campo = document.getElementById("editCustoQtd");
  const chave = decodeURIComponent(chaveEnc);
  const grupo = (viveiros[index]?.custos || []).filter(c => _chaveCusto(c) === chave);
  const prod = produtos.find(p => p.id === grupo[0]?.produtoId);

  // Aqui o número no campo foi preenchido pelo sistema, não digitado. Trocar a
  // unidade sem converter faria "25" (que eram 25 kg) virar 25 SACOS — 625 kg,
  // vinte e cinco vezes o valor. Converte para a quantidade continuar a mesma.
  if (campo && campo.value.trim()) {
    const atual = parseDecimalBR(campo.value);
    const emGramas = _paraGramas(atual, anterior, prod);
    if (!isNaN(atual) && emGramas !== null) {
      let novo = emGramas;
      if (u === "kg") novo = emGramas / 1000;
      else if (u === "saco") {
        const pesoKg = Number(prod?.pesoKg) || 0;
        novo = pesoKg > 0 ? emGramas / (pesoKg * 1000) : emGramas;
      }
      campo.value = formatarNumeroBR(novo, Number.isInteger(novo) ? 0 : 3);
    }
  }

  _editCustoUnidade = u;
  document.getElementById("btnEditUnidadeG")?.classList.toggle("ativo", u === "g");
  document.getElementById("btnEditUnidadeKg")?.classList.toggle("ativo", u === "kg");
  document.getElementById("btnEditUnidadeSaco")?.classList.toggle("ativo", u === "saco");
  recalcularValorEditCusto(index, chaveEnc);
}

function recalcularValorEditCusto(index, chaveEnc) {
  const chave = decodeURIComponent(chaveEnc);
  const v = viveiros[index];
  const grupo = (v.custos || []).filter(c => _chaveCusto(c) === chave);
  const prod = produtos.find(p => p.id === grupo[0]?.produtoId);
  if (!prod) return; // sem produto cadastrado, não há preço para recalcular
  const qtdRaw = parseDecimalBR(document.getElementById("editCustoQtd")?.value);
  const el = document.getElementById("editCustoValor");
  if (!el || isNaN(qtdRaw) || qtdRaw <= 0) return;
  const qtdG = _paraGramas(qtdRaw, _editCustoUnidade, prod);
  if (qtdG === null) return;
  const valor = _precoGramaDoLancamento(grupo, prod) * qtdG;
  el.value = valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

// Preço por grama do próprio lançamento: valor gravado ÷ quantidade gravada.
// Corrigir a quantidade de um custo antigo não pode reprecificá-lo pelo
// catálogo de hoje — se o produto reajustou desde então, o lançamento passado
// mudaria de valor sozinho, que é o mesmo problema que a ração tinha.
// Sem quantidade gravada (custo manual antigo), cai no catálogo.
function _precoGramaDoLancamento(grupo, prod) {
  const qtd = grupo.reduce((t, c) => t + (Number(c.quantidadeG) || 0), 0);
  const val = grupo.reduce((t, c) => t + (Number(c.valor) || 0), 0);
  if (qtd > 0 && val > 0) return val / qtd;
  return prod ? (Number(prod.custoPorGrama) || 0) : 0;
}

function selecionarUnidade(u) {
  _unidadeCusto = u;
  document.getElementById("btnUnidadeG")?.classList.toggle("ativo", u === "g");
  document.getElementById("btnUnidadeKg")?.classList.toggle("ativo", u === "kg");
  document.getElementById("btnUnidadeSaco")?.classList.toggle("ativo", u === "saco");
  const campo = document.getElementById("qtdCustoProduto");
  if (campo) campo.placeholder = u === "saco" ? "Ex: 1" : u === "kg" ? "Ex: 25" : "Ex: 300";
  atualizarPreviaCusto();
}

function atualizarPreviaCusto() {
  _ajustarBotaoSaco();
  const prodIndex = document.getElementById("selectProduto")?.value;
  const qtdRaw = parseDecimalBR(document.getElementById("qtdCustoProduto")?.value);
  const div = document.getElementById("previa-custo-produto");
  const el = document.getElementById("previa-custo-valor");
  const eq = document.getElementById("previa-custo-equiv");
  if (prodIndex !== "" && prodIndex !== undefined && !isNaN(qtdRaw) && qtdRaw > 0) {
    const prod = produtos[prodIndex];
    const qtdG = _paraGramas(qtdRaw, _unidadeCusto, prod);
    if (prod && qtdG !== null) {
      el.textContent = `R$ ${formatarNumeroBR(prod.custoPorGrama * qtdG, 2)}`;
      // Em saco, mostrar o equivalente em quilo é o que deixa o produtor
      // conferir de cabeça se digitou a quantidade certa.
      if (eq) {
        eq.textContent = _unidadeCusto === "saco"
          ? `${formatarNumeroBR(qtdRaw, qtdRaw % 1 ? 2 : 0)} saco${qtdRaw > 1 ? "s" : ""} = ${formatarNumeroBR(qtdG / 1000, 2)} kg`
          : "";
        eq.style.display = _unidadeCusto === "saco" ? "block" : "none";
      }
      div.style.display = "block";
      return;
    }
  }
  if (div) div.style.display = "none";
}

async function salvarCustoProduto(index = "") {
  // Aberto pelo menu (sem viveiro fixo): pega o viveiro escolhido no seletor.
  if (index === "" || index === null || index === undefined) {
    const sel = document.getElementById("viveiroCustoProduto");
    index = sel ? Number(sel.value) : NaN;
  }
  if (!(index >= 0) || !viveiros[index]) return;
  if (_bloqueioViveiro(index)) return;
  const botao = document.querySelector(".botao-salvar");
  if (botao?.disabled) return; // trava contra duplo toque

  const data = document.getElementById("dataCustoProduto").value;
  const prodIndex = document.getElementById("selectProduto").value;
  const qtdRaw = parseDecimalBR(document.getElementById("qtdCustoProduto").value);
  const erroCustoProd = document.getElementById("msg-custo-produto-erro");
  const _erroCustoProd = (msg) => { if (erroCustoProd) { erroCustoProd.textContent = msg; erroCustoProd.style.display = "block"; } };
  if (erroCustoProd) erroCustoProd.style.display = "none";

  if (!data || prodIndex === "" || isNaN(qtdRaw) || qtdRaw <= 0) { _erroCustoProd("Preencha todos os campos."); return; }

  // Feedback imediato + trava (spinner "Salvando...")
  const reabilitar = _travarBotao(botao, "Salvando...");

  const usuario = await pegarUsuarioLogado();
  if (!usuario) { reabilitar(); return; }

  const prod = produtos[prodIndex];
  const quantidadeG = _paraGramas(qtdRaw, _unidadeCusto, prod);
  if (quantidadeG === null) {
    reabilitar();
    _erroCustoProd("Este produto não tem peso de saco cadastrado. Escolha g ou kg.");
    return;
  }
  const valor = prod.custoPorGrama * quantidadeG;

  const cicloId = viveiros[index].cicloId || null;
  const { data: salvo, error } = await supabaseClient
    .from("custos")
    .insert([{ user_id: usuario.id, viveiro_id: viveiros[index].id, tipo: "produto", produto_id: prod.id, nome_produto: prod.nome, quantidade_g: quantidadeG, valor, categoria: prod.categoria, data, ciclo_id: cicloId }])
    .select();

  if (error) { _erroCustoProd("Erro ao salvar: " + error.message); reabilitar(); return; }

  if (!viveiros[index].custos) viveiros[index].custos = [];
  viveiros[index].custos.push({ id: salvo[0].id, tipo: "produto", produtoId: prod.id, nomeProduto: prod.nome, quantidadeG, valor, categoria: prod.categoria, data, observacao: null, cicloId });

  // Limpa o formulário para um novo lançamento
  document.getElementById("dataCustoProduto").value = _hojeLocal();
  document.getElementById("selectProduto").value = "";
  document.getElementById("qtdCustoProduto").value = "";
  const prev = document.getElementById("previa-custo-produto");
  if (prev) prev.style.display = "none";
  reabilitar();

  _toastSucesso(`Custo lançado: ${prod.nome} — R$ ${formatarNumeroBR(valor, 2)}`);
}

function abrirLancarOutroCusto(index = "") {
  const dentro = index !== "" && index !== null && index !== undefined;
  const area = document.getElementById("area-gestao");
  const hoje = _hojeLocal();
  const ativos = viveiros.map((v, i) => ({ v, i })).filter(x => x.v.dataPovoamento || x.v.dataPreparacao);
  if (!dentro) _outroCustoModo = "um"; // sempre abre em "só um viveiro"

  if (!dentro && ativos.length === 0) {
    area.innerHTML = `
      <div class="form-lancamento">
        <div class="form-topo">
          <div class="form-icone-circulo"><svg viewBox="0 0 24 24"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg></div>
          <h2 class="form-titulo">Outro Custo</h2>
        </div>
        <div class="viveiro-sem-ciclo-msg">
          <svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>
          <span>Nenhum viveiro com ciclo ativo. Inicie um ciclo antes de lançar custo.</span>
        </div>
        <button class="botao-voltar-form" onclick="abrirMenuCusto()">Voltar</button>
      </div>`;
    return;
  }
  const viveiro = dentro ? viveiros[index] : null;

  area.innerHTML = `
    <div class="form-lancamento">
      <div class="form-topo">
        <div class="form-icone-circulo">
          <svg viewBox="0 0 24 24"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
        </div>
        ${dentro ? `<span class="form-caption">${abreviarViveiro(viveiro.nome)}</span>` : ""}
        <h2 class="form-titulo">Outro Custo</h2>
      </div>
      <div class="form-corpo">
        ${dentro ? "" : `
        <div class="fin-modo-toggle" style="margin-bottom:12px">
          <button type="button" class="fin-modo-btn ativo" data-modo="um" onclick="_outroCustoSetModo('um')">Só um viveiro</button>
          <button type="button" class="fin-modo-btn" data-modo="ratear" onclick="_outroCustoSetModo('ratear')">Ratear entre viveiros</button>
        </div>
        <div class="campo-form" id="oc-sel-um">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><ellipse cx="12" cy="9" rx="9" ry="4"/><path d="M3 9v5c0 2.2 4 4 9 4s9-1.8 9-4V9"/></svg>
            <label>Viveiro</label>
          </div>
          <select id="viveiroOutroCusto">
            ${ativos.map(x => `<option value="${x.i}">${_esc(x.v.nome)}</option>`).join("")}
          </select>
        </div>
        <div id="oc-sel-ratear" style="display:none">
          <div class="campo-label" style="margin-bottom:6px">
            <svg class="campo-icone" viewBox="0 0 24 24"><ellipse cx="12" cy="9" rx="9" ry="4"/><path d="M3 9v5c0 2.2 4 4 9 4s9-1.8 9-4V9"/></svg>
            <label>Viveiros (dividir entre)</label>
          </div>
          <div class="oc-viv-lista">
            ${ativos.map(x => `<label class="oc-viv-item"><input type="checkbox" class="oc-viv-check" value="${x.i}" checked><span>${_esc(x.v.nome)}</span></label>`).join("")}
          </div>
          <p class="rc-print-dica" style="margin:2px 0 8px">O valor será dividido igualmente entre os viveiros marcados.</p>
        </div>`}
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            <label>Data</label>
          </div>
          <input type="date" id="dataOutroCusto" value="${hoje}">
        </div>
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
            <label>Nome do custo</label>
          </div>
          <input type="text" id="nomeOutroCusto" placeholder="Ex: Análise de água, Energia, Técnico...">
        </div>
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
            <label>Valor</label>
          </div>
          <div class="campo-input-unidade">
            <input type="text" inputmode="decimal" id="valorOutroCusto" placeholder="Ex: 350,00" onblur="formatarMoedaBlur(this)">
            <span class="campo-unidade">R$</span>
          </div>
        </div>
        <div id="msg-outro-custo-erro" style="display:none;color:#ef4444;font-size:13px;margin:4px 0 8px;text-align:center;font-weight:500"></div>
        <button class="botao-salvar" onclick="${dentro ? `salvarOutroCusto(${index})` : "salvarOutroCustoDispatch()"}">
          <svg viewBox="0 0 24 24" style="width:18px;height:18px;stroke:white;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>
          Salvar lançamento
        </button>
        <div class="separador-ou"><span>ou</span></div>
        <button class="botao-voltar-form" onclick="${dentro ? `abrirLancarCusto(${index})` : "abrirMenuCusto()"}">Voltar</button>
      </div>
    </div>
  `;
}

async function salvarOutroCusto(index = "") {
  // Aberto pelo menu (sem viveiro fixo): pega o viveiro escolhido no seletor.
  if (index === "" || index === null || index === undefined) {
    const sel = document.getElementById("viveiroOutroCusto");
    index = sel ? Number(sel.value) : NaN;
  }
  if (!(index >= 0) || !viveiros[index]) return;
  if (_bloqueioViveiro(index)) return;
  const botao = document.querySelector(".botao-salvar");
  if (botao?.disabled) return; // trava contra duplo toque

  const data = document.getElementById("dataOutroCusto").value;
  const descricao = document.getElementById("nomeOutroCusto").value.trim();
  const erroOutro = document.getElementById("msg-outro-custo-erro");
  const _erroOutro = (msg) => { if (erroOutro) { erroOutro.textContent = msg; erroOutro.style.display = "block"; } };
  if (erroOutro) erroOutro.style.display = "none";

  if (!descricao) { _erroOutro("Digite o nome do custo."); return; }
  // "Ração" é nome reservado: o custo de ração é derivado dos lançamentos, e
  // _montarCustoRacaoVirtual descarta qualquer registro com nome/categoria
  // "Ração" do ciclo ativo — o lançamento manual sumiria da tela.
  if (_normNomeCusto(descricao) === "racao") {
    _erroOutro('Para custo de ração use "Lançar ração" — esse nome é reservado.');
    return;
  }
  const categoria = descricao;
  const valor = parseMoedaBR(document.getElementById("valorOutroCusto").value);

  if (!data || isNaN(valor) || valor <= 0) { _erroOutro("Preencha todos os campos."); return; }

  // Feedback imediato + trava (spinner "Salvando...")
  const reabilitar = _travarBotao(botao, "Salvando...");

  const usuario = await pegarUsuarioLogado();
  if (!usuario) { reabilitar(); return; }

  const cicloId = viveiros[index].cicloId || null;
  const { data: salvo, error } = await supabaseClient
    .from("custos")
    .insert([{ user_id: usuario.id, viveiro_id: viveiros[index].id, tipo: "outro", nome_produto: descricao, valor, categoria, data, ciclo_id: cicloId }])
    .select();

  if (error) { _erroOutro("Erro ao salvar: " + error.message); reabilitar(); return; }

  if (!viveiros[index].custos) viveiros[index].custos = [];
  viveiros[index].custos.push({ id: salvo[0].id, tipo: "outro", produtoId: null, nomeProduto: descricao, quantidadeG: null, valor, categoria, data, observacao: null, cicloId });

  // Limpa o formulário para um novo lançamento
  document.getElementById("dataOutroCusto").value = _hojeLocal();
  document.getElementById("nomeOutroCusto").value = "";
  document.getElementById("valorOutroCusto").value = "";
  reabilitar();

  _toastSucesso(`Custo lançado: ${descricao} — R$ ${formatarNumeroBR(valor, 2)}`);
}

// Alterna, na tela "Outro custo", entre lançar para UM viveiro ou RATEAR entre
// vários — sem re-renderizar (preserva o que já foi digitado em data/nome/valor).
function _outroCustoSetModo(modo) {
  _outroCustoModo = modo;
  const um = document.getElementById("oc-sel-um");
  const rat = document.getElementById("oc-sel-ratear");
  if (um) um.style.display = modo === "um" ? "" : "none";
  if (rat) rat.style.display = modo === "ratear" ? "" : "none";
  document.querySelectorAll(".fin-modo-btn").forEach(b => b.classList.toggle("ativo", b.dataset.modo === modo));
}

// O botão Salvar (aberto pelo menu) decide qual caminho seguir.
function salvarOutroCustoDispatch() {
  if (_outroCustoModo === "ratear") return salvarOutroCustoRateado();
  return salvarOutroCusto("");
}

// Rateio de um custo avulso entre os viveiros MARCADOS: divide o valor
// igualmente e cria um "outro custo" em cada um (mesmo fluxo do custo manual).
async function salvarOutroCustoRateado() {
  if (_bloqueioEdicao()) return;
  const botao = document.querySelector(".botao-salvar");
  if (botao?.disabled) return; // trava contra duplo toque

  const data = document.getElementById("dataOutroCusto").value;
  const descricao = (document.getElementById("nomeOutroCusto").value || "").trim();
  const valorTotal = parseMoedaBR(document.getElementById("valorOutroCusto").value || "0");
  const erroOutro = document.getElementById("msg-outro-custo-erro");
  const _erro = (m) => { if (erroOutro) { erroOutro.textContent = m; erroOutro.style.display = "block"; } };
  if (erroOutro) erroOutro.style.display = "none";

  if (!descricao) { _erro("Digite o nome do custo."); return; }
  if (_normNomeCusto(descricao) === "racao") {
    _erro('Para custo de ração use "Lançar ração" — esse nome é reservado.'); return;
  }
  if (!data) { _erro("Informe a data."); return; }
  if (!valorTotal || valorTotal <= 0) { _erro("Informe um valor válido."); return; }

  const marcados = [...document.querySelectorAll(".oc-viv-check:checked")]
    .map(c => Number(c.value)).filter(i => viveiros[i]);
  if (marcados.length === 0) { _erro("Marque pelo menos um viveiro."); return; }

  const valorCada = _ratearIgual(valorTotal, marcados.length);

  const restaurar = _travarBotao(botao, "Salvando...");
  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurar(); return; }

  const linhas = marcados.map(i => ({
    user_id: usuario.id, viveiro_id: viveiros[i].id, tipo: "outro",
    nome_produto: descricao, valor: valorCada, categoria: descricao, data,
    ciclo_id: viveiros[i].cicloId || null, observacao: "Rateio entre viveiros",
  }));
  const { data: salvo, error } = await supabaseClient.from("custos").insert(linhas).select();
  if (error) { console.log(error); _erro("Erro ao salvar: " + error.message); restaurar(); return; }

  (salvo || []).forEach(row => {
    const v = viveiros.find(x => x.id === row.viveiro_id);
    if (!v) return;
    if (!v.custos) v.custos = [];
    v.custos.push({ id: row.id, tipo: "outro", produtoId: null, nomeProduto: descricao, quantidadeG: null, valor: valorCada, categoria: descricao, data, observacao: "Rateio entre viveiros", cicloId: row.ciclo_id });
  });
  restaurar();
  _toastSucesso(`R$ ${formatarNumeroBR(valorTotal, 2)} rateado em ${marcados.length} viveiro(s) — R$ ${formatarNumeroBR(valorCada, 2)} cada.`);
  abrirMenuCusto();
}

function abrirHistoricoCustosDireto(index) {
  document.getElementById("opcoes-historico").innerHTML = "";
  renderizarHistoricoCustos(index, "resultado-historico", true);
}

function abrirHistoricoCustos() {
  const index = document.getElementById("viveiroHistorico").value;
  if (index === "") return;
  document.getElementById("opcoes-historico").innerHTML = "";
  const voltarFixo = document.getElementById("voltar-menu-historico");
  if (voltarFixo) voltarFixo.style.display = "none";
  renderizarHistoricoCustos(index, "resultado-historico", false);
}

function _fmtQtdCusto(g) {
  if (!g || g <= 0) return "";
  if (g >= 1000) {
    const kg = g / 1000;
    return formatarNumeroBR(kg, Number.isInteger(kg) ? 0 : 2) + " kg";
  }
  return formatarNumeroBR(g, 0) + " g";
}

function _semAcento(s) {
  return String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "");
}

// Nomes digitados à mão são o mesmo insumo quando diferem só por acento,
// maiúscula ou espaço: "Análise de água", "Analise de agua" e "análise de
// água" são a mesma despesa. Agrupar por esta chave impede que o relatório
// mostre a mesma coisa quebrada em várias linhas com percentuais menores.
function _normNomeCusto(s) {
  return _semAcento(s).toLowerCase().replace(/\s+/g, " ").trim();
}

// Entre grafias do mesmo nome, mostra a que está acentuada.
function _melhorRotulo(atual, novo) {
  const temAcento = (x) => String(x) !== _semAcento(x);
  if (!atual) return novo;
  if (temAcento(novo) && !temAcento(atual)) return novo;
  return atual;
}

function _chaveCusto(c) {
  return c.produtoId ? ("id:" + c.produtoId) : ("nome:" + _normNomeCusto(c.nomeProduto || c.categoria || "Outros"));
}

// Registro de custo de Ração (derivado do ciclo ativo OU snapshot de ciclo
// encerrado): gerenciado pelo sistema, não editável nas telas de custo.
function _ehCustoRacao(c) {
  return !!(c && (c.derivado || (c.categoria === "Ração" && c.nomeProduto === "Ração")));
}

// Cabeçalho de data do extrato Detalhado: "24 JUL 2026"
function _cdDataHeader(dataStr) {
  const meses = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];
  const d = _parseDataLocal(dataStr);
  if (!d || isNaN(d.getTime())) return "Sem data";
  return d.getDate() + " " + meses[d.getMonth()] + " " + d.getFullYear();
}

// Menu de 3 pontinhos de cada lançamento do extrato Detalhado
function _cdToggleMenu(id) {
  _cdFecharMenus(id);
  const m = document.getElementById(id);
  if (m) m.classList.toggle("aberto");
}
function _cdFecharMenus(exceto) {
  document.querySelectorAll(".cd-menu.aberto").forEach(m => { if (m.id !== exceto) m.classList.remove("aberto"); });
}
document.addEventListener("click", (e) => {
  if (!e.target.closest(".cd-menu-wrap")) _cdFecharMenus();
});

// Custos pertencentes ao escopo pedido. "prep" = só a preparação atual (mesmo
// ciclo do viveiro; para lançamentos antigos sem ciclo, a partir da data de
// início da preparação). Sem isso, custos de ciclos já encerrados apareceriam
// na tela "custo de preparação", pois viveiro.custos guarda todo o histórico.
// Devolve pares { c, i } onde `i` é o índice REAL em viveiro.custos. Editar e
// excluir indexam o array original (viveiros[x].custos[i]), por isso o índice
// nunca pode vir de um array já filtrado — sairia mexendo no custo errado.
/* ═══════════════════════════════════════════════════════════════════════════
   CUSTOS DE UM CICLO JÁ ENCERRADO

   Por que isto existe: um cliente fechou o ciclo e só depois lembrou de uma
   despesa. A ideia inicial era reabrir o cultivo, lançar e fechar de novo.
   Não precisa, e seria perigoso: o encerramento APAGA rações, biometrias e
   despescas depois de congelá-las em JSON, então reabrir significaria
   restaurar tudo e re-congelar, com chance de o relatório sair diferente do
   que já foi impresso.

   Os custos, não. Eles continuam na tabela, marcados com o ciclo_id, e o
   relatório do ciclo encerrado os soma AO VIVO (ver _custosCicloAtivo). Um
   custo gravado com o id daquele ciclo entra no relatório sozinho, sem
   reabrir nada.

   O que faltava era por onde mexer: o histórico de custos é preso ao ciclo
   ATUAL do viveiro (ver _custosDoEscopoPares), então um custo de ciclo
   fechado ficaria invisível — o cliente lançaria e não conseguiria tirar.
   Daí esta tela, que lista, lança e remove, sempre do mesmo ciclo.
   ═══════════════════════════════════════════════════════════════════════════ */

function _cicloEncerradoPorId(index, cicloId) {
  const v = viveiros[index];
  if (!v) return null;
  return (v.ciclosFinalizados || []).find(c => String(c.cicloId || "") === String(cicloId || "")) || null;
}

function abrirCustosDoCicloEncerrado(index, cicloId, origem = "historico") {
  const viveiro = viveiros[index];
  const ciclo = _cicloEncerradoPorId(index, cicloId);
  const area = document.getElementById("area-gestao");
  if (!viveiro || !ciclo || !area) return;

  const ini = ciclo.dataPreparacao || ciclo.dataPovoamento || "";
  const fim = ciclo.dataEncerramento || "";
  // Mesma função que o relatório usa para somar: o que aparece aqui é
  // exatamente o que entra no "Custos manuais" de lá.
  const custos = _custosManuaisDoCiclo(viveiro.custos, ciclo.cicloId, ini, fim)
    .slice().sort((a, b) => String(a.data).localeCompare(String(b.data)));
  const total = custos.reduce((s, c) => s + (Number(c.valor) || 0), 0);

  area.innerHTML = `
    <h3 class="titulo-secao">Custos do ciclo — ${abreviarViveiro(ciclo.nomeViveiro || viveiro.nome)}</h3>
    <div class="cfg-wrap">
      <p class="cfg-secao-desc">Ciclo encerrado em ${formatarData(fim)}. O que você lançar aqui entra no
      relatório deste ciclo, sem reabrir o cultivo. O rateio de custos fixos não muda: ele ficou congelado no encerramento.</p>

      <div class="ma-resumo">
        <span>${custos.length} custo${custos.length !== 1 ? "s" : ""} lançado${custos.length !== 1 ? "s" : ""} neste ciclo</span>
        <b>R$ ${formatarNumeroBR(total, 2)}</b>
      </div>

      <div class="ma-lista">
        ${custos.length === 0 ? `<p class="ma-vazio">Nenhum custo lançado à mão neste ciclo.</p>` : custos.map(c => `
          <div class="ma-item">
            <div class="ma-item-info">
              <span class="ma-item-nome">${_esc(c.nomeProduto || c.categoria || "Custo")}</span>
              <span class="ma-item-regra">${formatarData(c.data)} · R$ ${formatarNumeroBR(Number(c.valor) || 0, 2)}${
                (c.observacao || "").startsWith("Automático") ? " · automático" : ""}</span>
            </div>
            <div class="ma-item-acoes">
              <button class="ma-btn-ic" title="Excluir"
                onclick="_excluirCustoDoCicloEncerrado(${index},'${_jsAttr(c.id)}','${_jsAttr(cicloId)}','${_jsAttr(origem)}', this)">🗑️</button>
            </div>
          </div>`).join("")}
      </div>

      <div class="cce-form">
        <div class="vv-secao-lbl">Lançar custo esquecido</div>
        <div class="campo-form">
          <div class="campo-label"><label>Data</label></div>
          <input type="date" id="cceData" value="${fim}" min="${ini}" max="${_hojeLocal()}">
        </div>
        <div class="campo-form">
          <div class="campo-label"><label>Descrição</label></div>
          <input type="text" id="cceNome" placeholder="Ex.: Frete da despesca" autocomplete="off">
        </div>
        <div class="campo-form">
          <div class="campo-label"><label>Valor (R$)</label></div>
          <input type="text" id="cceValor" inputmode="decimal" placeholder="Ex.: 350,00" onblur="formatarMoedaBlur(this)">
        </div>
        <div id="cce-erro" style="display:none;color:#ef4444;font-size:13px;margin:4px 0 8px;text-align:center;font-weight:500"></div>
        <button class="botao-salvar" onclick="_salvarCustoDoCicloEncerrado(${index},'${_jsAttr(cicloId)}','${_jsAttr(origem)}', this)">
          Lançar neste ciclo
        </button>
      </div>

      <button class="botao-voltar-form" style="margin-top:10px"
        onclick="mostrarRelatorioCiclo(${index}, _cicloEncerradoPorId(${index},'${_jsAttr(cicloId)}'), '${_jsAttr(origem)}')">
        Voltar ao relatório
      </button>
    </div>
  `;
}

async function _salvarCustoDoCicloEncerrado(index, cicloId, origem, botao) {
  if (_bloqueioViveiro(index)) return;
  if (botao?.disabled) return;                       // trava contra duplo toque
  const ciclo = _cicloEncerradoPorId(index, cicloId);
  if (!ciclo) return;

  const cx = document.getElementById("cce-erro");
  const erro = (msg) => { if (cx) { cx.textContent = msg; cx.style.display = "block"; } };
  if (cx) cx.style.display = "none";

  const data = document.getElementById("cceData").value;
  const descricao = document.getElementById("cceNome").value.trim();
  const valor = parseMoedaBR(document.getElementById("cceValor").value);

  if (!descricao) { erro("Digite o nome do custo."); return; }
  // Mesmo nome reservado do lançamento normal: o custo de ração é derivado dos
  // lançamentos de ração, e um registro chamado "Ração" seria descartado na
  // montagem do relatório — o cliente lançaria e o valor sumiria.
  if (_normNomeCusto(descricao) === "racao") {
    erro('Para ração use o histórico de ração — esse nome é reservado.'); return;
  }
  if (!data || isNaN(valor) || valor <= 0) { erro("Preencha a data e um valor maior que zero."); return; }

  const reabilitar = _travarBotao(botao, "Salvando...");
  const usuario = await pegarUsuarioLogado();
  if (!usuario) { reabilitar(); return; }

  // O ciclo_id é o do ciclo ENCERRADO, não o atual do viveiro — é isso que faz
  // o custo cair no relatório certo.
  const { data: salvo, error } = await supabaseClient
    .from("custos")
    .insert([{
      user_id: usuario.id, viveiro_id: viveiros[index].id, tipo: "outro",
      nome_produto: descricao, valor, categoria: descricao, data, ciclo_id: cicloId || null,
    }])
    .select();

  if (error || !salvo || !salvo.length) {
    erro("Erro ao salvar: " + (error?.message || "tente novamente."));
    reabilitar();
    return;
  }

  if (!viveiros[index].custos) viveiros[index].custos = [];
  viveiros[index].custos.push({
    id: salvo[0].id, tipo: "outro", produtoId: null, nomeProduto: descricao,
    quantidadeG: null, valor, categoria: descricao, data, observacao: null, cicloId: cicloId || null,
  });

  _toastSucesso(`Custo lançado no ciclo: ${descricao} — R$ ${formatarNumeroBR(valor, 2)}`);
  abrirCustosDoCicloEncerrado(index, cicloId, origem);   // redesenha com o total novo
}

async function _excluirCustoDoCicloEncerrado(index, custoId, cicloId, origem, botao) {
  if (_bloqueioViveiro(index)) return;
  if (botao?.disabled) return;
  const restaurar = _travarBotao(botao, "…");

  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurar(); return; }

  const { error } = await supabaseClient
    .from("custos").delete().eq("id", custoId).eq("user_id", usuario.id);
  if (error) {
    console.log(error);
    restaurar();
    _toastErro("Não deu para excluir. Confira a conexão e tente de novo.");
    return;
  }

  // Só tira da memória depois do banco confirmar: ao contrário, o custo sumia
  // da tela e continuava lá, e o relatório voltava a mostrá-lo na recarga.
  viveiros[index].custos = (viveiros[index].custos || []).filter(c => c.id !== custoId);
  _toastSucesso("Custo excluído.");
  abrirCustosDoCicloEncerrado(index, cicloId, origem);
}

/* ═══════════════════════════════════════════════════════════════════════════
   RECEITA E LUCRO DE UM CICLO ENCERRADO — fonte única

   Esta conta existia copiada em dois lugares: no relatório do ciclo e no
   ranking do relatório geral. Idênticas hoje, mas duas cópias divergem na
   primeira correção que alguém fizer em uma só, e aí o mesmo cultivo passa a
   valer dois números diferentes dependendo da tela. Com a tela inicial
   somando o lucro do ano, viraria a terceira cópia.
   ═══════════════════════════════════════════════════════════════════════════ */

/*
 * Receita bruta: as despescas parciais pelo preço de cada uma, mais a despesca
 * final pelo preço de venda do ciclo.
 *
 * O fallback para o preço final vale SÓ para registros antigos. Desde
 * 28/08/2026 o preço é obrigatório ao lançar e ao editar uma despesca parcial,
 * então despesca nova nunca cai nele. Continua aqui para não zerar a receita
 * de ciclos já fechados — tirá-lo mudaria relatório antigo que já foi impresso.
 *
 * Função pura -> tem teste.
 */
function _receitaDoCiclo(ciclo) {
  const precoFinal = Number(ciclo?.precoVenda) || 0;
  const parciais = (ciclo?.despescas || []).reduce((s, d) => {
    const p = Number(d.precoKg) > 0 ? Number(d.precoKg) : precoFinal;
    return s + (Number(d.quantidadeKg) || 0) * p;
  }, 0);
  return parciais + (Number(ciclo?.producaoFinal) || 0) * precoFinal;
}

/*
 * Receita, custo e lucro de um ciclo encerrado.
 *
 * lucro vem null, não zero, quando não há preço de venda lançado: zero entraria
 * nas somas e nas médias como se o produtor tivesse trabalhado de graça.
 */
function _lucroDoCiclo(viveiro, ciclo) {
  const ini = ciclo?.dataPreparacao || ciclo?.dataPovoamento;
  const cc = _custosCicloAtivo(viveiro || { custos: [] }, ciclo?.cicloId, ini,
                               ciclo?.dataEncerramento, ciclo?.custoFixoRateado);
  const receita = _receitaDoCiclo(ciclo);
  return { receita, custo: cc.total, cc, lucro: receita > 0 ? receita - cc.total : null };
}

/*
 * Lucro somado dos ciclos ENCERRADOS no ano. É o que a tela inicial mostra.
 *
 * Só ciclo fechado entra: cultivo em andamento ainda não vendeu nada, e contar
 * uma estimativa como lucro realizado seria mentir para quem está decidindo
 * com base nesse número. Em janeiro, portanto, começa zerado — e tem que ser
 * assim mesmo.
 *
 * Função pura -> tem teste.
 */
function _lucroDoAno(lista, ano) {
  const alvo = String(ano);
  let total = 0, ciclos = 0;
  (lista || []).forEach((v) => {
    (v?.ciclosFinalizados || []).forEach((c) => {
      if (String(c?.dataEncerramento || "").substring(0, 4) !== alvo) return;
      const r = _lucroDoCiclo(v, c);
      if (r.lucro === null) return;   // sem preço lançado não entra na soma
      total += r.lucro;
      ciclos++;
    });
  });
  return { total, ciclos };
}

function _custosDoEscopoPares(viveiro) {
  const pares = (viveiro.custos || []).map((c, i) => ({ c, i }));
  // Mesma regra de _custosManuaisDoCiclo, que é a fonte única usada pelo card
  // "Custo parcial", pelo simular venda e pelo relatório: casa pelo ciclo
  // quando os dois lados têm id; senão, cai na janela de datas do ciclo.
  // Antes esta tela devolvia viveiro.custos cru — o array guarda a vida inteira
  // do viveiro, então custo de um cultivo aparecia no seguinte, e o total não
  // batia com o que as outras telas mostravam.
  const ini = viveiro.dataPreparacao || viveiro.dataPovoamento || "";
  const fim = _hojeLocal();
  const cicloId = viveiro.cicloId;
  return pares.filter(({ c }) => {
    if (cicloId && c.cicloId) return c.cicloId === cicloId;
    return (!ini || !fim) ? true : (String(c.data || "") >= ini && String(c.data || "") <= fim);
  });
}

function _custosDoEscopo(viveiro) {
  return _custosDoEscopoPares(viveiro).map(p => p.c);
}

function renderizarHistoricoCustos(index, elementoId, direto) {
  const viveiro = viveiros[index];
  const resultado = document.getElementById(elementoId);
  const pares = _custosDoEscopoPares(viveiro);
  const custos = pares.map(p => p.c);
  // Rateio dos custos fixos (funcionário/energia/limpeza) do ciclo atual — só de
  // leitura, para o total desta tela bater com o "Custo parcial" do viveiro.
  // rateioItens: o mesmo rateio SEPARADO por item, para listar um card por custo
  // (funcionário, energia, limpeza…) em vez de um monte só. A soma bate.
  const _iniCustos = viveiro.dataPreparacao || viveiro.dataPovoamento;
  const rateioFixo = _custoFixoRateado(_iniCustos, _hojeLocal(), viveiro);
  const rateioItens = _custoFixoRateadoPorItem(_iniCustos, _hojeLocal(), viveiro);
  const totalCustos = custos.reduce((s, c) => s + Number(c.valor), 0) + rateioFixo;

  // Agrupa por produto/nome — soma quantidade e valor (sem datas)
  const grupos = {};
  custos.forEach(c => {
    const chave = _chaveCusto(c);
    if (!grupos[chave]) grupos[chave] = { chave, nome: c.nomeProduto || c.categoria || "Custo", quantidadeG: 0, valor: 0 };
    else grupos[chave].nome = _melhorRotulo(grupos[chave].nome, c.nomeProduto || c.categoria || "Custo");
    grupos[chave].valor += Number(c.valor) || 0;
    if (c.quantidadeG) grupos[chave].quantidadeG += Number(c.quantidadeG);
    // Ração é calculada dos lançamentos (e inclui snapshots de ciclos
    // encerrados) — não pode ser editada/excluída por esta tela
    if (_ehCustoRacao(c)) grupos[chave].soLeitura = true;
  });
  const lista = Object.values(grupos).sort((a, b) => b.valor - a.valor);

  // ── Pastilhas por categoria ───────────────────────────────────────────────
  // Antes era o MESMO círculo verde de cifrão repetido em toda linha. Ícone
  // que não muda não informa nada: ocupa 32px pra dizer o que a tela toda já
  // diz. Agora a cor e o desenho vêm da categoria, então ração, probiótico e
  // calcário se separam antes da leitura.
  const _cxChip = (c) => {
    const k = _cxCategoriaChave(c);
    return `<div class="cx-ico cx-ico-${k}"><svg viewBox="0 0 24 24">${_CX_ICONES[k]}</svg></div>`;
  };

  // Corpo conforme o modo escolhido
  let corpo;
  if (_custoModo === "detalhado") {
    // EXTRATO, no modelo do banco: a data fica FORA do cartão e o dia inteiro
    // mora num cartão só, com fio de 1px entre as linhas. Antes cada
    // lançamento era um cartão solto de três linhas — e a terceira quase
    // vazia, só a quantidade de um lado e os três pontinhos do outro. Medido:
    // 121px por lançamento contra 56px agora.
    const itens = pares.slice()
      .sort((a, b) => String(b.c.data || "").localeCompare(String(a.c.data || "")));
    if (itens.length === 0) {
      corpo = `<p class="sobrevivencia-texto">Nenhum custo lançado.</p>`;
    } else {
      // Agrupa por dia mantendo a ordem (já vem do mais recente para o mais
      // antigo), para poder somar o total de cada dia: três lançamentos de
      // R$ 22,63 somam R$ 67,89 e ninguém soma de cabeça enquanto rola.
      const dias = [];
      itens.forEach(({ c, i }) => {
        const chave = String(c.data || "");
        const ultimo = dias[dias.length - 1];
        if (!ultimo || ultimo.chave !== chave) dias.push({ chave, data: c.data, itens: [{ c, i }] });
        else ultimo.itens.push({ c, i });
      });

      corpo = dias.map(dia => {
        const totalDia = dia.itens.reduce((s, x) => s + (Number(x.c.valor) || 0), 0);
        const linhas = dia.itens.map(({ c, i }) => {
          const racao = _ehCustoRacao(c);
          const qtd = _fmtQtdCusto(c.quantidadeG);
          // "Automático", e não "Lançamento automático": com a quantidade do
          // lado a legenda longa estourava a linha e vinha cortada.
          const sub = [racao ? "Automático" : (c.categoria || "Insumo"), qtd].filter(Boolean).join(" · ");
          return _cxLinha({
            chip: _cxChip(c),
            nome: c.nomeProduto || c.categoria || "Custo",
            sub,
            valor: Number(c.valor) || 0,
            id: `custo-row-${index}-${i}`,
            acoes: racao ? null : {
              menuId: `cd-menu-${index}-${i}`,
              editar: `abrirEdicaoCusto(${index},${i},'${elementoId}',${_dArg(direto)})`,
              excluir: `confirmarExcluirCusto(${index},${i},'${elementoId}',${_dArg(direto)})`,
              rotulo: "lançamento",
            },
          });
        }).join("");
        return `<div class="cx-dia">
            <span class="cx-dia-data">${_cdDataHeader(dia.data)}</span>
            <span class="cx-dia-val">R$ ${formatarNumeroBR(totalDia, 2)}</span>
          </div>
          <div class="cx-cartao">${linhas}</div>`;
      }).join("");

      if (rateioFixo > 0) {
        corpo += `<div class="cx-dia">
            <span class="cx-dia-data">Custos fixos</span>
            <span class="cx-dia-val">R$ ${formatarNumeroBR(rateioFixo, 2)}</span>
          </div>
          <div class="cx-cartao">${rateioItens.map((it, ri) => _cxLinha({
            chip: _cxChip({ categoria: it.categoria, nomeProduto: it.nome }),
            nome: it.nome,
            sub: `${it.categoria} · rateio automático`,
            valor: it.valor,
            acoes: it.chave ? {
              menuId: `cf-det-${index}-${ri}`,
              editar: `abrirCustoFixoPelaChave('${_encArg(it.chave)}')`,
              rotuloEditar: "Editar custo fixo",
            } : null,
          })).join("")}</div>`;
      }
    }
  } else {
    // GERAL: cada produto somado num total só (sem datas).
    corpo = lista.length === 0 && rateioItens.length === 0
      ? `<p class="sobrevivencia-texto">Nenhum custo lançado.</p>`
      : `<div class="cx-cartao cx-geral">${
          lista.map((g, gi) => {
            const qtd = _fmtQtdCusto(g.quantidadeG);
            // A fatia no total é o que a tela não respondia: a ração ser dois
            // terços do cultivo só aparecia para quem dividisse na mão.
            const pct = totalCustos > 0 ? Math.round(g.valor / totalCustos * 100) : 0;
            return _cxLinha({
              chip: _cxChip({ categoria: g.nome, nomeProduto: g.nome }),
              nome: g.nome,
              sub: [qtd, `${pct}% do total`].filter(Boolean).join(" · "),
              valor: g.valor,
              id: `cg-${index}-${gi}`,
              pct,
              acoes: g.soLeitura ? null : {
                menuId: `cg-menu-${index}-${gi}`,
                editar: `abrirEditarGrupoCusto(${index},'${_encArg(g.chave)}','${elementoId}',${_dArg(direto)})`,
                excluir: `confirmarExcluirGrupoCusto(${index},${gi},'${_encArg(g.chave)}','${elementoId}',${_dArg(direto)})`,
                rotulo: "custo",
              },
            });
          }).join("")
        }${
          rateioItens.map((it, ri) => {
            const pct = totalCustos > 0 ? Math.round(it.valor / totalCustos * 100) : 0;
            return _cxLinha({
              chip: _cxChip({ categoria: it.categoria, nomeProduto: it.nome }),
              nome: it.nome,
              sub: `${it.categoria} · ${pct}% do total`,
              valor: it.valor,
              pct,
              acoes: it.chave ? {
                menuId: `cf-ger-${index}-${ri}`,
                editar: `abrirCustoFixoPelaChave('${_encArg(it.chave)}')`,
                rotuloEditar: "Editar custo fixo",
              } : null,
            });
          }).join("")
        }</div>`;
  }

  const temConteudo = custos.length > 0 || rateioFixo > 0;
  resultado.innerHTML = `
    <div class="cx-tela">
    <div class="cx-cab">
      <h3>Custos</h3>
      <span class="cx-cab-viveiro">${_esc(viveiro.nome)}</span>
    </div>
    <div class="cx-abas">
      <button class="cx-aba ${_custoModo === "geral" ? "ativo" : ""}" onclick="_custoModo='geral';renderizarHistoricoCustos(${index},'${elementoId}',${_dArg(direto)})">Geral</button>
      <button class="cx-aba ${_custoModo === "detalhado" ? "ativo" : ""}" onclick="_custoModo='detalhado';renderizarHistoricoCustos(${index},'${elementoId}',${_dArg(direto)})">Detalhado</button>
    </div>
    <div class="cx-topo">
      <span class="cx-topo-lbl">Total de custos</span>
      <span class="cx-topo-val">R$ ${formatarNumeroBR(totalCustos, 2)}</span>
    </div>
    ${corpo}
    ${temConteudo ? `<button class="custo-imprimir" onclick="imprimirCustos(${index})"><svg viewBox="0 0 24 24"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg> Imprimir</button>` : ""}
    <button class="botao-voltar-form" onclick="${_custoVoltarAcao(index, direto)}">Voltar</button>
    </div>
  `;
}

/* ───────────────────────────────────────────────────────────────────────────
   Peças das telas de Custos

   Uma linha de extrato só, usada pelos dois modos. Antes o Geral e o
   Detalhado montavam HTML cada um do seu jeito, com nomes de classe
   diferentes para a mesma coisa — mexer no espaçamento de um não alcançava o
   outro, e foi assim que eles foram ficando diferentes um do outro.
   ─────────────────────────────────────────────────────────────────────────── */
function _cxLinha({ chip, nome, sub, valor, id, pct, acoes }) {
  const temBarra = typeof pct === "number";
  return `<div class="cx-linha${temBarra ? " cx-linha-barra" : ""}"${id ? ` id="${id}"` : ""}>
    ${chip}
    <div class="cx-texto">
      <span class="cx-nome">${_esc(nome)}</span>
      ${sub ? `<span class="cx-sub">${_esc(sub)}</span>` : ""}
    </div>
    <span class="cx-valor">R$ ${formatarNumeroBR(valor, 2)}</span>
    ${acoes ? `<div class="cd-menu-wrap cx-menu-wrap">
        <button class="cd-menu-btn cx-menu-btn" onclick="_cdToggleMenu('${acoes.menuId}')" aria-label="Opções">⋮</button>
        <div class="cd-menu" id="${acoes.menuId}">
          <button onclick="_cdFecharMenus();${acoes.editar}">${acoes.rotuloEditar || `Editar ${acoes.rotulo}`}</button>
          ${/* Excluir é OPCIONAL. A linha do custo fixo no extrato abre a
                edição, mas não oferece excluir: apagar um custo fixo dali
                tiraria mão de obra, energia e aluguel de TODOS os viveiros e
                de todo o histórico, a partir de uma tela que mostra um
                viveiro só. Quem exclui é a tela de Custos fixos, onde dá
                para ver o estrago. */ ""}
          ${acoes.excluir ? `<button class="cd-menu-excluir" onclick="_cdFecharMenus();${acoes.excluir}">Excluir ${acoes.rotulo}</button>` : ""}
        </div>
      </div>`
      : `<span class="cx-auto" title="Calculado pelo sistema">auto</span>`}
    ${temBarra ? `<div class="cx-barra"><i style="width:${Math.max(pct, 2)}%"></i></div>` : ""}
  </div>`;
}

// Desenhos das pastilhas. Traço fino, 24x24, como todo ícone da casa.
const _CX_ICONES = {
  racao:    `<image href="assets/icone-produto-saco.webp?v=20261119" width="24" height="24"/>`,
  probio:   `<image href="assets/icone-produto-bombona.webp?v=20261119" width="24" height="24"/>`,
  calcario: `<image href="assets/icone-produto-saco.webp?v=20261119" width="24" height="24"/>`,
  saco:     `<image href="assets/icone-produto-saco.webp?v=20261119" width="24" height="24"/>`,
  balde:    `<ellipse cx="12" cy="5" rx="8" ry="2.5"/><path d="m4 5 2 15q6 3 12 0l2-15M5 7v3a7 7 0 0 0 14 0V7"/>`,
  aditivo:  `<path d="M9 2v6.3L3.8 17A2.4 2.4 0 0 0 5.9 21h12.2a2.4 2.4 0 0 0 2.1-4L15 8.3V2"/><line x1="8" y1="2" x2="16" y2="2"/>`,
  // Três pontinhos = um punhado de pós-larva. Qualquer desenho de camarão
  // vira rabisco a 16px; três círculos continuam legíveis.
  larva:    `<circle cx="9" cy="9" r="2.4"/><circle cx="15.5" cy="11" r="2.4"/><circle cx="11" cy="15.5" r="2.4"/>`,
  operacao: `<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/>`,
  energia:  `<polygon points="13 2 3 14 11 14 10 22 21 10 13 10 13 2"/>`,
  outro:    `<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/>`,
};

// Qual pastilha serve este custo. A categoria é texto livre (vem do cadastro
// do produto e do custo fixo), então casa por palavra e cai em "outro" quando
// não reconhece — nunca fica sem ícone.
function _cxCategoriaChave(c) {
  const t = `${(c && c.categoria) || ""} ${(c && c.nomeProduto) || ""}`
    .toLowerCase()
    .normalize("NFD").replace(/[̀-ͯ]/g, "");   // tira acento: "calcario" casa com "Calcário"
  // (^|[^a-z]) e não só "racao": a palavra "operacao" TERMINA em "racao", e
  // com o padrão solto a Operação saía com a tigela de ração.
  if (/(^|[^a-z])racao/.test(t)) return "racao";
  if (/larva|povoament|semente/.test(t)) return "larva";
  // Embalagens conhecidas têm prioridade sobre a categoria genérica.
  if (/melac|melass/.test(t)) return "balde";
  if (/bactinil|acido.*organic|bokash|bocach|potass|cloreto|oxido|dolomit|calcar/.test(t)) return "saco";
  if (/probiot|bacter|ponddetox|pond.?detox|bm\s*pro|protr/.test(t)) return "probio";
  if (/calcar|dolomit|calcio|cal /.test(t)) return "calcario";
  if (/aditiv|fertiliz|melac|quimic/.test(t)) return "aditivo";
  if (/energia|luz|combustiv|diesel|oleo/.test(t)) return "energia";
  if (/funcionar|mao de obra|pessoal|operac|servic|limpeza|manutenc/.test(t)) return "operacao";
  return "outro";
}

// Serializa o parâmetro `direto` para dentro de um onclick="..." (atributo com
// aspas duplas): booleano vira true/false; texto vira 'prep' com aspas simples,
// pois aspas duplas encerrariam o atributo.
function _dArg(d) { return typeof d === "string" ? `'${d}'` : String(!!d); }

// encodeURIComponent NÃO escapa o apóstrofo, que fecharia o literal de string
// dentro de onclick="...(' ... ')". decodeURIComponent devolve %27 como ', então
// os consumidores continuam recebendo a chave original.
function _encArg(s) { return encodeURIComponent(s).replace(/'/g, "%27"); }

// Destino do "Voltar" da tela de custos, conforme de onde ela foi aberta:
// "prep" = tela do viveiro em preparação; true = histórico direto; false = opções.
function _custoVoltarAcao(index, direto) {
  if (direto === "prep") return `mostrarViveiroSemCiclo(${index})`;
  return direto ? `mostrarHistoricoDoViveiroDireto(${index})` : `voltarOpcoesHistorico()`;
}

// Custos do viveiro que ainda está em preparação (aberto pela tela do viveiro)
function verCustosPreparacao(index) {
  esconderMenu();
  const area = document.getElementById("area-gestao");
  // O wrapper .form-lancamento mantém a largura confortável no desktop
  area.innerHTML = `<div class="form-lancamento"><div id="prep-custos-area"></div></div>`;
  renderizarHistoricoCustos(index, "prep-custos-area", "prep");
}

function abrirEditarGrupoCusto(index, chaveEnc, elementoId, direto) {
  salvarScroll();
  const chave = decodeURIComponent(chaveEnc);
  const v = viveiros[index];
  const grupo = _custosDoEscopo(v).filter(c => _chaveCusto(c) === chave);
  if (!grupo.length) return;
  if (grupo.some(_ehCustoRacao)) {
    _toastErro("O custo de Ração é calculado dos lançamentos — edite os lançamentos de ração.");
    return;
  }
  const isProduto = chave.startsWith("id:");
  const nome = grupo[0].nomeProduto || grupo[0].categoria || "Custo";
  const valor = grupo.reduce((s, c) => s + (Number(c.valor) || 0), 0);
  const somaQtd = grupo.reduce((s, c) => s + (Number(c.quantidadeG) || 0), 0); // gramas
  const prod = isProduto ? produtos.find(p => p.id === grupo[0].produtoId) : null;
  // Unidade padrão: kg, exceto quando a quantidade é menor que 1 kg
  _editCustoUnidade = (somaQtd > 0 && somaQtd < 1000) ? "g" : "kg";
  const qtdNaUnidade = somaQtd > 0 ? (_editCustoUnidade === "kg" ? somaQtd / 1000 : somaQtd) : "";

  const resultado = document.getElementById(elementoId);
  resultado.innerHTML = `
    <h3 class="titulo-secao">Editar custo</h3>
    <div class="cfg-wrap">
      <div class="campo-form">
        <div class="campo-label"><svg class="campo-icone" viewBox="0 0 24 24"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg><label>Nome do custo</label></div>
        <input type="text" id="editCustoNome" value="${nome.replace(/"/g, "&quot;")}" ${isProduto ? "disabled" : ""}>
        ${isProduto ? `<p class="rc-print-dica">Nome vem do cadastro do produto (Insumos).</p>` : ""}
      </div>
      ${isProduto ? `
      <div class="campo-form">
        <div class="campo-label">
          <svg class="campo-icone" viewBox="0 0 24 24"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><line x1="3" y1="6" x2="21" y2="6"/><path d="M16 10a4 4 0 0 1-8 0"/></svg>
          <label>Quantidade utilizada</label>
          <div class="unidade-toggle">
            <button type="button" class="unidade-btn ${_editCustoUnidade === 'g' ? 'ativo' : ''}" id="btnEditUnidadeG" onclick="selecionarUnidadeEdit('g',${index},'${chaveEnc}')">g</button>
            <button type="button" class="unidade-btn ${_editCustoUnidade === 'kg' ? 'ativo' : ''}" id="btnEditUnidadeKg" onclick="selecionarUnidadeEdit('kg',${index},'${chaveEnc}')">kg</button>
            ${Number(prod?.pesoKg) > 0 ? `
            <button type="button" class="unidade-btn ${_editCustoUnidade === 'saco' ? 'ativo' : ''}" id="btnEditUnidadeSaco" onclick="selecionarUnidadeEdit('saco',${index},'${chaveEnc}')">saco</button>` : ""}
          </div>
        </div>
        <input type="text" inputmode="decimal" id="editCustoQtd" value="${qtdNaUnidade}" min="0" step="any" oninput="recalcularValorEditCusto(${index},'${chaveEnc}')">
      </div>` : ""}
      <div class="campo-form">
        <div class="campo-label"><svg class="campo-icone" viewBox="0 0 24 24"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg><label>Valor total (R$)</label></div>
        <input type="text" inputmode="decimal" id="editCustoValor" value="${valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}" onblur="formatarMoedaBlur(this)">
        ${prod ? (() => {
          // O preço mostrado é o DESTE lançamento, não o do catálogo: se o
          // produto reajustou depois, corrigir a quantidade aqui não pode
          // trazer o preço novo para um custo do passado.
          const pKg = _precoGramaDoLancamento(grupo, prod) * 1000;
          const pCat = (Number(prod.custoPorGrama) || 0) * 1000;
          const mudou = pKg > 0 && Math.abs(pKg - pCat) > 0.005;
          return `<p class="rc-print-dica">Recalculado pelo preço deste lançamento (R$ ${formatarNumeroBR(pKg, 2)}/kg). Você ainda pode ajustar o valor na mão.${mudou ? ` Hoje o produto está R$ ${formatarNumeroBR(pCat, 2)}/kg.` : ""}</p>`;
        })() : ""}
      </div>
      <div id="msg-edit-custo" style="display:none;color:#ef4444;font-size:13px;margin:0 0 8px;text-align:center;font-weight:500"></div>
      <button class="botao-salvar" onclick="_executarSalvamento(this, () => salvarEdicaoGrupoCusto(${index},'${chaveEnc}','${elementoId}',${_dArg(direto)}))">Salvar alterações</button>
      <button class="botao-voltar-form" style="margin-top:10px" onclick="renderizarHistoricoCustos(${index},'${elementoId}',${_dArg(direto)}); restaurarScroll()">Voltar</button>
    </div>
  `;
}

async function salvarEdicaoGrupoCusto(index, chaveEnc, elementoId, direto) {
  if (_bloqueioViveiro(index)) return;
  const botao = document.querySelector(".botao-salvar");
  if (botao?.disabled) return; // trava contra duplo toque
  const chave = decodeURIComponent(chaveEnc);
  const msg = document.getElementById("msg-edit-custo");
  const erro = t => { if (msg) { msg.textContent = t; msg.style.display = "block"; } };
  const v = viveiros[index];
  const grupo = _custosDoEscopo(v).filter(c => _chaveCusto(c) === chave);
  if (!grupo.length) return;
  if (grupo.some(_ehCustoRacao)) {
    _toastErro("O custo de Ração é calculado dos lançamentos — edite os lançamentos de ração.");
    return;
  }
  const isProduto = chave.startsWith("id:");
  const novoNome = isProduto ? (grupo[0].nomeProduto || grupo[0].categoria) : document.getElementById("editCustoNome").value.trim();
  const novoValor = parseMoedaBR(document.getElementById("editCustoValor").value);
  if (!novoNome) { erro("Informe o nome do custo."); return; }
  if (isNaN(novoValor) || novoValor < 0) { erro("Informe um valor válido."); return; }

  // Quantidade: para produto, respeita o que foi editado; para outros custos, mantém o que havia
  let somaQtd;
  if (isProduto) {
    const qtdRaw = parseDecimalBR(document.getElementById("editCustoQtd")?.value);
    if (isNaN(qtdRaw) || qtdRaw <= 0) { erro("Informe a quantidade utilizada."); return; }
    // _paraGramas, e não a conta na mão: a tela oferece g, kg E saco, e uma
    // conta que só conhece kg gravava "2 gramas" onde a pessoa quis 2 sacos.
    const prodGrupo = produtos.find(p => p.id === grupo[0].produtoId);
    somaQtd = _paraGramas(qtdRaw, _editCustoUnidade, prodGrupo);
    if (somaQtd === null) { erro("Este produto não tem peso de saco cadastrado."); return; }
  } else {
    somaQtd = grupo.reduce((s, c) => s + (Number(c.quantidadeG) || 0), 0);
  }
  const ids = grupo.map(c => c.id).filter(Boolean);
  if (!ids.length) { erro("Este custo não pode ser editado por aqui."); return; }

  const restaurar = _travarBotao(botao, "Salvando...");
  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurar(); return; }

  const cicloIdGrupo = grupo[0].cicloId || null; // preserva o ciclo do custo editado
  // Renomear tem que renomear no relatório também. O relatório financeiro
  // agrupa por CATEGORIA; mantendo a categoria antiga, a pessoa corrigia
  // "Tecnico" para "Técnico" e o relatório continuava mostrando o errado.
  // Em produto, a categoria é do catálogo e não se mexe.
  const novaCategoria = isProduto ? grupo[0].categoria : novoNome;
  const campos = {
    tipo: grupo[0].tipo, produto_id: grupo[0].produtoId || null, nome_produto: novoNome,
    quantidade_g: somaQtd > 0 ? somaQtd : null, valor: novoValor,
    categoria: novaCategoria, data: grupo[0].data, observacao: null, ciclo_id: cicloIdGrupo,
  };

  // ORDEM: primeiro ATUALIZA um dos lançamentos, depois apaga os irmãos.
  // Antes era o contrário — apagava o grupo inteiro e só então gravava o
  // consolidado. Se a segunda chamada falhasse (internet caindo no meio, erro
  // do banco), o custo simplesmente sumia, e a pessoa via "Erro ao salvar" sem
  // saber que já tinha perdido o lançamento. Nesta ordem, falha na primeira não
  // muda nada; falha na segunda deixa uma repetição visível, que dá para
  // corrigir. Perder é pior que repetir.
  const principal = ids[0];
  const irmaos = ids.slice(1);

  const up = await supabaseClient.from("custos")
    .update(campos).eq("id", principal).eq("user_id", usuario.id);
  if (up.error) { restaurar(); erro("Erro ao salvar: " + up.error.message); return; }

  if (irmaos.length) {
    const del = await supabaseClient.from("custos")
      .delete().in("id", irmaos).eq("user_id", usuario.id);
    if (del.error) {
      restaurar();
      _toastErro("Salvou, mas sobraram lançamentos repetidos. Recarregue e confira.");
      return;
    }
  }

  v.custos = (v.custos || []).filter(c => !irmaos.includes(c.id));
  const alvo = v.custos.find(c => c.id === principal);
  if (alvo) Object.assign(alvo, {
    tipo: campos.tipo, produtoId: campos.produto_id, nomeProduto: novoNome,
    quantidadeG: campos.quantidade_g, valor: novoValor, categoria: novaCategoria,
    data: campos.data, observacao: null, cicloId: cicloIdGrupo,
  });
  _toastSucesso("Custo atualizado!");
  renderizarHistoricoCustos(index, elementoId, direto);
  restaurarScroll();
}

function confirmarExcluirGrupoCusto(index, gi, chaveEnc, elementoId, direto) {
  const row = document.getElementById(`cg-${index}-${gi}`);
  if (!row) return;
  row.style.flexWrap = "wrap";
  row.innerHTML = `<div class="custo-grupo-conf">
    <span>Excluir todos os lançamentos deste item?</span>
    <div class="custo-grupo-conf-btns">
      <button class="ciclo-btn-relatorio" onclick="renderizarHistoricoCustos(${index},'${elementoId}',${_dArg(direto)})">Cancelar</button>
      <button class="ciclo-btn-excluir" onclick="excluirGrupoCusto(${index},'${chaveEnc}','${elementoId}',${_dArg(direto)},this)">Excluir</button>
    </div>
  </div>`;
}

async function excluirGrupoCusto(index, chaveEnc, elementoId, direto, botao) {
  if (_bloqueioViveiro(index)) return;
  if (botao?.disabled) return;
  const chave = decodeURIComponent(chaveEnc);
  const v = viveiros[index];
  if (_custosDoEscopo(v).filter(c => _chaveCusto(c) === chave).some(_ehCustoRacao)) {
    _toastErro("O custo de Ração é calculado dos lançamentos — exclua os lançamentos de ração.");
    return;
  }
  const restaurar = _travarBotao(botao, "Excluindo...");
  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurar(); return; }
  const ids = _custosDoEscopo(v).filter(c => _chaveCusto(c) === chave).map(c => c.id).filter(Boolean);
  if (ids.length) {
    const { error } = await supabaseClient.from("custos").delete().in("id", ids).eq("user_id", usuario.id);
    if (error) { restaurar(); _toastErro("Erro ao excluir: " + error.message); return; }
  }
  v.custos = (v.custos || []).filter(c => !ids.includes(c.id));
  renderizarHistoricoCustos(index, elementoId, direto);
}

function abrirEdicaoCusto(viveiroIndex, custoIndex, elementoId, direto) {
  salvarScroll();
  const custo = viveiros[viveiroIndex].custos[custoIndex];
  if (_ehCustoRacao(custo)) {
    _toastErro("O custo de Ração é calculado dos lançamentos — edite os lançamentos de ração.");
    return;
  }
  const resultado = document.getElementById(elementoId);
  const acaoVoltar = `renderizarHistoricoCustos(${viveiroIndex},'${elementoId}',${_dArg(direto)}); restaurarScroll()`;

  resultado.innerHTML = `
    <div class="form-lancamento">
      <div class="form-topo">
        <div class="form-icone-circulo">
          <svg viewBox="0 0 24 24"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
        </div>
        <h2 class="form-titulo">Editar Custo</h2>
      </div>
      <div class="form-corpo">
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
            <label>Data</label>
          </div>
          <input type="date" id="dataEdicaoCusto" value="${custo.data}">
        </div>
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
            <label>Descrição</label>
          </div>
          <input type="text" id="nomeEdicaoCusto" value="${_attr(custo.nomeProduto)}" placeholder="Ex: Ração, Pós larva...">
        </div>
        <div class="campo-form">
          <div class="campo-label">
            <svg class="campo-icone" viewBox="0 0 24 24"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>
            <label>Valor (R$)</label>
          </div>
          <input type="text" inputmode="decimal" id="valorEdicaoCusto"
            value="${Number(custo.valor).toLocaleString("pt-BR", {minimumFractionDigits:2, maximumFractionDigits:2})}"
            onblur="formatarMoedaBlur(this)">
        </div>
        <div id="msg-edit-custo-erro" style="display:none;color:#ef4444;font-size:13px;margin:4px 0 8px;text-align:center;font-weight:500"></div>
        <button class="botao-salvar" onclick="_executarSalvamento(this, () => salvarEdicaoCusto(${viveiroIndex},${custoIndex},'${elementoId}',${_dArg(direto)}))">
          <svg viewBox="0 0 24 24" style="width:18px;height:18px;stroke:white;fill:none;stroke-width:2;stroke-linecap:round;stroke-linejoin:round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"/><polyline points="17 21 17 13 7 13 7 21"/><polyline points="7 3 7 8 15 8"/></svg>
          Salvar
        </button>
        <div class="separador-ou"><span>ou</span></div>
        <button class="botao-voltar-form" onclick="${acaoVoltar}">Voltar</button>
      </div>
    </div>
  `;
}

async function salvarEdicaoCusto(viveiroIndex, custoIndex, elementoId, direto) {
  if (_bloqueioViveiro(viveiroIndex)) return;
  const botao = document.querySelector(".botao-salvar");
  if (botao?.disabled) return; // trava contra duplo toque
  const novaData = document.getElementById("dataEdicaoCusto").value;
  const novoNome = document.getElementById("nomeEdicaoCusto").value.trim();
  const novoValor = parseMoedaBR(document.getElementById("valorEdicaoCusto").value);
  const erroEditCusto = document.getElementById("msg-edit-custo-erro");
  const _erroEditCusto = (msg) => { if (erroEditCusto) { erroEditCusto.textContent = msg; erroEditCusto.style.display = "block"; } };
  if (erroEditCusto) erroEditCusto.style.display = "none";

  if (!novaData || !novoNome || isNaN(novoValor) || novoValor < 0) {
    _erroEditCusto("Preencha todos os campos corretamente.");
    return;
  }

  const restaurar = _travarBotao(botao, "Salvando...");
  const custo = viveiros[viveiroIndex].custos[custoIndex];
  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurar(); return; }

  const { error } = await supabaseClient.from("custos")
    .update({ data: novaData, nome_produto: novoNome, valor: novoValor, categoria: novoNome })
    .eq("id", custo.id).eq("user_id", usuario.id);

  restaurar();
  if (error) { _erroEditCusto("Erro ao salvar: " + error.message); return; }

  viveiros[viveiroIndex].custos[custoIndex].data = novaData;
  viveiros[viveiroIndex].custos[custoIndex].nomeProduto = novoNome;
  viveiros[viveiroIndex].custos[custoIndex].valor = novoValor;
  // O banco também recebe categoria: novoNome — sem isto a memória ficava com a
  // categoria antiga até o próximo recarregamento.
  viveiros[viveiroIndex].custos[custoIndex].categoria = novoNome;

  renderizarHistoricoCustos(viveiroIndex, elementoId, direto);
  restaurarScroll();
}

function imprimirCustos(viveiroIndex) {
  const viveiro = viveiros[viveiroIndex];
  const custos = _custosDoEscopo(viveiro);
  const _iniImp = viveiro.dataPreparacao || viveiro.dataPovoamento;
  const rateioFixo = _custoFixoRateado(_iniImp, _hojeLocal(), viveiro);
  const rateioItens = _custoFixoRateadoPorItem(_iniImp, _hojeLocal(), viveiro);
  const total = custos.reduce((s, c) => s + Number(c.valor), 0) + rateioFixo;

  // Agrupa por produto/nome (igual à tela): uma linha por item
  const grupos = {};
  custos.forEach(c => {
    const chave = _chaveCusto(c);
    if (!grupos[chave]) grupos[chave] = { nome: c.nomeProduto || c.categoria || "Custo", quantidadeG: 0, valor: 0 };
    else grupos[chave].nome = _melhorRotulo(grupos[chave].nome, c.nomeProduto || c.categoria || "Custo");
    grupos[chave].valor += Number(c.valor) || 0;
    if (c.quantidadeG) grupos[chave].quantidadeG += Number(c.quantidadeG);
  });
  const lista = Object.values(grupos).sort((a, b) => b.valor - a.valor);

  const linhas = lista.map(g => {
    const qtd = _fmtQtdCusto(g.quantidadeG);
    return `<tr><td>${_esc(g.nome)}</td><td>${qtd || "-"}</td><td>R$ ${formatarNumeroBR(g.valor, 2)}</td></tr>`;
  }).join("");

  const html = `<!DOCTYPE html><html><head><meta charset="UTF-8"><title>Custos - ${_esc(viveiro.nome)}</title>
  <style>
    body{font-family:Arial,sans-serif;padding:24px;color:#222;max-width:700px;margin:0 auto}
    h1{font-size:20px;color:#066b63;margin:0 0 20px;text-align:center}
    table{width:100%;border-collapse:collapse;font-size:13px}
    th{background:#066b63;color:#fff;padding:9px 12px;text-align:left}
    th:last-child{text-align:right}
    td{padding:8px 12px;border-bottom:1px solid #e5e7eb}
    td:last-child{text-align:right;font-weight:600}
    td:nth-child(2){text-align:center;color:#555}
    tr:nth-child(even) td{background:#f6fafa}
    .total-row td{font-weight:700;font-size:14px;border-top:2px solid #066b63;border-bottom:none;color:#066b63}
    @media print{body{padding:0}}
  </style></head><body>
  <h1>Custos — ${_esc(viveiro.nome)}</h1>
  <table>
    <thead><tr><th>Descrição</th><th style="text-align:center">Quantidade</th><th>Valor</th></tr></thead>
    <tbody>
      ${linhas}
      ${rateioItens.map(it => `<tr><td>${_esc(it.nome)}</td><td>rateio</td><td>R$ ${formatarNumeroBR(it.valor, 2)}</td></tr>`).join("")}
      <tr class="total-row"><td colspan="2">TOTAL</td><td>R$ ${formatarNumeroBR(total, 2)}</td></tr>
    </tbody>
  </table>
  </body></html>`;

  _imprimirDoc(html);
}

function confirmarExcluirCusto(viveiroIndex, custoIndex, elementoId, direto) {
  const row = document.getElementById(`custo-row-${viveiroIndex}-${custoIndex}`);
  if (!row) return;
  row.innerHTML = `
    <div class="confirmar-exclusao-custo" style="grid-column:1/-1">
      <span>Excluir este custo?</span>
      <div style="display:flex;gap:8px;margin-top:8px">
        <button class="ciclo-btn-excluir" style="flex:1" onclick="excluirCusto(${viveiroIndex},${custoIndex},'${elementoId}',${_dArg(direto)},this)">Sim, excluir</button>
        <button class="ciclo-btn-relatorio" style="flex:1" onclick="renderizarHistoricoCustos(${viveiroIndex},'${elementoId}',${_dArg(direto)})">Cancelar</button>
      </div>
    </div>
  `;
}

async function excluirCusto(viveiroIndex, custoIndex, elementoId, direto, botao) {
  if (_bloqueioViveiro(viveiroIndex)) return;
  if (botao?.disabled) return;
  const restaurar = _travarBotao(botao, "Excluindo...");
  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurar(); return; }
  const custo = viveiros[viveiroIndex].custos[custoIndex];
  const { error } = await supabaseClient.from("custos").delete().eq("id", custo.id).eq("user_id", usuario.id);
  if (error) { restaurar(); _toastErro("Erro ao excluir: " + error.message); return; }
  viveiros[viveiroIndex].custos.splice(custoIndex, 1);
  renderizarHistoricoCustos(viveiroIndex, elementoId, direto);
}


// ═══ CARREGAMENTO DE DADOS ═════════════════════════════════════════════════════

// usuarioConhecido: na abertura do app a sessão já traz o usuário, então não
// há por que pedi-lo de novo ao servidor só para montar as consultas.
async function carregarViveiros(usuarioConhecido) {
  const usuario = usuarioConhecido || await pegarUsuarioLogado();

  if (!usuario) return;

  // As 11 consultas abaixo filtram só por user_id — nenhuma depende do resultado
  // da outra. Em série, cada uma esperava a ida e volta da anterior: num celular
  // no campo eram ~11 viagens de rede antes de a tela aparecer. Disparando todas
  // juntas, o tempo passa a ser o da mais lenta, não a soma de todas.
  const tabela = (nome) => supabaseClient.from(nome).select("*").eq("user_id", usuario.id);
  const [
    rViveiros, rRacoes, rBiometrias, rDespescas, rCiclos,
    rProdutos, rTiposRacao, rBoletos, rCustosFixos, rAssinatura, rCustos, rContato,
  ] = await Promise.all([
    tabela("viveiros").eq("ativo", true).order("nome", { ascending: true }),
    tabela("racoes"),
    tabela("biometrias"),
    tabela("despescas"),
    // Colunas explícitas: de fora ficam biometrias_json, racoes_json e
    // despescas_json — o histórico de cada ciclo encerrado. Com "*" eles vinham
    // em toda abertura do app (146 KB já com 10 ciclos, ~1 MB com 60) para uma
    // tela que quase nunca se abre. Agora chegam quando o relatório é aberto.
    supabaseClient.from("ciclos").select(
      "id, viveiro_id, nome_viveiro, laboratorio, tamanho, total_povoado, data_povoamento," +
      " data_encerramento, dias_cultivo, producao_final, despesca_parcial, produtividade," +
      " producao_total, peso_final, racao_consumida, fca, sobrevivencia, observacoes," +
      " preco_venda, data_preparacao, ciclo_id, custo_fixo_rateado"
    ).eq("user_id", usuario.id),
    tabela("produtos"),
    tabela("tipos_racao"),
    tabela("boletos").eq("ativo", true),
    tabela("custos_fixos"),
    tabela("assinaturas").maybeSingle(),
    tabela("custos"),
    tabela("contatos").maybeSingle(),
  ]);

  // Rede de segurança da consulta acima: nomear colunas é mais leve, mas se uma
  // delas não existir no banco a consulta INTEIRA falha — e ciclos é essencial,
  // ou seja, o app não abriria. Nesse caso volta ao "*", que ignora o que falta.
  let rCiclosOk = rCiclos;
  if (rCiclos.error) {
    console.log("ciclos por coluna falhou, tentando completo:", rCiclos.error);
    rCiclosOk = await tabela("ciclos");
  }

  // Tabelas essenciais: sem elas a tela mentiria, então aborta com aviso.
  const essenciais = [
    [rViveiros, "viveiros"], [rRacoes, "rações"], [rBiometrias, "biometrias"],
    [rDespescas, "despescas"], [rCiclosOk, "ciclos"],
  ];
  for (const [r, rotulo] of essenciais) {
    // return false: sinaliza falha para o init NÃO sobrescrever o aviso de erro
    // com uma lista vazia ("Nenhum viveiro cadastrado"), que faria o usuário
    // pensar que perdeu os dados numa simples oscilação de internet.
    if (r.error) { console.log(r.error); _erroCarregamento(`Erro ao carregar ${rotulo}.`); return false; }
  }
  const viveirosData = rViveiros.data || [];

  // Tabelas acessórias: seguem graciosas se ainda não existirem no banco.
  if (!rProdutos.error && rProdutos.data) {
    produtos = rProdutos.data.map(p => {
      const pesoKg = Number(p.peso_kg);
      const valorPago = Number(p.valor_pago);
      // Recalcula o custo/grama a partir do peso e do valor ORIGINAIS (guardados
      // com precisão), em vez de confiar no custo_por_grama gravado. Num insumo
      // barato e pesado (arroz R$ 100 / 30 kg = 0,00333.../g), o valor derivado
      // volta do banco arredondado e, ao multiplicar pelo saco (×30.000), não
      // fechava os R$ 100 — dava "quebrado". Do peso e valor a conta fecha certa.
      const custoPorGrama = pesoKg > 0 ? valorPago / (pesoKg * 1000) : (Number(p.custo_por_grama) || 0);
      return { id: p.id, nome: p.nome, categoria: p.categoria, pesoKg, valorPago, custoPorGrama };
    });
  }
  if (rTiposRacao.data) {
    tiposRacao = rTiposRacao.data.map(t => {
      const pesoSacoKg = Number(t.peso_saco_kg);
      const valorSaco = Number(t.valor_saco);
      // Mesmo motivo do produto: recalcula o custo/kg do saco a partir do peso e
      // valor originais, sem depender do custo_por_kg gravado (que pode arredondar).
      const custoPorKg = pesoSacoKg > 0 ? valorSaco / pesoSacoKg : (Number(t.custo_por_kg) || 0);
      return { id: t.id, nome: t.nome, pesoSacoKg, valorSaco, custoPorKg };
    });
  }
  boletos = (rBoletos.data || []).map(b => ({
    id: b.id,
    nome: b.nome,
    fornecedor: b.fornecedor,
    dataCompra: b.data_compra,
    prazoDias: Number(b.prazo_dias),
    valor: b.valor ? Number(b.valor) : null,
    pago: !!b.pago,
    dataPagamento: b.data_pagamento || null,
    valorPago: b.valor_pago ? Number(b.valor_pago) : 0,
    pagamentos: Array.isArray(b.pagamentos) ? b.pagamentos : [],
  }));
  // Guarda se a consulta REALMENTE trouxe os custos fixos. Se falhou (rede,
  // permissão), custosFixos fica vazio — e não podemos deixar o congelamento
  // gravar rateio 0 nos ciclos antigos com base nesse vazio falso (auditoria #2).
  _custosFixosOk = !rCustosFixos.error;
  custosFixos = (rCustosFixos.data || []).map(c => ({
    id: c.id,
    nome: c.nome,
    categoria: c.categoria || "outro",
    valorMensal: Number(c.valor_mensal),
    dataInicio: c.data_inicio || null,
    ativo: c.ativo !== false,
    dataFim: c.data_fim || null,
  }));
  // Assinatura é a mais sensível das acessórias: se a consulta FALHA e a gente
  // engolir o erro virando null, o app trataria um cliente PAGANTE como "grátis"
  // e o deixaria só de leitura — punindo quem paga por uma oscilação de internet.
  // Com maybeSingle(), "não tem assinatura" volta data:null SEM erro; só um erro
  // de verdade (rede, permissão) preenche .error. A única falha que seguimos
  // ignorando é a tabela ainda não existir no banco (42P01) — aí "grátis" é o
  // certo. Qualquer outro erro aborta com aviso, como as tabelas essenciais.
  if (rAssinatura.error && rAssinatura.error.code !== "42P01") {
    console.log(rAssinatura.error);
    _erroCarregamento("Erro ao carregar sua assinatura.");
    return false;
  }
  assinatura = rAssinatura.data || null;
  if(new URLSearchParams(location.search).has('assinatura'))setTimeout(()=>waRetornoPix(true),0);
  _planoEfetivo = null;
  const efetivo = await supabaseClient.rpc('meu_plano_efetivo');
  if (!efetivo.error) _planoEfetivo = efetivo.data;
  else console.warn('Plano efetivo:', efetivo.error);
  // Tabela nova: se ainda nao existir no banco do usuario, segue sem quebrar.
  contato = (rContato && !rContato.error) ? (rContato.data || null) : null;

  const racoesData = rRacoes.data || [];
  const biometriasData = rBiometrias.data || [];
  const despescasData = rDespescas.data || [];
  const ciclosData = rCiclosOk.data || [];
  const custosArr = rCustos.data || [];

  viveiros = viveirosData.map((item) => ({
    id: item.id,
    nome: item.nome,
    dataPovoamento: item.data_povoamento,
    dataPreparacao: item.data_preparacao || null,
    totalPovoado: item.total_povoado,
    tamanho: _tamanhoHa(item.tamanho),
    laboratorio: item.laboratorio,
    cicloId: item.ciclo_id || null,

    racoes: racoesData
      .filter((racao) => racao.viveiro_id === item.id)
      .map((racao) => ({
        id: racao.id,
        data: racao.data,
        racao: Number(racao.racao),
        nomeRacao: racao.nome_racao || null,
        tipoRacaoId: racao.tipo_racao_id || null,
        custoPorKg: racao.custo_por_kg != null ? Number(racao.custo_por_kg) : null,
      })),

    biometrias: biometriasData
      .filter((bio) => bio.viveiro_id === item.id)
      .map((bio) => ({
        id: bio.id,
        data: bio.data,
        gramatura: Number(bio.gramatura),
      })),

    despescas: despescasData
      .filter((despesca) => despesca.viveiro_id === item.id)
      .map((despesca) => ({
        id: despesca.id,
        data: despesca.data,
        tipo: "Parcial",
        quantidadeKg: Number(despesca.quantidade_kg),
        pesoMedio: Number(despesca.peso_medio),
        precoKg: despesca.preco_kg != null ? Number(despesca.preco_kg) : null,
      })),

    ciclosFinalizados: ciclosData
      .filter((ciclo) => ciclo.viveiro_id === item.id)
      .map((ciclo) => ({
        id: ciclo.id,
        nomeViveiro: ciclo.nome_viveiro,
        laboratorio: ciclo.laboratorio,
        tamanho: _tamanhoHa(ciclo.tamanho),
        totalPovoado: ciclo.total_povoado,
        dataPovoamento: ciclo.data_povoamento,
        dataEncerramento: ciclo.data_encerramento,
        diasCultivo: ciclo.dias_cultivo,
        producaoFinal: Number(ciclo.producao_final),
        despescaParcial: Number(ciclo.despesca_parcial),
        produtividade: Number(ciclo.produtividade),
        producaoTotal: Number(ciclo.producao_total),
        pesoFinal: Number(ciclo.peso_final),
        racaoConsumida: Number(ciclo.racao_consumida),
        fca: Number(ciclo.fca),
        sobrevivencia: Number(ciclo.sobrevivencia),
        precoVenda: ciclo.preco_venda ? Number(ciclo.preco_venda) : 0,
        dataPreparacao: ciclo.data_preparacao || null,
        observacoes: ciclo.observacoes,
        cicloId: ciclo.ciclo_id || null,
        custoFixoRateado: ciclo.custo_fixo_rateado != null ? Number(ciclo.custo_fixo_rateado) : null,
        // O histórico (biometrias, rações, despescas) NÃO vem na abertura do
        // app: são ~96% do peso desta tabela e só servem numa tela, a do
        // relatório daquele ciclo. Chega sob demanda em _carregarHistoricoCiclo.
        biometrias: [], racoes: [], despescas: [],
        historicoCarregado: false,
      })),

    custos: custosArr
      .filter(c => c.viveiro_id === item.id)
      .map(c => ({
        id: c.id,
        tipo: c.tipo,
        produtoId: c.produto_id,
        nomeProduto: c.nome_produto,
        quantidadeG: c.quantidade_g ? Number(c.quantidade_g) : null,
        valor: Number(c.valor),
        categoria: c.categoria,
        data: c.data,
        observacao: c.observacao,
        cicloId: c.ciclo_id || null,
      })),

    protocolos: Array.isArray(item.protocolos) ? item.protocolos : [],
    pausas: Array.isArray(item.pausas) ? item.pausas : [],
    semHistorico: !!item.sem_historico,
  }));

  viveiros.sort(_compararViveirosPorNome);

  // Monta o custo de Ração derivado (preço do catálogo × kg lançados no ciclo)
  _montarCustoRacaoVirtual();

  console.log("Viveiros carregados:", viveiros);
}


// Garante que todo viveiro ATIVO antigo (sem ciclo_id) receba um identificador,
// de forma idempotente e segura contra concorrência. Não toca em ciclos
// históricos encerrados nem no fallback por data.
// Congela, uma única vez, o rateio de custos fixos dos ciclos encerrados que
// ainda não têm o valor gravado. Sem isso, esses relatórios continuariam sendo
// recalculados com os custos fixos de hoje e mudariam a cada alteração de
// salário ou desativação de funcionário.
// O valor gravado é o que o sistema calcula AGORA — é uma fotografia, não a
// reconstrução do que valia na época (esse dado nunca foi guardado). Vale
// porque interrompe a variação; quanto mais cedo roda, mais fiel fica.
// Idempotente: só grava onde ainda está vazio, e só se o UPDATE realmente pegar.
async function _congelarRateioCiclosAntigos() {
  // Se os custos fixos não carregaram (erro de rede/permissão), custosFixos está
  // vazio por FALHA, não porque não existem. Congelar agora gravaria rateio 0
  // para sempre nesses ciclos e a rotina nunca mais os recalcularia. Aborta.
  if (!_custosFixosOk) return;
  const pendentes = [];
  for (const v of viveiros) {
    for (const c of (v.ciclosFinalizados || [])) {
      // Leva o viveiro junto: o rateio precisa dele pra pular os dias em que
      // ESTE viveiro esteve parado (ver _custoFixoRateado).
      if (c.id && (c.custoFixoRateado === null || c.custoFixoRateado === undefined)) pendentes.push({ v, c });
    }
  }
  if (!pendentes.length) return; // nada a migrar
  const usuario = await pegarUsuarioLogado();
  if (!usuario) return;

  for (const { v, c } of pendentes) {
    const ini = c.dataPreparacao || c.dataPovoamento;
    if (!ini || !c.dataEncerramento) continue;
    const valor = _custoFixoRateado(ini, c.dataEncerramento, v);
    const { data, error } = await supabaseClient.from("ciclos")
      .update({ custo_fixo_rateado: valor })
      .eq("id", c.id).eq("user_id", usuario.id)
      .is("custo_fixo_rateado", null)   // não sobrescreve o que outro aparelho já congelou
      .select("custo_fixo_rateado");
    if (error) {
      // Coluna ainda não existe no banco deste usuário: para de tentar.
      if (/custo_fixo_rateado/.test(error.message || "")) return;
      console.log("congelar rateio:", error);
      continue;
    }
    if (data && data.length) c.custoFixoRateado = Number(data[0].custo_fixo_rateado);
  }
}

async function _garantirCicloIdViveirosAtivos() {
  const semId = viveiros.filter(v => !v.cicloId);
  if (!semId.length) return; // nada a migrar — idempotente

  const usuario = await pegarUsuarioLogado();
  if (!usuario) return;

  for (const v of semId) {
    if (v.cicloId) continue; // já preenchido nesta execução
    const novo = _novoCicloId();
    // UPDATE condicional: só grava se ainda estiver null. Se outra aba/dispositivo
    // preencher primeiro, o filtro não casa e retornamos vazio (sem sobrescrever).
    const { data, error } = await supabaseClient
      .from("viveiros")
      .update({ ciclo_id: novo })
      .eq("id", v.id)
      .eq("user_id", usuario.id)
      .is("ciclo_id", null)
      .select("ciclo_id");

    if (error) { console.log("ciclo_id backfill:", error); continue; }

    if (data && data.length && data[0].ciclo_id) {
      // Fonte de verdade = o valor efetivamente persistido no banco
      v.cicloId = data[0].ciclo_id;
    } else {
      // Ninguém foi atualizado (outro cliente venceu a corrida): relê o valor atual
      const { data: atual } = await supabaseClient
        .from("viveiros").select("ciclo_id").eq("id", v.id).eq("user_id", usuario.id).maybeSingle();
      if (atual && atual.ciclo_id) v.cicloId = atual.ciclo_id;
    }
  }
}

// ═══ INICIALIZAÇÃO ═════════════════════════════════════════════════════════════

// Esconde a tela de abertura (splash) com um fade e a remove. Só é chamada
// quando o app já está pronto na tela — enquanto carrega, a splash cobre a
// tela branca. Em caso de redirecionamento pro login, NÃO escondemos: a splash
// do login assume, e a entrada fica contínua.
// Frases da abertura conforme o tempo passa.
//
// A frase era fixa. Num viveiro com sinal fraco o carregamento leva 15, 20
// segundos, e quem olhava a mesma tela parada não tinha como saber se estava
// carregando ou se tinha travado — a reação é fechar e abrir de novo, o que
// recomeça tudo e demora mais ainda.
//
// Nada disso acelera o carregamento. Serve para a pessoa saber que o app está
// vivo, e para quem ficou preso de verdade ter uma saída no fim.
const _SPLASH_FASES = [
  { aos:  4000, texto: "Carregando seus viveiros…" },
  { aos: 10000, texto: "A conexão está lenta, mas ainda estou tentando…" },
  { aos: 20000, texto: "Continua demorando. Verifique sua internet.", retry: true },
];
let _splashTimers = [];

function _armarFrasesSplash() {
  const txt = document.getElementById("splash-wa-texto");
  if (!txt) return;
  _SPLASH_FASES.forEach(f => {
    _splashTimers.push(setTimeout(() => {
      const el = document.getElementById("splash-wa-texto");
      if (el) el.textContent = f.texto;
      if (f.retry) document.getElementById("splash-wa-retry")?.classList.add("aparece");
    }, f.aos));
  });
}

/* ───────────────────────────────────────────────────────────────────────────
   "INSTALAR O APP" — para o sistema não abrir dentro de uma aba

   O Chrome do Android tem duas opções de nome parecido e efeito diferente:
   "Instalar aplicativo" cria o app de verdade, em tela cheia; "Adicionar à
   tela inicial" cria um ATALHO, que abre em aba com a barra de endereço em
   cima. Quem escolhe a segunda usa o sistema espremido, com o ✕ e o domínio
   ocupando o topo.

   E há uma armadilha pior: a página de vendas (/) e a ponte antiga
   (/login.html) NÃO declaram manifesto. Partindo de qualquer uma delas, a
   opção de instalar nem aparece no menu — só existe a que faz atalho. Como a
   ponte redireciona para o app, a pessoa termina vendo o sistema dentro de
   uma aba e sem saber o que fez de errado.

   Este convite tira a escolha do caminho. O botão só existe quando o próprio
   Chrome avisou que a página é instalável (beforeinstallprompt, capturado no
   index.html), e chamar prompt() abre a instalação de verdade.

   Quem já instalou nunca vê: o evento não chega para quem abriu pelo ícone.
   Quem dispensar também não vê de novo — insistir com quem disse não é o
   caminho mais curto para a pessoa parar de ler os avisos do app.
   ─────────────────────────────────────────────────────────────────────────── */
const _INSTALAR_DISPENSADO = "conviteInstalarDispensado";

function _mostrarConviteInstalar() {
  const alvo = document.getElementById("convite-instalar");
  if (!alvo || !window.__convitePWA) return;
  try { if (localStorage.getItem(_INSTALAR_DISPENSADO) === "1") return; } catch (e) {}
  // Aberto pelo ícone: já está instalado, não há o que oferecer.
  if (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) return;

  alvo.innerHTML = `
    <div class="inst-convite">
      <span class="inst-ico" aria-hidden="true">
        <svg viewBox="0 0 24 24"><path d="M12 3v12m0 0-4-4m4 4 4-4"/><path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2"/></svg>
      </span>
      <span class="inst-txt">
        <b>Instalar o app</b>
        <small>Abre em tela cheia, sem a barra do navegador</small>
      </span>
      <button type="button" class="inst-btn" onclick="_instalarApp(this)">Instalar</button>
      <button type="button" class="inst-x" onclick="_dispensarConviteInstalar()" aria-label="Agora não">✕</button>
    </div>`;
}

async function _instalarApp(botao) {
  const evento = window.__convitePWA;
  if (!evento) return;
  if (botao) { botao.disabled = true; botao.textContent = "Abrindo…"; }
  try {
    evento.prompt();
    const escolha = await evento.userChoice;
    // O evento é de uso ÚNICO: depois de prompt() ele não serve mais, e
    // guardá-lo faria o segundo toque não abrir nada.
    window.__convitePWA = null;
    const alvo = document.getElementById("convite-instalar");
    if (alvo) alvo.innerHTML = "";
    if (escolha && escolha.outcome === "dismissed") _dispensarConviteInstalar();
  } catch (e) {
    console.log("instalar:", e);
    if (botao) { botao.disabled = false; botao.textContent = "Instalar"; }
  }
}

function _dispensarConviteInstalar() {
  try { localStorage.setItem(_INSTALAR_DISPENSADO, "1"); } catch (e) {}
  const alvo = document.getElementById("convite-instalar");
  if (alvo) alvo.innerHTML = "";
}

function _esconderSplash() {
  // Os avisos de lentidão não podem disparar depois que a tela já saiu.
  _splashTimers.forEach(clearTimeout);
  _splashTimers = [];
  const s = document.getElementById("splash-wa");
  if (!s) return;
  s.classList.add("sumindo");
  setTimeout(() => s.remove(), 500); // depois do fade (.45s no CSS)
}

/* AQUECIMENTO DAS ARTES DAS TELAS
 *
 * Os desenhos das telas entram por innerHTML, então o navegador só os pede no
 * instante em que a tela é montada — e quem toca em "Simular venda" vê o botão
 * aparecer com o quadrado vazio no lugar do desenho por um momento.
 *
 * Medido com a rede estrangulada no próprio servidor (o estrangulamento do
 * DevTools NÃO serve aqui: o service worker roda em outra thread e escapa
 * dele). Cada arte custa uma ida e volta inteira:
 *
 *     arte de 2,4 KB   ->  203 ms num 4G ruim,  401 ms num 3G
 *
 * Quase tudo é latência, não tamanho — encolher a arte não resolveria nada.
 * O que resolve é não pedir a arte na hora do toque. Aqui elas são buscadas
 * depois que o app já está na tela, no tempo ocioso, e ficam seguradas em
 * objetos Image vivos para não saírem do cache de memória enquanto o app
 * estiver aberto.
 *
 * Não atrasa a entrada de ninguém: só começa depois do _esconderSplash, e em
 * navegador sem requestIdleCallback cai num setTimeout curto. Se alguma falhar,
 * não acontece nada — a tela pede de novo, como era antes.
 *
 * CUIDADO: os endereços aqui têm que bater LETRA POR LETRA com os que as telas
 * pedem, "?v=" incluído. Um "?v=" diferente é outra chave de cache e o
 * aquecimento vira download inútil — em silêncio, sem erro nenhum. O teste
 * "aquecimento: toda arte aquecida é uma arte que alguma tela realmente pede"
 * existe só para isso.
 */
const _ARTES_DAS_TELAS = [
  "assets/sim-vender.webp?v=20261117",
  "assets/sim-projetar.webp?v=20261117",
  "assets/sim-comparativo.webp?v=20261117",
  "assets/rel-topo.webp?v=20261119",
  "assets/rel-ciclo.webp?v=20261119",
  "assets/rel-geral.webp?v=20261119",
  "assets/icone-produto-saco.webp?v=20261119",
  "assets/icone-produto-bombona.webp?v=20261119",
  "/app/assets/viveiro.webp?v=20261115l",
];
let _artesAquecidas = [];

function _aquecerArtes() {
  if (_artesAquecidas.length) return;            // uma vez por sessão basta
  const ocioso = window.requestIdleCallback
    ? (f) => window.requestIdleCallback(f, { timeout: 2500 })
    : (f) => setTimeout(f, 400);
  ocioso(() => {
    _artesAquecidas = _ARTES_DAS_TELAS.map((url) => {
      const img = new Image();
      img.decoding = "async";
      img.src = url;
      return img;
    });
  });
}

// O banco decide com a data de Fortaleza. O checkout continua acessível ao titular.
async function conferirRestricaoCobranca() {
  const {data, error} = await supabaseClient.rpc('minha_restricao_cobranca');
  if (error) throw new Error('Não foi possível verificar a situação da assinatura.');
  const tela = document.getElementById('bloqueio-cobranca');
  if (!data) {
    if (tela) location.reload();
    return false;
  }
  if (tela) return true;
  const d = document.createElement('dialog');
  d.id = 'bloqueio-cobranca';
  d.setAttribute('aria-labelledby','titulo-bloqueio');
  d.innerHTML = `
    <header class="cobranca-capa"><span>WA Aqua Gestão</span></header>
    <div class="cobranca-conteudo">
      <h2 id="titulo-bloqueio">Acesso bloqueado</h2>
      <p class="cobranca-texto">Regularize o pagamento para voltar a acessar seus viveiros.</p>
      <button type="button" class="cobranca-pix">Pagar via Pix</button>
      <a target="_blank" rel="noopener">Falar no WhatsApp</a>
      <p role="status"></p>
      <button type="button" class="cobranca-sair">Sair e acessar outra conta</button>
      <details hidden><summary></summary></details>
    </div>`;
  const lista = document.createElement('ul');
  lista.setAttribute('aria-label','Meus viveiros');
  for (const nome of data.viveiros || []) {
    const item = document.createElement('li');
    item.textContent = nome;
    lista.append(item);
  }
  if (lista.childElementCount) {
    const grupo = d.querySelector('details');
    grupo.hidden = false;
    grupo.open = lista.childElementCount <= 3;
    grupo.querySelector('summary').textContent = 'Meus viveiros (' + lista.childElementCount + ')';
    grupo.append(lista);
  }
  d.querySelector('a').href = 'https://wa.me/'+_WHATSAPP_COMERCIAL+'?text='+encodeURIComponent('Olá! Preciso regularizar o pagamento para desbloquear meu WA Aqua.');
  d.addEventListener('cancel',e=>e.preventDefault());
  document.body.append(d);
  d.showModal();
  d.querySelector('.cobranca-sair').onclick = e => sairUsuario(e.currentTarget);
  d.querySelector('.cobranca-pix').onclick = async e => {
    const btn = e.currentTarget;
    btn.disabled = true;
    try {
      await carregarPlanos();
      const plano = _planosCatalogo.find(p=>p.key===data.plano);
      if (!plano || !plano[data.ciclo]) throw new Error('Fale no WhatsApp para verificar seu plano e valor.');
      _planosCiclo = data.ciclo;
      await assinarNoCartao(encodeURIComponent(plano.key),btn,'pix');
    } catch (err) { d.querySelector('[role=status]').textContent=err.message; }
    finally { btn.disabled=false; }
  };
  return true;
}

document.addEventListener("DOMContentLoaded", async () => {
  _armarFrasesSplash();
  // Antes de qualquer coisa: o buraco da faixa de preços já nasce do tamanho
  // que ele teve na última abertura, para a tela não descer quando o preço
  // chegar. Ver _reservarEspacoDaFita.
  _reservarEspacoDaFita();
  if (localStorage.getItem("tema") === "escuro") {
    document.body.classList.add("tema-escuro");
  }

  try {
    const {
      data: { session },
    } = await supabaseClient.auth.getSession();

    if (session) {
      document.querySelector(".topo").style.display = "";
      document.getElementById("area-gestao").innerHTML = `
        <div style="text-align:center;padding:40px 16px;color:#9ca3af">
          <svg class="spin-svg" viewBox="0 0 24 24" style="width:32px;height:32px;stroke:#d1d5db;fill:none;stroke-width:2;margin-bottom:12px;display:block;margin-inline:auto"><path d="M21 12a9 9 0 1 1-6.219-8.56"/></svg>
          <p style="margin:0;font-size:14px">Carregando...</p>
        </div>
      `;
      let verificando = false;
      const revisar = async () => {
        if (document.hidden || verificando) return;
        verificando = true;
        try { await conferirRestricaoCobranca(); } finally { verificando = false; }
      };
      document.addEventListener('visibilitychange',()=>revisar().catch(console.warn));
      setInterval(()=>revisar().catch(console.warn),30000);
      if (await conferirRestricaoCobranca()) {
        _esconderSplash();
        if (new URLSearchParams(location.search).has('checkout_pix')) await waRetornoPix(true);
        return;
      }
      const carregouOk = await carregarViveiros(session.user);
      if (carregouOk === false) {
        // Carregamento essencial falhou: carregarViveiros já desenhou o aviso
        // de erro + botão Recarregar. Revela ele (tira a splash) e PARA — não
        // segue pro render, que apagaria o aviso e mostraria lista vazia.
        _esconderSplash();
        return;
      }

      // Topo desenhado agora, DEPOIS de carregarViveiros: é aqui que a tabela
      // de contatos já chegou, e ela é o segundo nome da fila quando não há
      // proprietário cadastrado.
      //
      // Havia uma segunda implementação do avatar escrita à mão neste ponto, e
      // ela tirava as iniciais do campo "nome" — que é a FAZENDA, não a pessoa.
      // Duas regras para a mesma coisa deixavam o topo dizer "Olá, Matheus" com
      // a foto marcada "FS". Agora os dois saem de _nomeDoProdutor().
      atualizarAvatarTopo();
      atualizarSaudacaoTopo();

      // Manutenção (migração de ciclo_id e lançamentos automáticos em atraso)
      // não precisa segurar a tela: roda depois que o app já está utilizável.
      // Os dois gravam direto na memória, então a próxima tela aberta já vê o
      // resultado — o que eles não podem é atrasar a entrada do usuário.
      setTimeout(async () => {
        try { await _garantirCicloIdViveirosAtivos(); } catch (e) { console.log("ciclo_id backfill:", e); }
        try { await _congelarRateioCiclosAntigos(); } catch (e) { console.log("congelar rateio:", e); }
        try { await aplicarProtocolosSemanais(); } catch (e) { console.log("Protocolos:", e); }
      }, 0);

      _armarVerificacaoDeVersao();
      _registrarAcesso(session.user);
      atualizarSaudacaoTopo();
      // A faixa de preços só aparece quando o administrador publica a tabela:
      // sem linha no banco, _fitaPrecos() deixa o #fita-precos vazio e o CSS
      // esconde o espaço. Não trava a entrada — roda solta, e se falhar o app
      // abre sem faixa.
      carregarPrecosCamarao().then(_fitaPrecos).catch(() => {});
      // O tempo chega quando chegar: a tira do painel já nasce com a lua, que
      // é conta, e ganha o tempo no primeiro redesenho depois da resposta.
      // Soltos de propósito — nada disso pode atrasar a entrada de ninguém.
      carregarClima().then(() => _painelFazenda()).catch(() => {});
      if (window.innerWidth >= 900) {
        mostrarListaViveiros();
      } else {
        document.getElementById("area-gestao").innerHTML = "";
        _mostrarHomeCelular(true);
        _mostrarBannerLeitura();
      }

      // DEPOIS de montar a tela, não antes. Os dois avisos se penduram na
      // tela que está no ar, e quem monta a tela limpa o #area-gestao (ou o
      // preenche com a lista de viveiros) — rodando primeiro, como era, o
      // aviso era criado e apagado no mesmo instante. Na prática: quem abria
      // o app com boleto vencido não via nada; só aparecia depois de tocar na
      // logo pra voltar à tela inicial, que refaz a chamada na ordem certa.
      // É também o que deixa a âncora #aviso-boletos já estar visível aqui.
      verificarBoletosVencendo();
      verificarVencimentoPlano();

      _talvezPedirContato();
      _esconderSplash();   // app pronto na tela: tira a abertura
      _aquecerArtes();     // e só então busca os desenhos das outras telas
      // Se o Chrome já tinha avisado que dá para instalar, o aviso chegou
      // antes desta tela existir — mostra agora.
      _mostrarConviteInstalar();
    } else {
      window.location.replace("login.html"); // splash fica até o login assumir
    }
  } catch (error) {
    console.log("Erro na inicialização:", error);
    window.location.replace("login.html");
  }
});


// ─── NOME E TELEFONE DO CLIENTE ────────────────────────────────────────────────
// Por que existe: a conta é criada só com e-mail, e e-mail é um canal ruim para
// falar com produtor. Com o telefone dá para perguntar como o sistema está indo
// e resolver problema antes de virar cancelamento.
//
// Mora numa tabela PRÓPRIA (contatos), e não em "perfis", de propósito: perfis
// guarda a coluna "role" e não tem política de escrita nenhuma. Se a gente
// liberasse UPDATE ali para o cliente salvar o telefone, ele salvaria o cargo
// de administrador no mesmo comando.

const _CONTATO_DIAS = 3;   // quantos dias esperar depois de um "X" antes de perguntar de novo

function _contatoCompleto() {
  return !!(contato && String(contato.nome || "").trim() && String(contato.telefone || "").trim());
}

// Já pediu recentemente? Guarda no banco e não no aparelho: no celular o
// armazenamento local se perde ao limpar dados, e aí o pedido recomeçaria do
// zero — justamente com quem já disse não.
function _contatoPodePedir() {
  if (_contatoCompleto()) return false;
  if (!contato || !contato.visto_em) return true;
  const visto = new Date(contato.visto_em);
  if (isNaN(visto.getTime())) return true;
  return (Date.now() - visto.getTime()) >= _CONTATO_DIAS * 86400000;
}

// (88) 99249-8067 — formata enquanto digita, e aceita colar com ou sem máscara.
function _mascaraTelefone(valor) {
  const d = String(valor || "").replace(/\D/g, "").slice(0, 11);
  if (d.length <= 2)  return d.length ? "(" + d : "";
  if (d.length <= 6)  return `(${d.slice(0,2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0,2)}) ${d.slice(2,6)}-${d.slice(6)}`;
  return `(${d.slice(0,2)}) ${d.slice(2,7)}-${d.slice(7)}`;
}

function _telefoneNoCampo(campo) {
  campo.value = _mascaraTelefone(campo.value);
}

function _abrirPedidoContato() {
  if (document.getElementById("ct-fundo")) return;   // já está aberto

  const div = document.createElement("div");
  div.id = "ct-fundo";
  div.className = "ct-fundo";
  div.innerHTML = `
    <div class="ct-caixa" role="dialog" aria-labelledby="ct-titulo">
      <button class="ct-fechar" onclick="_recusarContato()" aria-label="Fechar">&times;</button>

      <div class="ct-ico">
        <svg viewBox="0 0 24 24"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="12" cy="7" r="4"/></svg>
      </div>

      <h4 id="ct-titulo">Complete seu cadastro</h4>

      <div class="campo-form">
        <div class="campo-label"><label>Seu nome completo</label></div>
        <input type="text" id="ctNome" autocomplete="name" placeholder="Ex: João da Silva"
               value="${(contato && contato.nome) ? String(contato.nome).replace(/"/g, "&quot;") : ""}">
      </div>

      <div class="campo-form">
        <div class="campo-label"><label>WhatsApp com DDD</label></div>
        <input type="tel" id="ctTelefone" inputmode="numeric" autocomplete="tel"
               placeholder="(88) 99999-9999" maxlength="16"
               oninput="_telefoneNoCampo(this)"
               value="${(contato && contato.telefone) ? _mascaraTelefone(contato.telefone) : ""}">
      </div>

      <div id="ct-erro" class="ct-erro" style="display:none"></div>

      <button class="botao-salvar" style="margin-top:4px" onclick="_salvarContato(this)">Salvar</button>

      <a class="ct-privacidade" href="/privacidade.html" target="_blank" rel="noopener">Privacidade</a>
    </div>`;
  document.body.appendChild(div);
  setTimeout(() => document.getElementById("ctNome")?.focus(), 120);
}

function _fecharPedidoContato() {
  document.getElementById("ct-fundo")?.remove();
}

// O "X". Marca a data para só voltar a perguntar daqui a _CONTATO_DIAS, e conta
// a recusa — número de recusas é sinal de cliente incomodado, e vale olhar.
async function _recusarContato() {
  _fecharPedidoContato();
  try {
    const usuario = await pegarUsuarioLogado();
    if (!usuario) return;
    const linha = {
      user_id: usuario.id,
      visto_em: new Date().toISOString(),
      recusas: ((contato && Number(contato.recusas)) || 0) + 1,
    };
    const { error } = await supabaseClient.from("contatos").upsert(linha, { onConflict: "user_id" });
    if (error) { console.log("contato (recusa):", error); return; }
    contato = { ...(contato || {}), ...linha };
  } catch (e) { console.log("contato (recusa):", e); }
}

async function _salvarContato(botao) {
  if (botao?.disabled) return;                       // trava contra duplo toque

  const nome = document.getElementById("ctNome").value.trim();
  const telBruto = document.getElementById("ctTelefone").value;
  const digitos = telBruto.replace(/\D/g, "");

  const erroEl = document.getElementById("ct-erro");
  const erro = (m) => { if (erroEl) { erroEl.textContent = m; erroEl.style.display = "block"; } };
  if (erroEl) erroEl.style.display = "none";

  if (nome.length < 3) { erro("Escreva seu nome completo."); return; }
  // 10 dígitos = fixo com DDD, 11 = celular com o 9 na frente.
  if (digitos.length < 10 || digitos.length > 11) { erro("Telefone incompleto. Use DDD + número."); return; }

  const restaurar = _travarBotao(botao, "Salvando...");
  const usuario = await pegarUsuarioLogado();
  if (!usuario) { restaurar(); return; }

  const linha = {
    user_id: usuario.id,
    nome: nome,
    telefone: digitos,                                // guarda só números: facilita buscar e montar link de WhatsApp
    visto_em: new Date().toISOString(),
    atualizado_em: new Date().toISOString(),
  };

  const { error } = await supabaseClient.from("contatos").upsert(linha, { onConflict: "user_id" });
  if (error) { console.log(error); restaurar(); erro("Erro ao salvar: " + error.message); return; }

  contato = { ...(contato || {}), ...linha };
  _fecharPedidoContato();
  _toastSucesso("Cadastro salvo. Obrigado!");
}

// ─── REGISTRO DO ÚLTIMO ACESSO ─────────────────────────────────────────────────
// Por que existe: o painel admin mostrava "último acesso" vindo do
// last_sign_in_at do Supabase, que só muda quando a pessoa DIGITA a senha de
// novo. Mas o app guarda a sessão — o cliente abre todo dia e nunca refaz
// login, então o número congelava no último login manual (dava "14 dias" para
// quem usou hoje). Aqui gravamos um "visto agora" a cada abertura, numa tabela
// própria (acessos), e o painel passa a usar o mais recente dos dois.
//
// Throttle: não adianta gravar a cada recarregar de tela. Se o último registro
// local for de menos de 15 min atrás, não grava de novo — 15 min de resolução
// já é de sobra para "está usando hoje" contra "sumiu faz semanas", e poupa
// escrita no banco.
const _ACESSO_INTERVALO_MIN = 15;

async function _registrarAcesso(usuario) {
  try {
    if (!usuario) return;
    const agora = Date.now();
    // localStorage só como freio de escrita — se falhar (aba privada), grava
    // mesmo assim; o dado no banco é o que importa, o local é só otimização.
    try {
      const ultimo = Number(localStorage.getItem("wa_acesso_ts") || 0);
      if (agora - ultimo < _ACESSO_INTERVALO_MIN * 60000) return;
    } catch (e) {}

    const { error } = await supabaseClient
      .from("acessos")
      .upsert({ user_id: usuario.id, ultimo_acesso: new Date(agora).toISOString() },
              { onConflict: "user_id" });
    if (error) { console.log("registrar acesso:", error.message); return; }

    try { localStorage.setItem("wa_acesso_ts", String(agora)); } catch (e) {}
  } catch (e) { console.log("registrar acesso:", e); }
}

// Chamado na abertura, depois de a tela já estar utilizável.
function _talvezPedirContato() {
  if (!_contatoPodePedir()) return;
  setTimeout(_abrirPedidoContato, 900);   // deixa o app desenhar antes
}

// Mesmo formulário, agora dentro de Configurações — para quem fechou no X e
// depois resolveu preencher, e para quem quiser corrigir o número.
function abrirMeusDados() {
  _abrirPedidoContato();
}


// Feedback de toque: onda de brilho (ripple) saindo do ponto tocado.
// Delegado no documento (captura) para valer também em botões criados dinamicamente.
(function () {
  function criarRipple(e) {
    const btn = e.target.closest("button");
    if (!btn || btn.disabled) return;
    const rect = btn.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const size = Math.max(rect.width, rect.height);
    const x = (e.clientX ?? rect.left + rect.width / 2) - rect.left - size / 2;
    const y = (e.clientY ?? rect.top + rect.height / 2) - rect.top - size / 2;
    if (getComputedStyle(btn).position === "static") btn.style.position = "relative";
    btn.style.overflow = "hidden";
    const ripple = document.createElement("span");
    ripple.className = "btn-ripple";
    ripple.style.width = ripple.style.height = size + "px";
    ripple.style.left = x + "px";
    ripple.style.top = y + "px";
    btn.appendChild(ripple);
    // Remove por tempo fixo (roda mesmo se o botão for escondido antes de a
    // animação acabar) — evita a luzinha "pendurada" que rejogava ao reexibir.
    setTimeout(() => ripple.remove(), 550);
  }
  document.addEventListener("pointerdown", criarRipple, true);
})();

// Voltar do celular (Android) / gesto de voltar: aciona o "Voltar" da tela atual.
window.addEventListener("popstate", function () {
  const btn = _voltarBotaoVisivel();
  if (!btn) return;                 // na raiz (menu): deixa o app sair normalmente
  btn.click();                      // volta uma tela — mesma ação do botão Voltar
  if (_voltarBotaoVisivel()) _armarVoltarNavegador(); // ainda em subtela segue protegendo
});

/* ═══ AVISO DE VERSÃO NOVA ═══════════════════════════════════════════════════

   O PROBLEMA QUE ISTO RESOLVE:
   todo arquivo do sistema carrega "?v=" no endereço, e trocar esse número
   obriga o aparelho a baixar de novo. Menos UM: o index.html, que não tem como
   ter versão — é ele que ABRE o app. E é justamente ele que aponta para
   "script.js?v=...". Enquanto o aparelho segura o index.html velho, ele
   continua pedindo o script velho, por mais que a gente publique. O resultado
   é a atualização demorar e ninguém saber quanto.

   COMO ISTO FUNCIONA:
   o app pergunta ao servidor "qual é o index.html de agora?" — com
   cache: "no-store" e um número aleatório no endereço, que furam tanto o cache
   do aparelho quanto o do GitHub. Da resposta ele tira o "?v=" e compara com o
   que está rodando. Se for diferente, houve publicação nova.

   POR QUE NÃO USAR UM ARQUIVO DE VERSÃO SEPARADO:
   seria mais um lugar para lembrar de atualizar a cada deploy, e o dia em que
   esquecêssemos, o aviso mentiria — ou pior, deixaria de aparecer. Lendo o
   próprio index.html, a fonte da verdade é a mesma que o navegador usa.
═════════════════════════════════════════════════════════════════════════════ */

// Versão que está rodando AGORA, lida da própria tag <script> desta página.
const _VERSAO_RODANDO = (() => {
  const tag = document.querySelector('script[src*="script.js"]');
  const m = tag && tag.getAttribute("src").match(/[?&]v=([^&"']+)/);
  return m ? m[1] : "";
})();

let _versaoNovaVista = "";   // já avisei sobre esta; não repete o aviso
let _checandoVersao = false;

async function _versaoNoServidor() {
  // O número aleatório é contra o cache do GitHub Pages, que ignora o
  // no-store do navegador: sem ele, a pergunta poderia ser respondida com a
  // mesma página velha que queremos descobrir que envelheceu.
  const url = "index.html?cb=" + Date.now() + "-" + Math.floor(Math.random() * 1e6);
  const r = await fetch(url, { cache: "no-store" });
  if (!r.ok) throw new Error("HTTP " + r.status);
  const html = await r.text();
  const m = html.match(/script\.js\?v=([^"']+)/);
  return m ? m[1] : "";
}

async function verificarAtualizacao(manual) {
  if (_checandoVersao) return null;
  if (!_VERSAO_RODANDO) return null;      // sem saber a versão local, não há o que comparar
  _checandoVersao = true;
  try {
    const noAr = await _versaoNoServidor();
    if (noAr && noAr !== _VERSAO_RODANDO) {
      if (manual || noAr !== _versaoNovaVista) {
        _versaoNovaVista = noAr;
        _mostrarBarraAtualizacao();
      }
      return noAr;
    }
    return false;
  } catch (e) {
    // Sem internet ou servidor fora: silêncio. Um aviso de erro aqui só
    // assustaria quem está no meio de um lançamento, sem nada para fazer.
    return null;
  } finally {
    _checandoVersao = false;
  }
}

function _mostrarBarraAtualizacao() {
  if (document.getElementById("barra-atualizacao")) return;
  const div = document.createElement("div");
  div.id = "barra-atualizacao";
  div.className = "atz-barra";
  div.innerHTML = `
    <div class="atz-texto">
      <strong>Nova versão disponível</strong>
      <span>Toque para carregar as novidades</span>
    </div>
    <button class="atz-botao" onclick="atualizarApp(this)">Atualizar</button>
    <button class="atz-fechar" onclick="document.getElementById('barra-atualizacao').remove()" aria-label="Agora não">×</button>
  `;
  document.body.appendChild(div);
}

// Limpa tudo o que pode estar segurando arquivo velho e recarrega.
async function atualizarApp(botao) {
  if (botao) { botao.disabled = true; botao.textContent = "Atualizando..."; }

  // 1) O que o service worker guardou.
  try {
    const nomes = await caches.keys();
    await Promise.all(nomes.map(n => caches.delete(n)));
  } catch (e) { /* navegador sem cache API */ }

  // 2) Manda o service worker buscar a versão nova dele mesmo. update(), e não
  //    unregister(): desregistrar tiraria o "Instalar" e o funcionamento sem
  //    internet, que são coisas que a gente quer manter.
  try {
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(regs.map(r => r.update()));
  } catch (e) { /* navegador sem service worker */ }

  // 3) Recarrega com endereço diferente. Um reload comum pode ser respondido
  //    pelo mesmo index.html guardado — e aí nada mudaria. Endereço novo, o
  //    navegador é obrigado a ir buscar.
  const base = window.location.pathname;
  window.location.replace(base + "?atz=" + Date.now());
}

// Quando conferir:
//  - uns segundos depois de abrir, para não atrasar a entrada;
//  - toda vez que o app volta para a frente (é quando a pessoa vai usar);
//  - de hora em hora, para quem deixa aberto o dia todo.
function _armarVerificacaoDeVersao() {
  setTimeout(() => verificarAtualizacao(false), 4000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) verificarAtualizacao(false);
  });
  setInterval(() => verificarAtualizacao(false), 60 * 60 * 1000);
}

// Botão "Buscar atualização" das Configurações: aqui o silêncio não serve,
// porque a pessoa pediu e está esperando uma resposta.
async function buscarAtualizacaoManual(botao) {
  if (botao?.disabled) return;
  const antes = botao ? botao.innerHTML : "";
  if (botao) { botao.disabled = true; botao.querySelector(".cfg-item-sub").textContent = "Procurando..."; }
  const r = await verificarAtualizacao(true);
  if (botao) { botao.disabled = false; botao.innerHTML = antes; }
  if (r === false) _toastSucesso("Você já está na versão mais recente.");
  else if (r === null) _toastErro("Não consegui verificar. Veja sua conexão.");
}


/* Resultado entre biometrias: cenários, sem alterar dados do cultivo. */
function _semanaCenario(n, sobrevivencia, p1, p2, racaoAntes, racaoPeriodo, preco1, preco2, custo) {
  const vivos = n * sobrevivencia / 100;
  const b1 = vivos * p1 / 1000, b2 = vivos * p2 / 1000;
  const ganho = b2 - b1;
  const anterior = b1 > 0 ? racaoAntes / b1 : null;
  const atual = b2 > 0 ? (racaoAntes + racaoPeriodo) / b2 : null;
  return { b1, b2, ganho, anterior, atual,
    semanal: ganho > 0 ? racaoPeriodo / ganho : null,
    resultado: preco1 !== null && preco2 !== null && custo !== null ? b2 * preco2 - b1 * preco1 - custo : null };
}
function _semanaPreco(peso, itens) {
  const lista = itens.slice().sort((a,b) => Number(a.gramas)-Number(b.gramas));
  if (!lista.length || peso < Number(lista[0].gramas) || peso > Number(lista[lista.length-1].gramas)) return null;
  const item = lista.filter(x => Number(x.gramas) <= peso).pop();
  return item ? Number(item.preco) : null;
}

function _semanaCobertura(periodo, d1, d2, ofertaDomingo) {
  const registrados = new Set(periodo.map(r=>String(r.data).slice(0,10)));
  const faltantes = [], folgas = [];
  for(let dia=_maAddDias(d1,1); dia<=d2; dia=_maAddDias(dia,1)) {
    if(registrados.has(dia)) continue;
    if(!ofertaDomingo && _parseDataLocal(dia).getDay()===0) folgas.push(dia);
    else faltantes.push(dia);
  }
  return { faltantes, folgas, completo: faltantes.length===0 };
}
function _semanaCustos(v, d1, d2) {
  const inicio = _maAddDias(d1,1);
  const custos = (v.custos||[]).filter(c=>{
    const data=String(c.data).slice(0,10);
    return data>=inicio && data<=d2;
  });
  return _custosCicloAtivo({...v,custos},v.cicloId,inicio,d2);
}

function _semanaVariacaoFca(anterior, atual) {
  return anterior>0 && Number.isFinite(atual) ? (atual/anterior-1)*100 : null;
}
function _semanaBiometrias(bios, inicio, fim) {
  if(!inicio || !fim || inicio>=fim) return null;
  const b1=bios.find(b=>String(b.data).slice(0,10)===inicio);
  const b2=bios.find(b=>String(b.data).slice(0,10)===fim);
  return b1&&b2 ? [b1,b2] : null;
}
function abrirResultadoSemana(index) {
  const v = viveiros[index]; if (!v) return;
  esconderMenu();
  const bios = (v.biometrias || []).filter(b => Number(b.gramatura)>0 && b.data >= v.dataPovoamento && b.data <= _hojeLocal())
    .slice().sort((a,b)=>String(a.data).localeCompare(String(b.data)));
  const unicas = [...new Map(bios.map(b=>[String(b.data).slice(0,10),b])).values()];
  window._semanaTela = { index, bios:unicas };
  const voltar = '<button class="botao-voltar-form" onclick="abrirViveiro('+index+'); restaurarScroll()">Voltar ao viveiro</button>';
  const opcoes = (valor) => Array.from({length:20},(_,i)=>(i+1)*5).map(p=>'<option '+(p===valor?'selected':'')+' value="'+p+'">'+p+'%</option>').join('');
  document.getElementById("area-gestao").innerHTML = '<div class="comparativo-v2 sim-padrao semana-tela">'+
    '<header class="sem-cabecalho"><h3>Resultado da semana · '+_esc(String(v.nome||"").replace(/^viveiro\s*[-–]?\s*(\d+)$/i,"V$1"))+'</h3></header>'+
    (unicas.length<2 ? '<div class="sim-aviso">São necessárias duas biometrias em datas diferentes no ciclo atual para comparar o período.</div>' :
    '<div class="campo-form"><label for="sem-periodo">Período entre biometrias</label><select id="sem-periodo" onchange="_semanaRender()">'+
    unicas.slice(1).map((b,i)=>'<option value="'+(i+1)+'" '+(i===unicas.length-2?'selected':'')+'>'+formatarData(unicas[i].data)+' a '+formatarData(b.data)+'</option>').join('')+'<option value="personalizado">Escolher datas no calendário</option></select></div>'+
    '<div id="sem-datas" class="sem-datas" hidden><label>Biometria inicial<input type="date" id="sem-inicio" min="'+(unicas[0]?String(unicas[0].data).slice(0,10):'')+'" max="'+(unicas.length?String(unicas[unicas.length-1].data).slice(0,10):'')+'" value="'+(unicas.length>1?String(unicas[unicas.length-2].data).slice(0,10):'')+'" onchange="_semanaRender()"></label><label>Biometria final<input type="date" id="sem-fim" min="'+(unicas[0]?String(unicas[0].data).slice(0,10):'')+'" max="'+(unicas.length?String(unicas[unicas.length-1].data).slice(0,10):'')+'" value="'+(unicas.length?String(unicas[unicas.length-1].data).slice(0,10):'')+'" onchange="_semanaRender()"></label><small>Escolha duas datas com biometria registrada, mesmo que separadas por semanas ou meses.</small></div>'+
    '<div class="sem-faixa"><label>Sobrevivência de <select id="sem-de" onchange="_semanaRender()">'+opcoes(50)+'</select></label><label>até <select id="sem-ate" onchange="_semanaRender()">'+opcoes(80)+'</select></label></div>'+
    '<label class="sem-domingo"><input type="checkbox" id="sem-domingo" onchange="_semanaRender()"><span><b>Ofertar no domingo</b><small>Desligado: domingo sem lançamento é folga. Ração registrada sempre entra na soma.</small></span></label><div id="sem-resultado"></div>')+
    voltar+'</div>';
  if(unicas.length>=2) _semanaRender();
}
function _semanaRender() {
  const state=window._semanaTela; if(!state) return;
  const v=viveiros[state.index], bios=state.bios;
  const escolha=document.getElementById("sem-periodo").value;
  const personalizado=escolha==="personalizado";
  document.getElementById("sem-datas").hidden=!personalizado;
  const pos=Number(escolha);
  const par=personalizado?_semanaBiometrias(bios,document.getElementById("sem-inicio").value,document.getElementById("sem-fim").value):[bios[pos-1],bios[pos]];
  const alvo=document.getElementById("sem-resultado"); if(!alvo) return;
  if(!par || !par[0] || !par[1]) {
    alvo.innerHTML='<div class="sem-alerta">Escolha uma data inicial anterior à final, ambas com biometria registrada. Datas disponíveis: '+bios.map(b=>formatarData(b.data)).join(', ')+'.</div>'; return;
  }
  const [b1,b2]=par;
  const d1=String(b1.data).slice(0,10), d2=String(b2.data).slice(0,10);
  const dias=Math.round((_parseDataLocal(d2)-_parseDataLocal(d1))/86400000);
  const n=Number(String(v.totalPovoado || "").replace(/\./g,""));
  if(!(n>0)) { alvo.innerHTML='<div class="sim-aviso">Informe o total povoado para calcular os cenários.</div>'; return; }
  if((v.despescas||[]).some(d=>String(d.data).slice(0,10)<=d2 && String(d.data).slice(0,10)>=v.dataPovoamento)) {
    alvo.innerHTML='<div class="sim-aviso">Há despesca neste ciclo até a data escolhida. Este cálculo ainda não desconta os animais retirados; o resultado fica indisponível para não distorcer biomassa e lucro.</div>'; return;
  }
  const racoes=(v.racoes||[]).filter(r=>r.data>=v.dataPovoamento && String(r.data).slice(0,10)<=d2);
  const periodo=racoes.filter(r=>String(r.data).slice(0,10)>d1);
  const antes=racoes.filter(r=>String(r.data).slice(0,10)<=d1).reduce((a,r)=>a+Number(r.racao||0),0);
  const rsem=periodo.reduce((a,r)=>a+Number(r.racao||0),0);
  const cobertura=_semanaCobertura(periodo,d1,d2,document.getElementById("sem-domingo").checked);
  const completo=cobertura.completo;
  const precoFalta=periodo.some(r=>Number(r.racao)>0 && !(_precoKgRacao(r)>0));
  const custosAuto=_semanaCustos(v,d1,d2);
  const custoRacao=periodo.reduce((a,r)=>a+Number(r.racao||0)*_precoKgRacao(r),0);
  const custo=precoFalta||!completo ? null : custoRacao+custosAuto.total;
  const ref=_precosFrescos(precosCamarao,_hojeLocal());
  const p1=Number(b1.gramatura),p2=Number(b2.gramatura);
  const pr1=_semanaPreco(p1,ref.itens), pr2=_semanaPreco(p2,ref.itens);
  const de=Number(document.getElementById("sem-de").value),ate=Number(document.getElementById("sem-ate").value);
  const fmt=(x,d=2)=>x===null?'—':formatarNumeroBR(x,d);
  const dinheiro=x=>x===null?'—':(x>0?'+ ':'')+'R$ '+fmt(x);
  const linhas=[]; for(let s=Math.min(de,ate);s<=Math.max(de,ate);s+=5) linhas.push({s,..._semanaCenario(n,s,p1,p2,antes,rsem,pr1,pr2,custo)});
  const tabela=(cab,rows)=>'<div class="sem-quadro"><table class="sem-tabela '+(cab.length===4?'sem-fca':'sem-financeiro')+'"><thead><tr>'+cab.map(c=>'<th>'+c+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';
  const resultado=tabela(['Sobrev.','Ganho (kg)','Resultado'],linhas.map(l=>'<tr><td><span class="sem-sobrev">'+l.s+'%</span></td><td>'+fmt(l.ganho,1)+'</td><td class="'+(l.resultado===null?'':l.resultado>=0?'sem-pos':'sem-neg')+'"><span class="sem-valor">'+dinheiro(l.resultado)+'</span></td></tr>'));
  const fca=tabela(['Sobrev.','FCA anterior → atual','Variação','No período'],linhas.map(l=>{
    const variacao=_semanaVariacaoFca(l.anterior,l.atual);
    const delta=l.atual-l.anterior;
    const tendencia=Math.abs(delta)<1e-9?'estável':delta<0?'caindo':'subindo';
    return '<tr><td><span class="sem-sobrev">'+l.s+'%</span></td><td><span class="sem-fca-antes">'+fmt(l.anterior)+'</span> <span class="sem-seta">→</span> <b>'+(completo?fmt(l.atual):'—')+'</b>'+'<small>'+(completo?tendencia:'histórico incompleto')+'</small></td><td class="'+(completo&&variacao!==null?(variacao>0?'sem-neg':variacao<0?'sem-pos':''):'')+'"><span class="sem-variacao">'+(completo&&variacao!==null?(variacao>0?'+':'')+fmt(variacao,1)+'%':'—')+'</span></td><td>'+(completo?fmt(l.semanal):'—')+'</td></tr>';
  }));
  const avisos=[];
  if(!completo) avisos.push('Falta conferir a ração em: '+cobertura.faltantes.map(formatarData).join(', ')+'. Lance a quantidade ou zero se não houve oferta. Domingos de folga não bloqueiam o cálculo.');
  if(precoFalta) avisos.push('Há ração sem preço cadastrado. Complete o preço para calcular o custo.');
  if(pr1===null||pr2===null) avisos.push('Preço de referência indisponível ou gramatura fora da tabela vigente. O resultado financeiro não será estimado.');

  const positivos=linhas.every(l=>l.resultado!==null && l.resultado>0);
  alvo.innerHTML='<p class="sem-periodo-info">'+formatarData(d1)+' a '+formatarData(d2)+' · '+dias+' dias</p><div class="sem-resumo"><div><small>Peso</small><b>'+fmt(p1)+' → '+fmt(p2)+' g</b></div><div><small>Crescimento / 7 dias</small><b>'+fmt((p2-p1)*7/dias)+' g</b></div><div><small>Ração · '+dias+' dias</small><b>'+fmt(rsem,1)+' kg</b></div></div>'+
    '<div class="sem-custo"><span>Custos do período <small>Importados automaticamente do viveiro</small></span><b>'+ (custo===null?'A conferir':'R$ '+fmt(custo))+'</b></div>'+
    '<div class="sem-custos-itens"><div><span>Ração</span><b>'+(precoFalta?'Preço pendente':'R$ '+fmt(custoRacao))+'</b></div><div><span>Probióticos e produtos</span><b>R$ '+fmt(custosAuto.totalProdutos)+'</b></div><div><span>Outros lançamentos</span><b>R$ '+fmt(custosAuto.totalOutros)+'</b></div><div><span>Custos fixos rateados</span><b>R$ '+fmt(custosAuto.rateioFixo)+'</b></div></div>'+
    '<p class="sem-nota">Custos fixos incluem energia, mão de obra e demais itens cadastrados, proporcionais aos dias do período. Valores não cadastrados não entram na conta.</p>'+
    (cobertura.folgas.length?'<p class="sem-folga">✓ '+cobertura.folgas.length+' domingo(s) de folga considerado(s), sem ração.</p>':'')+
    avisos.map(a=>'<p class="sem-alerta">'+a+'</p>').join('')+
    '<h4>Resultado por sobrevivência</h4><p class="sem-nota">Valorização estimada do camarão menos todos os custos registrados do período.</p>'+resultado+
    (positivos?'<p class="sem-destaque">Resultado positivo em toda a faixa simulada.</p>':'')+
    '<h4>Conversão alimentar · FCA</h4>'+fca+
    '<p class="sem-nota">Variação = (FCA atual ÷ anterior − 1) × 100, calculada antes do arredondamento. Positiva: aumentou; negativa: caiu. Sem FCA anterior positivo, o percentual aparece como —. Sem ganho de biomassa, não calculamos o FCA do período.</p>'+
    '<details><summary>Ver cálculo e preços de referência</summary><p>Mesma sobrevivência nas duas datas. Ração do período: após '+formatarData(d1)+' até '+formatarData(d2)+'.</p><p>FCA acumulado usa toda a ração registrada até cada biometria; confira também o histórico anterior.</p><p>Preços atuais do painel: '+fmt(p1)+' g = R$ '+fmt(pr1)+'/kg; '+fmt(p2)+' g = R$ '+fmt(pr2)+'/kg. Para peso entre duas gramaturas, usamos a faixa inferior. Não extrapolamos os limites da tabela.</p><p>O resultado compara os dois pesos pela mesma tabela atual, não por preços históricos. Custo da ração usa o preço gravado no lançamento ou, quando ausente, o cadastro atual. Produtos e outros lançamentos entram pela data do custo; os custos fixos seguem o rateio diário do sistema, inclusive nos domingos de folga.</p><p>Resultado = biomassa final × preço final − biomassa inicial × preço inicial − custo do período. É uma simulação, não uma venda realizada.</p></details>';
}

async function waRetornoPix(retorno){
 if(document.getElementById('wa-pix-dialog'))return true;
 const session=(await supabaseClient.auth.getSession()).data?.session;if(!session)return false;
 const key='wa-pix:'+session.user.id, url=new URL(location.href);
 const checkout=url.searchParams.get('checkout_pix')||sessionStorage.getItem(key);
 if(!checkout)return false;
 const consultar=()=>supabaseClient.rpc('consultar_meu_checkout_pix',{p_checkout:checkout});
 const primeiro=await consultar();
 if(!retorno&&!primeiro.error && (!primeiro.data||primeiro.data.status!=='pendente')){sessionStorage.removeItem(key);return false}
 if(document.getElementById('wa-pix-dialog'))return true;
 const d=document.createElement('dialog');d.id='wa-pix-dialog';
 d.style.cssText='margin:auto;padding:20px;border:0;border-radius:16px;width:min(90vw,380px);color:#16413b';
 d.innerHTML='<strong>Pagamento com Pix</strong><p role="status"></p><button type="button">Conferir agora</button> <button type="button">Fechar</button>';
 document.body.append(d);d.showModal();let timer,vez=0,busy=false,confirmado=false;
 const [ver,fechar]=d.querySelectorAll('button'),msg=d.querySelector('p');
 function limpar(){clearTimeout(timer);d.remove();if(retorno){url.searchParams.delete('assinatura');url.searchParams.delete('checkout_pix');history.replaceState(history.state,'',url)}if(confirmado)location.reload()}
 d.addEventListener('close',limpar,{once:true});fechar.onclick=()=>d.close();
 async function ler(inicial){if(busy)return;busy=true;clearTimeout(timer);
 try{const {data,error}=inicial||await consultar();if(!d.isConnected)return;
 if(error||!data){msg.textContent='Não foi possível confirmar este pagamento. Confira novamente antes de pagar.'}
 else if(data.status==='pendente'){msg.textContent='Aguardando confirmação do Asaas. Se já pagou, não faça outro Pix.';
 if(!d.querySelector('a')){const link=document.createElement('a');link.href='https://asaas.com/checkoutSession/show?id='+encodeURIComponent(data.checkout||checkout);link.textContent='Abrir o mesmo checkout';link.style.display='block';d.append(link)}}
 else {confirmado=data.status==='confirmado';msg.textContent=confirmado?'Pagamento confirmado · '+data.nome+' · válido até '+_fmtDataISO(data.validade):'Situação do Pix: '+data.status;sessionStorage.removeItem(key);ver.hidden=true;d.querySelector('a')?.remove();return}
 }catch{msg.textContent='Não foi possível consultar o pagamento.'}finally{busy=false}
 if(d.isConnected&&++vez<12)timer=setTimeout(()=>ler(),5000)}
 ver.onclick=()=>{vez=0;ler()};await ler(primeiro);return true;
}
