"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

/*
 * A DISCRIMINAÇÃO DE CUSTOS PRESTA CONTAS DO CUSTO TOTAL
 *
 * O relatório de ciclo impresso alimentava o gráfico E a lista de custos com
 * `distLista.slice(0, 6)`. Num ciclo com nove categorias o produtor somava as
 * seis impressas, chegava a R$ 15.706,44, e lia "Custo total R$ 16.317,31" na
 * linha de baixo. R$ 610,87 sem nada na folha que explicasse de onde vinham.
 *
 * O total nunca esteve errado: ele sai de `custos` inteiro mais o rateio fixo,
 * e não da lista cortada. Era a prestação de contas que estava incompleta.
 *
 * Na base, 18 dos 133 ciclos com custo têm mais de seis categorias, e um tem
 * dezenove — não é caso de borda.
 *
 * A regra que estes testes prendem é uma só, e é a do pedido: A SOMA DAS
 * CATEGORIAS APRESENTADAS TEM DE SER IGUAL AO CUSTO TOTAL. Tudo o mais aqui
 * (quantas colunas o gráfico aguenta, em quantos níveis a lista encolhe) existe
 * em função dela e de caber numa folha A4.
 *
 * Roda em Chromium porque o relatório é um documento inteiro: medir o número de
 * páginas em A4 exige gerar o PDF de verdade. Altura em pixel não responde.
 */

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

/* Lê do HTML impresso o que o produtor lê na folha: as linhas da discriminação
   e a linha "Custo total". Propositalmente pelo texto renderizado, e não pelas
   variáveis internas — a pergunta é sobre o que sai na folha. */
function lerCustos(html) {
  const i = html.indexOf("Custos do ciclo");
  const bloco = html.slice(i, html.indexOf("Histórico de biometria", i));
  const num = (s) => Number(s.replace(/\./g, "").replace(",", "."));
  const linhas = [...bloco.matchAll(/<span class="cst-nome">([^<]*)<\/span><b>R\$ ([\d.,]+)<\/b>/g)]
    .map((m) => ({ nome: m[1], valor: num(m[2]) }));
  const mTotal = bloco.match(/<span>Custo total<\/span><span>R\$ ([\d.,]+)<\/span>/);
  return {
    linhas,
    soma: Number(linhas.reduce((s, l) => s + l.valor, 0).toFixed(2)),
    total: mTotal ? num(mTotal[1]) : null,
    barras: (bloco.match(/<rect /g) || []).length,
    vazio: /Nenhum custo lançado/.test(bloco),
  };
}

test("relatório de ciclo: a soma das categorias é o custo total",
  { skip: chromium ? false : "playwright não instalado", timeout: 180000 }, async (t) => {
    const s = servidorDoRepo();
    const porta = await s.ouvir();
    t.after(() => s.fechar());
    const navegador = await chromium.launch({
      executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--no-sandbox"],
    });
    t.after(() => navegador.close());
    const BASE = `http://127.0.0.1:${porta}`;
    const pg = await navegador.newPage();
    await pg.addInitScript(dubleDoSupabase);
    await pg.route("**://*/**", (r) => (r.request().url().startsWith(BASE)
      ? r.continue()
      : r.fulfill({ status: 200, contentType: "application/javascript", body: "/* fora do ar */" })));
    const erros = [];
    pg.on("pageerror", (e) => erros.push(String(e)));
    await pg.goto(`${BASE}/app/index.html`, { waitUntil: "load" });
    await pg.waitForFunction(() => typeof window.gerarRelatorioImpressao === "function");

    /* Monta o ciclo e devolve o HTML que iria para a impressora.
       `custos` é a lista de {nome, valor}; `rateio` é a despesa compartilhada
       (custo fixo), que entra como categoria própria. */
    const gerar = ({ custos, rateio = 0, nBios = 6, outroCiclo = [] }) =>
      pg.evaluate(({ custos, rateio, nBios, outroCiclo }) => {
        const bios = [];
        for (let i = 0; i < nBios; i++) {
          const d = new Date(2026, 7, 25);
          d.setDate(d.getDate() + 7 * (i + 1));
          bios.push({
            data: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`,
            gramatura: 2 + i * 0.9, amostra: 100,
          });
        }
        const linha = (c, i, cicloId) => ({
          id: `k${cicloId}${i}`, tipo: "outro", nomeProduto: c.nome, categoria: c.nome,
          valor: c.valor, data: "2026-09-15", cicloId, quantidadeG: null,
        });
        const todos = custos.map((c, i) => linha(c, i, "ciclo-1"))
          .concat(outroCiclo.map((c, i) => linha(c, i, "ciclo-OUTRO")));
        const ciclo = {
          cicloId: "ciclo-1", nomeViveiro: "Viveiro 2", tamanho: "0.6",
          dataPovoamento: "2026-08-25", dataPreparacao: "2026-08-25", dataEncerramento: "2026-11-30",
          diasCultivo: 97, producaoTotal: 1505, producaoFinal: 1505, pesoFinal: 12.4,
          produtividade: 2508, racaoConsumida: 2100, sobrevivencia: 78.5, fca: 1.4,
          totalPovoado: "150000", laboratorio: "Lab", precoVenda: 28,
          despescas: [], biometrias: bios, racoes: [], custoFixoRateado: rateio,
        };
        viveiros.length = 0;
        viveiros.push({
          id: "v1", nome: "Viveiro 2", tamanho: "0.6", cicloId: "ciclo-1",
          dataPovoamento: "2026-08-25", custos: todos, biometrias: bios,
          racoes: [], despescas: [], ciclosEncerrados: [ciclo],
        });
        _relImpCiclo = ciclo;
        _relImpIndex = 0;
        let capturado = null;
        const original = window._imprimirDoc;
        window._imprimirDoc = (html) => { capturado = html; };
        try { window.gerarRelatorioImpressao(); } finally { window._imprimirDoc = original; }
        return capturado;
      }, { custos, rateio, nBios, outroCiclo });

    // Número de folhas A4 de verdade: gera o PDF e conta as páginas.
    const folhasA4 = async (html) => {
      const p = await navegador.newPage();
      await p.setContent(html, { waitUntil: "load" });
      const pdf = await p.pdf({ format: "A4", printBackground: true, margin: { top: 0, bottom: 0, left: 0, right: 0 } });
      await p.close();
      return (pdf.toString("latin1").match(/\/Type\s*\/Page[^s]/g) || []).length;
    };

    const serie = (n, base = 1000, passo = 37.13) =>
      Array.from({ length: n }, (_, i) => ({ nome: `Categoria ${i + 1}`, valor: Number((base - i * passo).toFixed(2)) }));

    await t.test("o caso relatado: nove categorias, R$ 16.317,31", async () => {
      /* Os números exatos do Viveiro 2 — Ciclo 2. As seis primeiras somam
         R$ 15.706,44, que é o que a folha mostrava; as três últimas são as que
         sumiam, e valem os R$ 610,87 da diferença. */
      const custos = [
        { nome: "Ração", valor: 10430.27 },
        { nome: "Pós-larvas", valor: 2100.00 },
        { nome: "Probióticos", valor: 1350.87 },
        { nome: "Despesca", valor: 1000.00 },
        { nome: "Consultoria", valor: 451.80 },
        { nome: "Calcário", valor: 373.50 },
        { nome: "Outros", valor: 260.87 },
        { nome: "Acompanhamento larva", valor: 200.00 },
        { nome: "Análise de água", valor: 150.00 },
      ];
      const r = lerCustos(await gerar({ custos }));
      assert.equal(r.linhas.length, 9, "a folha mostrava só as seis maiores");
      assert.equal(r.total, 16317.31);
      assert.equal(r.soma, 16317.31, "a soma do que está impresso tem de fechar com o total");
      const nomes = r.linhas.map((l) => l.nome);
      for (const faltava of ["Outros", "Acompanhamento larva", "Análise de água"]) {
        assert.ok(nomes.includes(faltava), `${faltava} continua fora da folha`);
      }
      assert.equal(Number((16317.31 - 15706.44).toFixed(2)), 610.87, "a diferença relatada");
    });

    await t.test("seis categorias ou menos: nada mudou", async () => {
      for (const n of [1, 2, 5, 6]) {
        const r = lerCustos(await gerar({ custos: serie(n) }));
        assert.equal(r.linhas.length, n);
        assert.equal(r.soma, r.total, `${n} categorias`);
        assert.equal(r.barras, n, "uma coluna por categoria");
      }
    });

    await t.test("mais de seis categorias: todas discriminadas", async () => {
      for (const n of [7, 8, 9, 12, 19, 26]) {
        const r = lerCustos(await gerar({ custos: serie(n) }));
        assert.equal(r.linhas.length, n, `${n} categorias deveriam aparecer`);
        assert.equal(r.soma, r.total, `${n} categorias não fecham com o total`);
      }
    });

    await t.test("o gráfico para em oito colunas e a oitava é a soma do resto", async () => {
      /* A lista cresce sem limite; o desenho não. Acima de oito grupos o que
         sobra entra somado como "Demais custos" — mesmo nome e mesmo motivo da
         rosca do painel financeiro, onde "Outros" não serve porque muita gente
         tem uma categoria chamada exatamente assim. */
      const custos = serie(12);
      const html = await gerar({ custos });
      const r = lerCustos(html);
      assert.equal(r.barras, 8, "o gráfico virou grade de palitos");
      // O desenho não escreve nomes, só percentuais: quem nomeia a coluna cinza
      // é a legenda de uma linha embaixo dele. Sem ela, o leitor vê uma coluna
      // de 26% que não corresponde a nenhuma categoria da lista.
      assert.ok(/[Dd]emais custos/.test(html), "a coluna cinza ficou sem nome na folha");
      assert.ok(/categorias menores/.test(html), "falta dizer o que a coluna cinza reúne");
      assert.equal(r.linhas.length, 12, "a lista não pode ser cortada junto");
      assert.equal(r.soma, r.total);
    });

    await t.test("a coluna do resto não estoura o topo do desenho", async () => {
      /* "Demais custos" entra no fim da lista e pode ser maior que a maior
         categoria individual. Lendo o máximo como o primeiro item, essa coluna
         era desenhada acima do desenho, cortada e sem o rótulo de %. */
      const html = await gerar({ custos: serie(20, 1000, 1) });  // cauda longa e gorda
      // Só o desenho dos custos: a torre do peso médio também é feita de <rect>.
      const bloco = html.slice(html.indexOf("Custos do ciclo"), html.indexOf("Histórico de biometria"));
      const alturas = [...bloco.matchAll(/<rect [^>]*y="([\d.-]+)"[^>]*height="([\d.]+)"/g)]
        .map((m) => ({ y: Number(m[1]), h: Number(m[2]) }));
      assert.equal(alturas.length, 8);
      for (const a of alturas) {
        assert.ok(a.y >= 10, `coluna começa em y=${a.y}: saiu do desenho`);
        assert.ok(a.y + a.h <= 85, `coluna termina em ${a.y + a.h}: passou da linha de base`);
      }
      assert.equal((bloco.match(/>\d+%<\/text>/g) || []).length, 8, "toda coluna tem seu rótulo de %");
    });

    await t.test("despesa compartilhada entra como categoria própria", async () => {
      const r = lerCustos(await gerar({ custos: serie(8), rateio: 610.87 }));
      assert.equal(r.linhas.length, 9, "o rateio é a nona categoria");
      assert.ok(r.linhas.some((l) => /Mão de obra e custos fixos/.test(l.nome)));
      assert.ok(r.linhas.some((l) => l.valor === 610.87));
      assert.equal(r.soma, r.total);
    });

    await t.test("custo de outro ciclo não entra nem na lista nem no total", async () => {
      const r = lerCustos(await gerar({
        custos: serie(9),
        outroCiclo: [{ nome: "Ração de outro ciclo", valor: 9999.99 }],
      }));
      assert.equal(r.linhas.length, 9);
      assert.equal(r.soma, r.total);
      assert.ok(!r.linhas.some((l) => /outro ciclo/.test(l.nome)));
    });

    await t.test("ciclo sem despesa nenhuma", async () => {
      const r = lerCustos(await gerar({ custos: [] }));
      assert.ok(r.vazio, "deveria dizer que não há custo lançado");
      assert.equal(r.linhas.length, 0);
      assert.equal(r.total, 0);
      assert.equal(r.barras, 0);
    });

    await t.test("centavos: a soma do que está impresso bate com o total impresso", async () => {
      /* Cada linha é impressa com duas casas, e o total também. Com valores de
         três casas os arredondamentos podem andar em direções diferentes e a
         conta do produtor deixa de fechar por um centavo — que, num relatório
         que acabou de ser consertado por causa de divergência, é exatamente o
         tipo de coisa que destrói a confiança de novo. */
      const casos = [
        [{ nome: "A", valor: 0.005 }, { nome: "B", valor: 0.005 }, { nome: "C", valor: 0.005 }],
        [{ nome: "A", valor: 1.004 }, { nome: "B", valor: 1.004 }, { nome: "C", valor: 1.004 },
          { nome: "D", valor: 1.004 }, { nome: "E", valor: 1.004 }, { nome: "F", valor: 1.004 },
          { nome: "G", valor: 1.004 }],
        [{ nome: "A", valor: 1 / 3 }, { nome: "B", valor: 1 / 3 }, { nome: "C", valor: 1 / 3 },
          { nome: "D", valor: 2 / 3 }, { nome: "E", valor: 2 / 3 }, { nome: "F", valor: 2 / 3 },
          { nome: "G", valor: 1 / 7 }, { nome: "H", valor: 1 / 7 }, { nome: "I", valor: 1 / 7 }],
      ];
      for (const [i, custos] of casos.entries()) {
        const r = lerCustos(await gerar({ custos }));
        const folga = Math.abs(r.soma - r.total);
        assert.ok(folga <= 0.01 + 1e-9,
          `caso ${i}: soma impressa ${r.soma} contra total ${r.total} (diferença ${folga.toFixed(4)})`);
      }
    });

    await t.test("continua cabendo numa folha A4", async () => {
      /* O ciclo mais carregado da base tem 19 categorias; o comentário do
         próprio arquivo diz que ciclo longo com pesagem semanal chega a 13-14
         biometrias. Esse par é o caso apertado, e é o que esta guarda prende. */
      assert.equal(await folhasA4(await gerar({ custos: serie(6), nBios: 6 })), 1, "6 categorias");
      assert.equal(await folhasA4(await gerar({ custos: serie(9), nBios: 14 })), 1, "9 categorias");
      assert.equal(await folhasA4(await gerar({ custos: serie(19), nBios: 14 })), 1,
        "19 categorias com 14 biometrias: o caso mais apertado da base");
    });

    assert.deepEqual(erros, [], "o app lançou erro no console");
  });

/* ─── OS OUTROS RELATÓRIOS, LIDOS NO ARQUIVO ───────────────────────────────
   O pedido manda conferir se o mesmo corte existe em outro lugar. Não existe:
   o painel financeiro e o relatório financeiro impresso listam todas as
   categorias, e a rosca do painel soma a cauda em "Demais custos" sem esconder
   nada do ranking. Esta leitura impede que um corte novo apareça ali.        */

test("nenhum relatório de custo corta a lista de categorias", () => {
  const fonte = fs.readFileSync(path.join(RAIZ, "app", "script.js"), "utf8");

  const trecho = (de, ate) => {
    const i = fonte.indexOf(de);
    assert.ok(i > 0, `não achei ${de}`);
    return fonte.slice(i, fonte.indexOf(ate, i));
  };

  // Relatório de ciclo impresso: a discriminação sai de distLista inteira.
  const ciclo = trecho("function gerarRelatorioImpressao()", "// ═══════");
  assert.ok(/const _legCustos = _distExibida\.map/.test(ciclo),
    "a discriminação voltou a sair de uma lista cortada");
  // Ancorado na ATRIBUIÇÃO, não no trecho solto: o comentário que explica o
  // conserto cita o código antigo, e uma busca por "distLista.slice(0, 6)"
  // encontrava a própria documentação. Guarda que lê código tem de olhar para
  // código.
  assert.equal(/_itensCusto\s*=\s*distLista\.slice/.test(ciclo), false,
    "voltou o corte nas seis maiores");

  // Relatório financeiro impresso: uma linha por grupo, sem corte.
  const financeiro = trecho("function imprimirRelatorioFinanceiro()", "\n}\n");
  assert.equal(/\.slice\(0,/.test(financeiro), false,
    "o relatório financeiro passou a cortar categorias");

  // Painel financeiro: a rosca pode resumir, o ranking não.
  const painel = trecho("function _finRenderPorTipo", "setTimeout(");
  assert.ok(/\$\{lista\.map\(/.test(painel),
    "o ranking do painel deixou de listar todas as categorias");
  assert.ok(/Demais custos/.test(painel),
    "a rosca deixou de somar a cauda em vez de escondê-la");
});
