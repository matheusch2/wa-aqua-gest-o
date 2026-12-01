"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  _custosManuaisDoCiclo: doCiclo,
  _custoFixoValeNaData: valeNaData,
  _custoFixoCatLabel: rotuloCat,
  _ehCustoRacao: ehRacao,
  _ratearIgual: ratear,
  _custoRacaoEstimado: estimarRacao,
  _normNomeCusto: normNome,
  _melhorRotulo: melhorRotulo,
} = require("./helpers/carregar-app");

/*
 * CUSTOS DE PRODUÇÃO — Fase 3.5.1
 *
 * Caracterização do que as funções fazem HOJE, depois de saírem do
 * app/script.js para app/js/custos.js. Corpos movidos linha por linha;
 * nenhum critério de rateio, período, unidade ou arredondamento alterado.
 */

const plano = (x) => JSON.parse(JSON.stringify(x));

/* ─── CUSTOS MANUAIS DE UM CICLO ───────────────────────────────────────── */

const custos = [
  { data: "2026-03-05", valor: 100, cicloId: "c1", tipo: "produto" },
  { data: "2026-03-20", valor: 200, cicloId: "c2", tipo: "outro" },
  { data: "2026-03-10", valor: 50 },                       // legado, sem cicloId
  { data: "2026-04-15", valor: 70 },                       // legado, fora da janela
];

test("ciclo: com id dos dois lados, casa pelo id e ignora a janela", () => {
  // A janela de janeiro não cobre 05/03, mas o id casa: entra mesmo assim.
  // E o legado de 10/03 fica de fora, porque a janela é que vale para ele.
  const r = plano(doCiclo(custos, "c1", "2026-01-01", "2026-01-31"));
  assert.deepEqual(r.map((c) => c.valor), [100],
    "só o do id: o legado depende da janela, e a janela é janeiro");
});

test("ciclo: lançamento legado sem id entra pela janela de datas", () => {
  const r = plano(doCiclo(custos, "c1", "2026-03-01", "2026-03-31"));
  const valores = r.map((c) => c.valor).sort((a, b) => a - b);
  assert.deepEqual(valores, [50, 100],
    "o do ciclo c1 pelo id, e o legado de 10/03 pela janela");
});

test("ciclo: o legado fora da janela fica de fora", () => {
  const r = plano(doCiclo(custos, "c1", "2026-03-01", "2026-03-31"));
  assert.ok(!r.some((c) => c.valor === 70), "15/04 está fora de março");
});

test("ciclo: a janela é INCLUSIVA nas duas pontas", () => {
  // Faltava este caso: sem custo exatamente nos limites, trocar <= por <
  // passava despercebido.
  const nasPontas = [
    { data: "2026-03-01", valor: 11 },   // primeiro dia
    { data: "2026-03-31", valor: 22 },   // último dia
    { data: "2026-02-28", valor: 33 },   // véspera
    { data: "2026-04-01", valor: 44 },   // dia seguinte
  ];
  const r = plano(doCiclo(nasPontas, null, "2026-03-01", "2026-03-31"));
  assert.deepEqual(r.map((c) => c.valor).sort((a, b) => a - b), [11, 22]);
});

test("ciclo: custo de OUTRO ciclo não entra, mesmo dentro da janela", () => {
  /* É a regressão que o comentário original cita: o backfill deu cicloId a
     lançamentos antigos, e a janela sozinha trazia custo de ciclo encerrado
     para o ciclo novo. O id tem precedência por isso. */
  const r = plano(doCiclo(custos, "c1", "2026-03-01", "2026-03-31"));
  assert.ok(!r.some((c) => c.cicloId === "c2"), "20/03 é do ciclo c2");
});

test("ciclo: sem janela, tudo que não tem id casa entra", () => {
  const r = plano(doCiclo(custos, "c1", null, null));
  assert.equal(r.length, 3, "o do id mais os dois legados");
});

test("ciclo: sem custo nenhum devolve lista vazia, não null", () => {
  for (const vazio of [null, undefined, []]) {
    assert.equal(doCiclo(vazio, "c1", "2026-03-01", "2026-03-31").length, 0);
  }
});

test("ciclo: sem cicloId informado, vale só a janela", () => {
  const r = plano(doCiclo(custos, null, "2026-03-01", "2026-03-31"));
  assert.equal(r.length, 3, "os três de março, com id ou sem");
});

/* ─── VIGÊNCIA DO CUSTO FIXO ───────────────────────────────────────────── */

test("vigência: antes do início e depois do fim não vale", () => {
  const c = { dataInicio: "2026-03-01", dataFim: "2026-03-31" };
  assert.equal(valeNaData(c, "2026-02-28"), false, "ainda não começou");
  assert.equal(valeNaData(c, "2026-03-01"), true, "o próprio dia de início vale");
  assert.equal(valeNaData(c, "2026-03-31"), true, "o próprio dia de fim vale");
  assert.equal(valeNaData(c, "2026-04-01"), false, "já encerrou");
});

test("vigência: sem data de fim, o campo ativo decide — e é legado", () => {
  /* Dois casos distintos de propósito: "sem data de fim" é o custo em vigor;
     `ativo === false` sem data de fim é registro anterior ao campo de
     vigência. Juntar os dois apagaria a diferença. */
  assert.equal(valeNaData({ dataInicio: "2026-01-01" }, "2026-06-01"), true);
  assert.equal(valeNaData({ dataInicio: "2026-01-01", ativo: false }, "2026-06-01"), false);
  assert.equal(valeNaData({ dataInicio: "2026-01-01", dataFim: "2026-12-31", ativo: false }, "2026-06-01"),
    true, "com data de fim, o ativo não manda");
});

test("vigência: sem data nenhuma, vale sempre", () => {
  assert.equal(valeNaData({}, "2026-06-01"), true);
  assert.equal(valeNaData({ dataInicio: "2026-01-01" }, null), true, "sem data de referência");
});

/* ─── RÓTULOS E CLASSIFICAÇÃO ──────────────────────────────────────────── */

test("rótulo: categoria conhecida vira texto; desconhecida vira Outro", () => {
  assert.equal(rotuloCat("mao_de_obra"), "Mão de obra");
  assert.equal(rotuloCat("energia"), "Energia");
  assert.equal(rotuloCat("inventada"), "Outro");
  assert.equal(rotuloCat(null), "Outro");
  assert.equal(rotuloCat(undefined), "Outro");
});

test("ração: reconhece o custo derivado e o lançado como Ração", () => {
  assert.equal(ehRacao({ derivado: true }), true);
  assert.equal(ehRacao({ categoria: "Ração", nomeProduto: "Ração" }), true);
  assert.equal(ehRacao({ categoria: "Ração", nomeProduto: "Premium" }), false,
    "categoria sozinha não basta");
  assert.equal(ehRacao({ categoria: "Outro" }), false);
  assert.equal(ehRacao(null), false);
  assert.equal(ehRacao(undefined), false);
});

/* ─── NOMES DIGITADOS À MÃO ────────────────────────────────────────────── */

test("nome: normaliza acento, caixa e espaço repetido", () => {
  assert.equal(normNome("  Calcário   Dolomítico "), "calcario dolomitico");
  assert.equal(normNome("CALCARIO DOLOMITICO"), "calcario dolomitico");
  assert.equal(normNome(null), "");
  assert.equal(normNome(undefined), "");
});

test("nome: entre duas grafias, fica a ACENTUADA", () => {
  assert.equal(melhorRotulo("Calcario", "Calcário"), "Calcário");
  assert.equal(melhorRotulo("Calcário", "Calcario"), "Calcário");
});

/* ─── RATEIO E ESTIMATIVA ──────────────────────────────────────────────── */

test("rateio igual: divide pelo número de partes", () => {
  assert.equal(ratear(900, 3), 300);
  assert.equal(ratear(100, 3), 100 / 3, "não arredonda");
});

test("rateio igual: sem valor ou sem partes devolve NULL, não zero", () => {
  /* Zero diria "custou nada"; null diz "não há o que ratear". A tela
     distingue os dois. */
  for (const [v, n] of [[0, 3], [-10, 3], [900, 0], [900, -1], [null, 3], [900, null]]) {
    assert.equal(ratear(v, n), null, `ratear(${v}, ${n}) deveria ser null`);
  }
});

test("ração estimada: consumo vezes preço, e null quando falta um dos dois", () => {
  assert.equal(estimarRacao(10, 5), 50);
  for (const [c, p] of [[0, 5], [10, 0], [-1, 5], [10, -1], [null, 5], [10, null]]) {
    assert.equal(estimarRacao(c, p), null, `estimar(${c}, ${p}) deveria ser null`);
  }
});

test("ração estimada: não arredonda — quem formata é a tela", () => {
  assert.equal(estimarRacao(3, 1.11), 3 * 1.11);
});
