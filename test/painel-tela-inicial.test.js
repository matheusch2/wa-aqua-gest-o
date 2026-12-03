"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

/*
 * O PAINEL "SUA FAZENDA HOJE" NA TELA INICIAL DO CELULAR
 *
 * Reclamação do cliente: a fazenda sem nenhum viveiro povoado abria o app numa
 * tela sem painel nenhum — sem data, sem temperatura, sem lua. Justamente nos
 * dias de decidir quando povoar, que é quando se olha o tempo.
 *
 * A conta já tem teste em test/fluidez.test.js, num DOM de mentira. O que SÓ um
 * navegador responde é a pergunta do cliente, que é sobre a tela: o painel
 * aparece, ocupa altura, e dá para ler o que está escrito nele?
 */

let chromium = null;
let devices = null;
try { ({ chromium, devices } = require("playwright")); } catch (e) { /* sem navegador */ }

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

function dubleDoSupabase() {
  const th = (fn) => {
    const c = {};
    for (const m of ["select", "eq", "order", "limit", "single", "maybeSingle",
      "in", "gte", "lte", "is", "not", "or", "filter", "range"]) c[m] = () => c;
    c.then = (a, b) => Promise.resolve().then(fn).then(a, b);
    c.catch = (f) => Promise.resolve().then(fn).catch(f);
    c.finally = (f) => Promise.resolve().then(fn).finally(f);
    return c;
  };
  const vazio = () => th(() => ({ data: [], error: null }));
  window.supabase = {
    createClient: () => ({
      from: () => ({ select: vazio, insert: vazio, update: vazio, delete: vazio, upsert: vazio }),
      rpc: () => th(() => ({ data: null, error: null })),
      auth: {
        getSession: async () => ({ data: { session: { user: { id: "u", email: "t@t", user_metadata: {} } } } }),
        getUser: async () => ({ data: { user: { id: "u", user_metadata: {} } } }),
        onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
        signOut: async () => ({}),
      },
      functions: { invoke: async () => ({ data: null, error: null }) },
      channel: () => ({ on: () => ({ subscribe: () => {} }), subscribe: () => {} }),
    }),
  };
  window.Chart = function () { return { destroy() {}, update() {} }; };
}

test("tela inicial: o painel aparece mesmo sem viveiro povoado",
  { skip: chromium ? false : "playwright não instalado", timeout: 120000 }, async (t) => {
    const s = servidorDoRepo();
    const porta = await s.ouvir();
    t.after(() => s.fechar());
    const navegador = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--no-sandbox"],
    });
    t.after(() => navegador.close());
    const BASE = `http://127.0.0.1:${porta}`;
    // Celular: no desktop este painel não existe, quem abre o app é a lista.
    const ctx = await navegador.newContext(devices["Pixel 7"]);
    const pg = await ctx.newPage();
    await pg.addInitScript(dubleDoSupabase);
    await pg.route("**://*/**", (r) => (r.request().url().startsWith(BASE)
      ? r.continue()
      : r.fulfill({ status: 200, contentType: "application/javascript", body: "/* fora do ar */" })));
    const erros = [];
    pg.on("pageerror", (e) => erros.push(String(e)));
    await pg.goto(`${BASE}/app/index.html`, { waitUntil: "load" });
    await pg.waitForFunction(() => typeof window._painelFazenda === "function");
    await pg.evaluate(() => {
      window._talvezPedirContato = () => {};
      document.querySelectorAll("#ct-fundo, .ct-fundo, #splash, .splash").forEach((e) => e.remove());
    });

    /* Põe a fazenda no ar pela mesma porta que o app usa ao voltar para a tela
       inicial: _mostrarHomeCelular(true), que é quem chama o painel. Assim o
       teste cobre a fiação, e não só a função de desenho. */
    const abrirInicial = (lista, clima) => pg.evaluate(({ lista, clima }) => {
      _clima = clima || null;
      viveiros.length = 0;
      lista.forEach((v) => viveiros.push(v));
      window._mostrarHomeCelular(true);
      const el = document.getElementById("painel-fazenda");
      const r = el.getBoundingClientRect();
      return { altura: Math.round(r.height), texto: el.innerText.replace(/\s+/g, " ").trim() };
    }, { lista, clima });

    const CLIMA = { emoji: "🌤", temp: 29, descricao: "Parcialmente nublado" };
    const emPreparo = (nome, data) => ({
      id: nome, nome, dataPreparacao: data, cicloId: "c" + nome,
      custos: [], biometrias: [], racoes: [], despescas: [],
    });

    await t.test("fazenda toda em preparo: painel no ar, com temperatura e o viveiro", async () => {
      const r = await abrirInicial([emPreparo("Viveiro 1", "2026-11-20")], CLIMA);
      assert.ok(r.altura > 100, `o painel ficou com ${r.altura}px de altura — ele sumia por completo`);
      assert.ok(/SUA FAZENDA HOJE/i.test(r.texto), "perdeu o título");
      assert.ok(/29°C/.test(r.texto), "perdeu a temperatura — foi o que o cliente pediu de volta");
      assert.ok(/Viveiro 1/.test(r.texto), "não disse qual viveiro está em preparo");
      assert.ok(/em preparo/i.test(r.texto), "não disse em que estado ele está");
    });

    await t.test("sem viveiro nenhum o painel continua fora da tela", async () => {
      // Esta parte da trava original estava certa e tem de continuar: para quem
      // acabou de criar a conta, o painel seria uma caixa de zeros.
      const r = await abrirInicial([], CLIMA);
      assert.equal(r.altura, 0, "cliente novo não precisa de um painel vazio");
      assert.equal(r.texto, "");
    });

    await t.test("viveiro cadastrado sem ciclo: painel no ar, dizendo o que fazer", async () => {
      const r = await abrirInicial([{ id: "x", nome: "Viveiro 1", custos: [], biometrias: [], racoes: [] }], CLIMA);
      assert.ok(r.altura > 100, `ficou com ${r.altura}px`);
      assert.ok(/Nenhum ciclo iniciado/i.test(r.texto), r.texto);
    });

    await t.test("muitos em preparo: nomeia alguns e resume o resto", async () => {
      /* O painel é soma, não lista — está escrito no próprio arquivo, porque
         uma versão antiga listava viveiro por viveiro e virava impraticável em
         fazenda grande. Cinco em preparo não podem virar cinco linhas. */
      const lista = [1, 2, 3, 4, 5].map((i) => emPreparo("Viveiro " + i, `2026-11-${10 + i}`));
      const r = await abrirInicial(lista, CLIMA);
      assert.ok(/e mais 2/.test(r.texto), r.texto);
      assert.equal((r.texto.match(/em preparo/g) || []).length, 3, "nomeou viveiro demais");
    });

    await t.test("sem o tempo, a lua sozinha segura a tira", async () => {
      // O tempo vem da rede e pode não chegar; a lua é conta e está sempre lá.
      const r = await abrirInicial([emPreparo("Viveiro 1", "2026-11-20")], null);
      assert.ok(r.altura > 100);
      assert.equal(/°C/.test(r.texto), false);
      assert.ok(/(nova|cheia)/i.test(r.texto), "a lua sumiu junto: " + r.texto);
    });

    await t.test("com cultivo, o painel de sempre", async () => {
      const r = await abrirInicial([{
        id: "g", nome: "Grande", dataPovoamento: "2026-10-01", dataPreparacao: "2026-09-20",
        totalPovoado: 200000, cicloId: "cg",
        custos: [{ id: "c1", data: "2026-10-10", valor: 5000, cicloId: "cg" }],
        biometrias: [{ data: "2026-11-20", gramatura: 10 }],
        racoes: [{ data: "2026-11-25", racao: 36 }], despescas: [],
      }], CLIMA);
      assert.ok(/BIOMASSA ESTIMADA/i.test(r.texto), r.texto);
      assert.ok(/EM CULTIVO/i.test(r.texto));
      assert.ok(/PESO MÉDIO/i.test(r.texto));
    });

    assert.deepEqual(erros, [], "o app lançou erro no console");
  });

/* A classe que estiliza o bloco novo tem de existir na folha, e a folha tem de
   estar no precache com a mesma versão do HTML — senão o cliente recebe o
   texto sem estilo, ou pior, a folha velha. */
test("tela inicial: o bloco de preparo tem estilo e versão na folha", () => {
  const css = fs.readFileSync(path.join(RAIZ, "app", "styles", "92-home.css"), "utf8");
  const html = fs.readFileSync(path.join(RAIZ, "app", "index.html"), "utf8");
  const js = fs.readFileSync(path.join(RAIZ, "app", "script.js"), "utf8");
  assert.ok(/\.hm-preparo\s*\{/.test(css), "a classe .hm-preparo não existe em 92-home.css");
  assert.ok(js.includes('class="hm-preparo"'), "o painel deixou de usar a classe");
  const naPagina = html.match(/92-home\.css\?v=([^"]+)/);
  const doScript = html.match(/script\.js\?v=([^"]+)/);
  assert.ok(naPagina, "92-home.css perdeu o ?v=");
  assert.equal(naPagina[1], doScript[1],
    "a folha e o script mudaram juntos: têm de sair com a mesma versão");
});
