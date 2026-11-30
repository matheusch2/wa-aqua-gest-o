"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const {
  _formatarMoedaInput: mascara,
  formatarMoedaBlur: blurDinheiro,
  _formatarDecimalBlur: blurDecimal,
  _fmtDecimalBR: fmtDecimal,
  _conferirCadastroProduto: conferir,
  parseDecimalBR,
  parseMoedaBR,
} = require("./helpers/carregar-app");

/*
 * INSUMO ABAIXO DE R$ 1,00 POR QUILO
 *
 * Um produtor não conseguia cadastrar sal a R$ 0,13/kg. O que acontecia: a
 * máscara de dinheiro apagava o PONTO junto com o resto dos caracteres, e
 * quem digitava "0.13" — teclado de celular em inglês, teclado numérico de
 * computador — gravava R$ 13,00. Cem vezes o valor, sem erro na tela e sem
 * aviso, porque 13,00/kg é preço plausível.
 *
 * _numeroMoedaBR já tinha a regra certa (ponto único com 1 ou 2 casas é
 * decimal), escrita contra esse mesmo erro de 100x. A máscara apagava o ponto
 * antes de ele chegar lá e deixava a regra morta em todo campo mascarado.
 *
 * Medido em Chromium antes e depois, com digitação tecla por tecla e cola de
 * verdade pelo Ctrl+V. Os números abaixo são os medidos, não os supostos.
 */

/* ─── O CAMPO DE MENTIRA ────────────────────────────────────────────────────
   A máscara só usa value, dataset e o cursor. Digitar aqui é inserir o
   caractere no fim e chamar a máscara com o evento que o navegador emitiria —
   foi conferido em Chromium que é isto que chega (inputType "insertText" com
   data igual à tecla; "insertFromPaste" na cola, com data nulo).           */

function campo(valorInicial = "") {
  return { value: valorInicial, dataset: {}, selectionStart: valorInicial.length, setSelectionRange() {} };
}

function digitar(c, texto) {
  for (const tecla of texto) {
    c.value += tecla;
    c.selectionStart = c.value.length;
    mascara(c, { inputType: "insertText", data: tecla });
  }
  return c.value;
}

function colar(c, texto) {
  c.value += texto;
  c.selectionStart = c.value.length;
  mascara(c, { inputType: "insertFromPaste", data: null });
  return c.value;
}

function apagarUm(c) {
  c.value = c.value.slice(0, -1);
  c.selectionStart = c.value.length;
  mascara(c, { inputType: "deleteContentBackward", data: null });
  return c.value;
}

/* ─── O CASO RELATADO ──────────────────────────────────────────────────── */

test("dinheiro: o ponto DIGITADO é decimal — 0.13 vira R$ 0,13, não R$ 13,00", () => {
  const c = campo();
  assert.equal(digitar(c, "0.13"), "0.13", "o ponto fica no campo enquanto se digita");
  blurDinheiro(c);
  assert.equal(c.value, "0,13");
  assert.equal(parseMoedaBR(c.value), 0.13, "ERA 13: a máscara apagava o ponto e 013 virava 13,00");
});

test("dinheiro: a vírgula continua funcionando igual", () => {
  const c = campo();
  assert.equal(digitar(c, "0,13"), "0,13");
  blurDinheiro(c);
  assert.equal(c.value, "0,13");
});

test("dinheiro: 1.000 digitado à mão continua sendo mil", () => {
  /* É o contrapeso do conserto. Preservar o ponto digitado não pode transformar
     mil reais em um real: a máscara não decide no meio da digitação, quem
     decide é o blur, pela regra de 1 ou 2 casas do _numeroMoedaBR. */
  const c = campo();
  assert.equal(digitar(c, "1.000"), "1.000");
  blurDinheiro(c);
  assert.equal(c.value, "1.000,00");
  assert.equal(parseMoedaBR(c.value), 1000);
});

test("dinheiro: sem ponto digitado, a máscara agrupa o milhar como antes", () => {
  const c = campo();
  assert.equal(digitar(c, "1000"), "1.000", "o milhar é posto pela máscara");
  assert.equal(digitar(campo(), "1500000"), "1.500.000");
  assert.equal(digitar(campo(), "85"), "85");
});

test("dinheiro: 250.75 digitado chega 250,75 — a regra do _numeroMoedaBR voltou a valer", () => {
  const c = campo();
  digitar(c, "250.75");
  blurDinheiro(c);
  assert.equal(c.value, "250,75", "ERA 25.075,00");
});

/* ─── COLA ─────────────────────────────────────────────────────────────── */

test("dinheiro: colado de orçamento, 250.75 é decimal e 1.000 é milhar", () => {
  const a = campo();
  assert.equal(colar(a, "250.75"), "250,75");
  const b = campo();
  assert.equal(colar(b, "1.000"), "1.000");
  blurDinheiro(b);
  assert.equal(parseMoedaBR(b.value), 1000);
});

test("dinheiro: colar número já em pt-BR não mexe nele", () => {
  const c = campo();
  assert.equal(colar(c, "1.234.567,89"), "1.234.567,89");
  assert.equal(parseMoedaBR(c.value), 1234567.89);
});

test("dinheiro: colar coisa que não é número limpa o campo", () => {
  const c = campo();
  assert.equal(colar(c, "à vista"), "");
});

/* ─── AS BORDAS DO PONTO DIGITADO ──────────────────────────────────────── */

test("dinheiro: com vírgula no campo, o ponto seguinte é ignorado", () => {
  // A vírgula já escolheu o decimal. Um ponto depois dela só pode ser milhar
  // fora de lugar, e sai no replace de sempre.
  const c = campo();
  assert.equal(digitar(c, "1,5"), "1,5");
  assert.equal(digitar(c, "."), "1,5");
  assert.equal(digitar(c, "0"), "1,50");
});

test("dinheiro: dois pontos digitados valem um só", () => {
  const c = campo();
  assert.equal(digitar(c, "1.2.3"), "1.23");
});

test("dinheiro: apagar o ponto devolve o agrupamento de milhar", () => {
  const c = campo();
  digitar(c, "1.0");
  assert.equal(apagarUm(c), "1.");
  assert.equal(apagarUm(c), "1", "sem ponto, a marca sai");
  assert.equal(digitar(c, "000"), "1.000", "a máscara voltou a agrupar");
});

test("dinheiro: a máscara chamada sem evento nenhum se comporta como antes", () => {
  // Quem chama sem evento não está digitando: o caminho antigo, intacto.
  const c = campo("1234.5");
  mascara(c);
  assert.equal(c.value, "12.345");
});

/* ─── PESO E QUANTIDADE NÃO SÃO DINHEIRO ───────────────────────────────── */

test("peso: 0,125 kg continua 0,125 — o blur de dinheiro fazia virar 0,13", () => {
  /* A coluna peso_kg é numeric(10,3): 125 g cabe. O blur de dinheiro forçava
     duas casas e gravava 0,13 kg, o que puxava o custo por quilo de um saco de
     R$ 50 de R$ 400,00 para R$ 384,62. Medido em Chromium. */
  const c = campo("0,125");
  blurDecimal(c);
  assert.equal(c.value, "0,125");
  assert.equal(parseDecimalBR(c.value), 0.125);
});

test("peso: 0.5 digitado com ponto é meio quilo, não cinco quilos", () => {
  const c = campo("0.5");
  blurDecimal(c);
  assert.equal(c.value, "0,5");
  assert.equal(parseDecimalBR(c.value), 0.5, "ERA 5: a máscara apagava o ponto e 05 virava 5,00");
});

test("peso: inteiro não ganha casas decimais penduradas", () => {
  const c = campo("25");
  blurDecimal(c);
  assert.equal(c.value, "25", "25,00 kg não quer dizer nada de diferente de 25 kg");
});

test("peso: quantidade grande sai com ponto de milhar e volta igual", () => {
  const c = campo("1000000");
  blurDecimal(c);
  assert.equal(c.value, "1.000.000");
  assert.equal(parseDecimalBR(c.value), 1000000);
});

test("peso: campo vazio fica vazio, e texto sem número é limpo", () => {
  const vazio = campo("");
  blurDecimal(vazio);
  assert.equal(vazio.value, "");
  const lixo = campo("meio saco");
  blurDecimal(lixo);
  assert.equal(lixo.value, "");
});

test("_fmtDecimalBR: o que o sistema preenche sai com vírgula, nunca com ponto", () => {
  /* O campo de edição trazia value="${p.pesoKg}" cru: um peso de 0,5 kg vinha
     escrito "0.5", e bastava tocar no campo para a máscara comer o ponto e
     gravar 5 kg. O que sai daqui é lido de volta por parseDecimalBR. */
  assert.equal(fmtDecimal(0.5), "0,5");
  assert.equal(fmtDecimal(0.125), "0,125");
  assert.equal(fmtDecimal(25), "25");
  assert.equal(fmtDecimal(1000), "1.000");
  for (const v of [0.5, 0.125, 25, 1000, 1.5]) {
    assert.equal(parseDecimalBR(fmtDecimal(v)), v, `${v} não voltou igual`);
  }
});

test("_fmtDecimalBR: ausência vira texto vazio, não '--' nem 'NaN'", () => {
  for (const v of [null, undefined, "", NaN, "abc"]) {
    assert.equal(fmtDecimal(v), "", `${String(v)} deveria dar campo vazio`);
  }
});

/* ─── A CONTA QUE O PRODUTOR CONFERE ───────────────────────────────────── */

test("sal a R$ 0,13/kg: 1.000 kg custam R$ 130,00", () => {
  // As duas contas do app, nos mesmos termos em que ele as faz:
  // cadastro  -> custoPorGrama = valorPago / (pesoKg * 1000)
  // lançamento-> valor = custoPorGrama * quantidadeG
  const custoPorGrama = 0.13 / (1 * 1000);
  const valor = custoPorGrama * (1000 * 1000);
  assert.equal(Number(valor.toFixed(2)), 130);
});

test("0,13 por quilo não é número de engano: a conferência fica calada", () => {
  /* O aviso de cadastro existe para pegar grama digitada em campo de quilo.
     Preço baixo de verdade existe — sal, calcário — e não pode disparar
     alarme, senão o produtor aprende a ignorar o aviso. */
  // O array vem do vm: comparar com deepStrictEqual compararia o protótipo de
  // outro realm. Conferir o tamanho atravessa.
  assert.equal(conferir(1, 0.13).length, 0, "1 kg a R$ 0,13");
  assert.equal(conferir(25, 3.25).length, 0, "saco de 25 kg a R$ 3,25");
  assert.equal(conferir(0.125, 50).length, 0, "embalagem de 125 g a R$ 50,00");
});

test("a conferência continua pegando o engano de grama no campo de quilo", () => {
  assert.ok(conferir(1000, 85).length, "1000 kg (que eram 1 kg) tem de avisar");
  assert.ok(conferir(25, 25075).length, "R$ 25.075,00 por saco tem de avisar");
  assert.ok(conferir(1000, 0.13).length, "R$ 0,00013 por quilo é de graça: tem de avisar");
});

/* ═══ FIAÇÃO: O FORMULÁRIO DE VERDADE, NO NAVEGADOR ═════════════════════════
   O que está acima prova a lógica. Nada acima prova que os campos certos
   receberam class="sem-mascara" e o onblur certo — e era justamente a fiação
   que estava errada. Isto só se confere com o app no ar.
═══════════════════════════════════════════════════════════════════════════ */

let chromium = null;
try { chromium = require("playwright").chromium; } catch (e) { /* sem navegador */ }

const RAIZ = path.join(__dirname, "..");
const TIPOS = {
  ".html": "text/html; charset=utf-8", ".js": "application/javascript",
  ".css": "text/css", ".webp": "image/webp", ".png": "image/png",
  ".json": "application/json", ".svg": "image/svg+xml", ".ico": "image/x-icon",
};

function servidorDoRepo() {
  const app = http.createServer((req, res) => {
    const alvo = path.join(RAIZ, new URL(req.url, "http://x").pathname);
    if (!alvo.startsWith(RAIZ) || !fs.existsSync(alvo) || fs.statSync(alvo).isDirectory()) {
      res.writeHead(404); return res.end();
    }
    res.writeHead(200, { "Content-Type": TIPOS[path.extname(alvo)] || "text/plain", "Cache-Control": "no-store" });
    res.end(fs.readFileSync(alvo));
  });
  return {
    ouvir: () => new Promise((ok) => app.listen(0, "127.0.0.1", () => ok(app.address().port))),
    fechar: () => new Promise((ok) => app.close(ok)),
  };
}

/* Dublê do Supabase com as escalas numeric() da produção: peso_kg(10,3),
   valor_pago(10,2), custo_por_grama(14,6), custos.valor(10,2). Sem isto o
   teste mediria a precisão do JavaScript, não a do banco. */
function dubleDoBanco() {
  const ESCALA = {
    produtos: { peso_kg: 3, valor_pago: 2, custo_por_grama: 6 },
    custos: { quantidade_g: 3, valor: 2 },
  };
  const arredondar = (tab, row) => {
    const out = { ...row };
    for (const [col, casas] of Object.entries(ESCALA[tab] || {})) {
      if (typeof out[col] === "number") out[col] = Number(out[col].toFixed(casas));
    }
    return out;
  };
  const db = (window.__db = { produtos: [], custos: [] });
  window.__gravacoes = [];
  let seq = 0;
  const encadeado = (fn) => {
    const c = {};
    for (const m of ["select", "eq", "neq", "order", "limit", "single", "maybeSingle",
      "in", "gte", "lte", "lt", "gt", "is", "not", "or", "filter", "range", "returns", "contains"]) c[m] = () => c;
    c.then = (a, b) => Promise.resolve().then(fn).then(a, b);
    c.catch = (f) => Promise.resolve().then(fn).catch(f);
    c.finally = (f) => Promise.resolve().then(fn).finally(f);
    return c;
  };
  const from = (tab) => ({
    select: () => encadeado(() => ({ data: db[tab] || [], error: null })),
    insert: (rows) => encadeado(() => {
      const gravadas = (Array.isArray(rows) ? rows : [rows]).map((r) => {
        window.__gravacoes.push({ tabela: tab, bruto: { ...r } });
        return arredondar(tab, { id: `id-${++seq}`, ...r });
      });
      (db[tab] = db[tab] || []).push(...gravadas);
      return { data: gravadas, error: null };
    }),
    update: (o) => encadeado(() => {
      window.__gravacoes.push({ tabela: tab, bruto: { ...o } });
      return { data: [arredondar(tab, o)], error: null };
    }),
    delete: () => encadeado(() => ({ data: [{ id: "x" }], error: null })),
    upsert: () => encadeado(() => ({ data: [], error: null })),
  });
  window.supabase = {
    createClient: () => ({
      from,
      rpc: () => encadeado(() => ({ data: null, error: null })),
      auth: {
        getSession: async () => ({ data: { session: { user: { id: "u", email: "t@t" } } } }),
        getUser: async () => ({ data: { user: { id: "u" } } }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
        signOut: async () => ({}),
      },
      functions: { invoke: async () => ({ data: null, error: null }) },
      channel: () => ({ on: () => ({ subscribe: () => {} }), subscribe: () => {} }),
    }),
  };
  window.Chart = function () { return { destroy() {}, update() {} }; };
}

test("insumo barato: o formulário de verdade, em Chromium",
  { skip: chromium ? false : "playwright não instalado", timeout: 120000 }, async (t) => {
    const s = servidorDoRepo();
    const porta = await s.ouvir();
    t.after(() => s.fechar());
    const navegador = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--no-sandbox"],
    });
    t.after(() => navegador.close());
    const ctx = await navegador.newContext();
    const pg = await ctx.newPage();
    const BASE = `http://127.0.0.1:${porta}`;

    await pg.addInitScript(dubleDoBanco);
    // Nada sai para a internet: CDN, clima e Supabase ficam no laço.
    await pg.route("**://*/**", (r) => (r.request().url().startsWith(BASE)
      ? r.continue()
      : r.fulfill({ status: 200, contentType: "application/javascript", body: "/* fora do ar */" })));

    const erros = [];
    pg.on("pageerror", (e) => erros.push(String(e)));
    await pg.goto(`${BASE}/app/index.html`, { waitUntil: "load" });
    await pg.waitForFunction(() => typeof window.abrirCadastrarProduto === "function");
    await pg.evaluate(() => {
      window.pegarUsuarioLogado = async () => ({ id: "u" });
      window._bloqueioEdicao = () => false;
      window._bloqueioViveiro = () => false;
      // produtos e viveiros são `let` no topo do script: binding lexical do
      // realm, não propriedade de window. Só dá para mexer mutando o array.
      viveiros.length = 0;
      viveiros.push({ id: "v1", nome: "V1", tamanho: 1, dataPovoamento: "2026-11-01", cicloId: "c1", custos: [] });
    });

    // A caixa que pede nome e telefone cobre a tela — e o botão dela também se
    // chama .botao-salvar, que é o seletor que o app usa para salvar.
    const limpar = () => pg.evaluate(() => {
      window._talvezPedirContato = () => {};
      document.querySelectorAll("#ct-fundo, .ct-fundo, #splash, .splash").forEach((e) => e.remove());
    });

    /* Foco por programa e teclado de verdade. O clique do Playwright faz teste
       de acerto, e qualquer aviso flutuante do app (convite de instalar, faixa
       de leitura, caixa de contato) o faz falhar por motivo que nada tem a ver
       com o que está sendo medido. O teclado é o que importa aqui: só a tecla
       de verdade produz o inputType que o conserto lê — fill() não produz. */
    async function teclar(id, texto) {
      await limpar();
      await pg.evaluate((i) => { const e = document.getElementById(i); e.value = ""; e.focus(); }, id);
      await pg.keyboard.type(texto, { delay: 10 });
      await pg.evaluate((i) => document.getElementById(i).blur(), id);
      return pg.inputValue(`#${id}`);
    }

    // Salva e ESPERA a gravação chegar, em vez de dormir um tempo fixo. O
    // primeiro toque pode cair no aviso "Confirmar mesmo assim", que segura de
    // propósito; aí toca de novo.
    async function salvar() {
      await limpar();
      const tocar = () => pg.evaluate(() => document.querySelector("#area-gestao .botao-salvar").click());
      await tocar();
      await pg.waitForFunction(() =>
        window.__gravacoes.length > 0 ||
        /Confirmar/i.test(document.querySelector("#area-gestao .botao-salvar")?.innerText || ""), null, { timeout: 10000 });
      if (await pg.evaluate(() => window.__gravacoes.length === 0)) {
        await tocar();
        await pg.waitForFunction(() => window.__gravacoes.length > 0, null, { timeout: 10000 });
      }
      return pg.evaluate(() => window.__gravacoes[window.__gravacoes.length - 1].bruto);
    }

    await t.test("cadastra sal de 1 kg a R$ 0,13 digitando com PONTO", async () => {
      await pg.evaluate(() => { produtos.length = 0; window.abrirCadastrarProduto(); });
      await pg.waitForSelector("#pesoKgProduto");
      assert.equal(await teclar("pesoKgProduto", "1"), "1");
      assert.equal(await teclar("valorPagoProduto", "0.13"), "0,13",
        "o ponto digitado tem de chegar como decimal");
      await pg.fill("#nomeProduto", "Sal");
      assert.equal(
        await pg.evaluate(() => document.getElementById("previa-custo-kg-valor").textContent),
        "R$ 0,13 / kg", "a prévia mostrava R$ 13,00 / kg");
      await pg.evaluate(() => { window.__gravacoes = []; window.__db.produtos = []; });
      const linha = await salvar();
      assert.equal(linha.valor_pago, 0.13, "foi gravado 13 em vez de 0,13");
      assert.equal(linha.peso_kg, 1);
      assert.equal(Number(linha.custo_por_grama.toFixed(6)), 0.00013);
    });

    await t.test("cadastra embalagem de 125 g sem o peso virar 0,13 kg", async () => {
      await pg.evaluate(() => { produtos.length = 0; window.abrirCadastrarProduto(); });
      await pg.waitForSelector("#pesoKgProduto");
      assert.equal(await teclar("pesoKgProduto", "0,125"), "0,125");
      await teclar("valorPagoProduto", "50,00");
      await pg.fill("#nomeProduto", "Probiótico");
      assert.equal(
        await pg.evaluate(() => document.getElementById("previa-custo-kg-valor").textContent),
        "R$ 400,00 / kg", "com 0,13 kg a prévia dava R$ 384,62 / kg");
      await pg.evaluate(() => { window.__gravacoes = []; window.__db.produtos = []; });
      assert.equal((await salvar()).peso_kg, 0.125);
    });

    await t.test("meio quilo digitado com ponto não vira cinco quilos", async () => {
      await pg.evaluate(() => { produtos.length = 0; window.abrirCadastrarProduto(); });
      await pg.waitForSelector("#pesoKgProduto");
      assert.equal(await teclar("pesoKgProduto", "0.5"), "0,5");
      await teclar("valorPagoProduto", "2,00");
      await pg.fill("#nomeProduto", "Calcário");
      await pg.evaluate(() => { window.__gravacoes = []; window.__db.produtos = []; });
      assert.equal((await salvar()).peso_kg, 0.5);
    });

    await t.test("a edição abre o peso com vírgula, e tocar no campo não o estraga", async () => {
      await pg.evaluate(() => {
        produtos.length = 0;
        produtos.push({ id: "id-1", nome: "Cal", categoria: "Outros", pesoKg: 0.5, valorPago: 2, custoPorGrama: 0.004 });
        window.abrirEdicaoProduto(0);
      });
      await pg.waitForSelector("#editPesoKgProduto");
      assert.equal(await pg.inputValue("#editPesoKgProduto"), "0,5", "abria escrito 0.5, com ponto");
      await limpar();
      await pg.evaluate(() => document.getElementById("editPesoKgProduto").focus());
      await pg.keyboard.press("End");
      await pg.keyboard.press("Backspace");
      await pg.keyboard.type("5");
      assert.equal(await pg.inputValue("#editPesoKgProduto"), "0,5",
        "bastava tocar no campo para virar 05, e 05 salvava 5 kg");
    });

    await t.test("lança 1.000 kg de sal e o custo sai R$ 130,00", async () => {
      await pg.evaluate(() => {
        produtos.length = 0;
        produtos.push({ id: "id-1", nome: "Sal", categoria: "Outros", pesoKg: 1, valorPago: 0.13, custoPorGrama: 0.13 / 1000 });
        viveiros.length = 0;
        viveiros.push({ id: "v1", nome: "V1", tamanho: 1, dataPovoamento: "2026-11-01", cicloId: "c1", custos: [] });
        window.abrirLancarCustoProduto(0);
      });
      await pg.waitForSelector("#qtdCustoProduto");
      await pg.selectOption("#selectProduto", "0");
      await pg.evaluate(() => window.selecionarUnidade("kg"));
      await teclar("qtdCustoProduto", "1000");
      await pg.evaluate(() => window.atualizarPreviaCusto());
      assert.equal(await pg.evaluate(() => document.getElementById("previa-custo-valor").textContent), "R$ 130,00");
      await pg.evaluate(() => { window.__gravacoes = []; window.__db.custos = []; });
      const linha = await salvar();
      assert.equal(linha.quantidade_g, 1000000);
      assert.equal(Number(linha.valor.toFixed(2)), 130);
    });

    await t.test("lança meio quilo de insumo sem virar cinco quilos", async () => {
      await pg.evaluate(() => {
        produtos.length = 0;
        produtos.push({ id: "id-1", nome: "Sal", categoria: "Outros", pesoKg: 1, valorPago: 0.13, custoPorGrama: 0.13 / 1000 });
        window.abrirLancarCustoProduto(0);
      });
      await pg.waitForSelector("#qtdCustoProduto");
      await pg.selectOption("#selectProduto", "0");
      await pg.evaluate(() => window.selecionarUnidade("kg"));
      assert.equal(await teclar("qtdCustoProduto", "0.5"), "0,5");
      await pg.evaluate(() => { window.__gravacoes = []; window.__db.custos = []; });
      assert.equal((await salvar()).quantidade_g, 500);
    });

    await t.test("a edição do custo lançado abre a quantidade com vírgula", async () => {
      /* 2.500 g aparecem como 2,5 kg. O campo imprimia o número cru — "2.5" —
         e a máscara comia o ponto no primeiro toque, virando 25 kg: dez vezes
         a quantidade de um custo já lançado. */
      const chave = await pg.evaluate(() => {
        produtos.length = 0;
        produtos.push({ id: "id-1", nome: "Sal", categoria: "Outros", pesoKg: 1, valorPago: 0.13, custoPorGrama: 0.13 / 1000 });
        viveiros.length = 0;
        viveiros.push({
          id: "v1", nome: "V1", tamanho: 1, dataPovoamento: "2026-11-01", cicloId: "c1",
          custos: [{ id: "k1", tipo: "produto", produtoId: "id-1", nomeProduto: "Sal",
            quantidadeG: 2500, valor: 0.33, categoria: "Outros", data: "2026-11-10", cicloId: "c1" }],
        });
        return window._chaveCusto(viveiros[0].custos[0]);
      });
      await pg.evaluate((c) => {
        window.abrirEditarGrupoCusto(0, encodeURIComponent(c), "area-gestao", true);
      }, chave);
      await pg.waitForSelector("#editCustoQtd");
      assert.equal(await pg.inputValue("#editCustoQtd"), "2,5", "abria escrito 2.5, com ponto");
      await pg.evaluate(() => document.getElementById("editCustoQtd").focus());
      await pg.keyboard.press("End");
      await pg.keyboard.press("Backspace");
      await pg.keyboard.type("5");
      assert.equal(await pg.inputValue("#editCustoQtd"), "2,5",
        "bastava tocar no campo para virar 25 — dez vezes a quantidade");
      // E corrigir a quantidade digitando com PONTO: sem isto, o defeito de
      // tirar o sem-mascara deste campo passava sem ninguém notar.
      assert.equal(await teclar("editCustoQtd", "0.5"), "0,5");
      assert.equal(
        await pg.evaluate(() => parseDecimalBR(document.getElementById("editCustoQtd").value)), 0.5);
    });

    assert.deepEqual(erros, [], "o app lançou erro no console");
  });
