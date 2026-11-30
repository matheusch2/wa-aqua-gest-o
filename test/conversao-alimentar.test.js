"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { _semanaCenario: cenario, _semanaVariacaoFca: variacao } = require("./helpers/carregar-app");

/*
 * CONVERSÃO ALIMENTAR — Fase 3.4.5
 *
 * Caracterização do que as funções fazem HOJE, depois de saírem do
 * app/script.js para app/js/conversao-alimentar.js. Corpos movidos linha por
 * linha; nenhuma das oito divisões de FCA do app foi alterada, unificada ou
 * aproximada de outra.
 *
 * As três que moram aqui respondem perguntas diferentes:
 *   anterior  quanto de ração por quilo até a pesagem ANTERIOR
 *   atual     quanto de ração por quilo ACUMULADO até agora
 *   semanal   quanto de ração custou cada quilo A MAIS neste período
 *
 * A terceira divide pelo GANHO. É a que se confunde com as outras duas, e a
 * única que responde "o período valeu a pena".
 */

/* Cenário base: 100.000 povoados, 50% de sobrevivência, 10 g -> 12 g.
   vivos = 50.000; b1 = 500 kg; b2 = 600 kg; ganho = 100 kg. */
const base = (ajustes = {}) => {
  const a = Object.assign({
    n: 100000, sobrevivencia: 50, p1: 10, p2: 12,
    racaoAntes: 1000, racaoPeriodo: 150, preco1: 20, preco2: 22, custo: 500,
  }, ajustes);
  return cenario(a.n, a.sobrevivencia, a.p1, a.p2, a.racaoAntes, a.racaoPeriodo,
    a.preco1, a.preco2, a.custo);
};

/* ─── AS TRÊS DIVISÕES, E O QUE CADA UMA DIVIDE ────────────────────────── */

test("cenário: biomassas saem de vivos × peso ÷ 1000", () => {
  const r = base();
  assert.equal(r.b1, 500);
  assert.equal(r.b2, 600);
  assert.equal(r.ganho, 100);
});

test("cenário: as três divisões usam denominadores diferentes", () => {
  const r = base();
  assert.equal(r.anterior, 1000 / 500, "anterior divide pela biomassa ANTERIOR");
  assert.equal(r.atual, (1000 + 150) / 600, "atual divide pela biomassa ATUAL");
  assert.equal(r.semanal, 150 / 100, "semanal divide pelo GANHO, não pela biomassa");
  // E dão números diferentes para a mesma entrada — não são versões uma da outra.
  assert.notEqual(r.anterior, r.atual);
  assert.notEqual(r.atual, r.semanal);
});

test("cenário: o acumulado soma a ração anterior, o do período não", () => {
  const comAnterior = base({ racaoAntes: 1000 });
  const semAnterior = base({ racaoAntes: 0 });
  assert.notEqual(comAnterior.atual, semAnterior.atual, "o acumulado sente a ração anterior");
  assert.equal(comAnterior.semanal, semAnterior.semanal, "o do período, não");
});

/* ─── AS TRÊS AUSÊNCIAS, QUE SÃO TRÊS COISAS DIFERENTES ───────────────── */

test("cenário: sem biomassa anterior, o índice anterior é null e não zero", () => {
  const r = base({ p1: 0 });
  assert.equal(r.b1, 0);
  assert.equal(r.anterior, null, "não havia biomassa para comparar");
  assert.notEqual(r.anterior, 0);
});

test("cenário: sem biomassa atual, o acumulado é null", () => {
  const r = base({ sobrevivencia: 0 });
  assert.equal(r.b2, 0);
  assert.equal(r.atual, null);
  assert.equal(r.anterior, null, "sem sobreviventes, nem a anterior existe");
});

test("cenário: ganho ZERO deixa o índice do período em null, não em zero", () => {
  /* Zero diria "converteu de graça". Ração sem ganho não tem índice. */
  const r = base({ p2: 10 });
  assert.equal(r.ganho, 0);
  assert.equal(r.semanal, null);
  assert.notEqual(r.semanal, 0);
});

test("cenário: ganho NEGATIVO também dá null no período", () => {
  // O camarão perdeu peso: não há quilo a mais para converter.
  const r = base({ p2: 8 });
  assert.ok(r.ganho < 0);
  assert.equal(r.semanal, null);
  // Mas o acumulado continua existindo, e piora — como deve.
  assert.ok(r.atual > base().atual, "menos biomassa, índice acumulado maior");
});

test("cenário: consumo ZERO no período dá índice de período zero, não null", () => {
  /* Aqui é o contrário do ganho zero: houve ganho, não houve ração. O índice
     é zero mesmo — e é o contrato que _seriesCiclo NÃO repete, onde o mesmo
     intervalo vira lacuna. Os dois convivem de propósito. */
  const r = base({ racaoPeriodo: 0 });
  assert.equal(r.semanal, 0);
  assert.notEqual(r.semanal, null);
});

test("cenário: sem ração nenhuma, anterior e acumulado são zero", () => {
  const r = base({ racaoAntes: 0, racaoPeriodo: 0 });
  assert.equal(r.anterior, 0);
  assert.equal(r.atual, 0);
  assert.equal(r.semanal, 0);
});

/* ─── RESULTADO FINANCEIRO ─────────────────────────────────────────────── */

test("cenário: resultado é a diferença de valor menos o custo", () => {
  const r = base();
  assert.equal(r.resultado, 600 * 22 - 500 * 20 - 500);
});

test("cenário: qualquer preço ou custo AUSENTE anula o resultado", () => {
  /* Testa null explicitamente, que é o que a função checa. Zero é um valor
     legítimo e NÃO anula. */
  assert.equal(base({ preco1: null }).resultado, null);
  assert.equal(base({ preco2: null }).resultado, null);
  assert.equal(base({ custo: null }).resultado, null);
  assert.equal(base({ custo: 0 }).resultado, 600 * 22 - 500 * 20, "custo zero é custo");
  assert.equal(base({ preco1: 0 }).resultado, 600 * 22 - 500, "preço zero é preço");
});

test("cenário: resultado não é arredondado", () => {
  const r = base({ preco2: 22.37 });
  assert.equal(r.resultado, 600 * 22.37 - 500 * 20 - 500);
});

/* ─── VARIAÇÃO PERCENTUAL DO ÍNDICE ────────────────────────────────────── */

test("variação: diferença percentual entre dois índices", () => {
  assert.equal(variacao(2, 2.4), (2.4 / 2 - 1) * 100);
  assert.ok(Math.abs(variacao(2, 2.4) - 20) < 1e-9, "piorou 20%");
  assert.ok(Math.abs(variacao(2, 1.6) - -20) < 1e-9, "melhorou 20%");
  assert.equal(variacao(2, 2), 0, "índice igual, variação zero");
});

test("variação: sem base positiva não há variação", () => {
  for (const a of [0, -1, null, undefined, NaN]) {
    assert.equal(variacao(a, 2), null, `anterior ${a} deveria dar null`);
  }
});

test("variação: atual não finito devolve null", () => {
  // É assim que as ausências do cenário (null) e as divisões por zero
  // (Infinity) são descartadas antes de virar percentual.
  for (const b of [null, undefined, NaN, Infinity, -Infinity, "2"]) {
    assert.equal(variacao(2, b), null, `atual ${b} deveria dar null`);
  }
});

test("variação: encadeia com o cenário sem explodir nas ausências", () => {
  const semGanho = base({ p2: 10 });
  assert.equal(variacao(semGanho.anterior, semGanho.semanal), null,
    "o período sem ganho não vira percentual");
  const ok = base();
  assert.ok(Number.isFinite(variacao(ok.anterior, ok.atual)));
});
