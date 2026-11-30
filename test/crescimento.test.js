"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { _crescSemanalSerie: cresc, _semanaBiometrias: par } = require("./helpers/carregar-app");

/*
 * CRESCIMENTO OBSERVADO ENTRE PESAGENS — Fase 3.4.4
 *
 * Caracterização do que as funções fazem HOJE, depois de saírem do
 * app/script.js para app/js/crescimento.js. Corpos movidos linha por linha.
 *
 * A conta de _crescSemanalSerie não é a média das semanas nem o ganho da
 * última: é a inclinação do período inteiro, do primeiro ao último ponto,
 * trazida para base de sete dias. É isso que a torna indiferente ao
 * espaçamento irregular das biometrias — que é a regra, não a exceção.
 */

/* Série no formato que _seriesCiclo produz: dias e peso lado a lado. */
const serie = (pares) => ({
  dias: pares.map((p) => p[0]),
  peso: pares.map((p) => p[1]),
});

/* ─── A INCLINAÇÃO DO PERÍODO ───────────────────────────────────────────── */

test("crescimento: ganho dividido pelo intervalo real, em base de sete dias", () => {
  // 7 dias, 2 g de ganho -> 2 g/semana.
  assert.equal(cresc(serie([[1, 5], [8, 7]])), 2);
  // 14 dias, 4 g -> 2 g/semana.
  assert.equal(cresc(serie([[1, 5], [15, 9]])), 2);
});

test("crescimento: usa só o primeiro e o último ponto, não a média dos trechos", () => {
  /* Os pontos do meio não entram na conta. Uma série que sobe, cai e volta
     dá o mesmo resultado de uma reta entre as pontas — de propósito: é a
     inclinação do período. */
  const reta = cresc(serie([[1, 5], [15, 9]]));
  const sobeDesce = cresc(serie([[1, 5], [8, 20], [15, 9]]));
  assert.equal(sobeDesce, reta, "o ponto do meio não desloca o resultado");
});

test("crescimento: biometrias irregulares não distorcem", () => {
  // Intervalos de 3, 11 e 1 dia: 30 dias ao todo, 15 g de ganho.
  const s = serie([[1, 2], [4, 4], [15, 10], [31, 17]]);
  assert.equal(cresc(s), (17 - 2) / 30 * 7);
});

/* ─── LIMITES ──────────────────────────────────────────────────────────── */

test("crescimento: menos de duas pesagens não dá inclinação", () => {
  assert.equal(cresc(serie([])), null);
  assert.equal(cresc(serie([[1, 5]])), null, "uma pesagem só");
  assert.equal(cresc(null), null);
  assert.equal(cresc(undefined), null);
  assert.equal(cresc({}), null, "objeto sem peso");
  assert.equal(cresc({ peso: [] }), null);
});

test("crescimento: duas pesagens no MESMO dia devolvem null, não divisão por zero", () => {
  assert.equal(cresc(serie([[10, 5], [10, 8]])), null);
});

test("crescimento: intervalo que anda para trás devolve null", () => {
  // Série fora de ordem: a guarda `dDias > 0` protege.
  assert.equal(cresc(serie([[20, 9], [5, 5]])), null);
});

test("crescimento: ganho zero é ZERO, e isso é diferente de null", () => {
  /* Um camarão que não cresceu no período é informação; ausência de
     pesagem é outra coisa. Os dois não podem virar o mesmo valor. */
  assert.equal(cresc(serie([[1, 6], [15, 6]])), 0);
  assert.notEqual(cresc(serie([[1, 6], [15, 6]])), null);
});

test("crescimento: ganho negativo é devolvido como negativo, sem piso", () => {
  // Acontece com pesagem mal amostrada ou estresse. A função não esconde.
  assert.equal(cresc(serie([[1, 10], [8, 8]])), -2);
  assert.ok(cresc(serie([[1, 10], [8, 8]])) < 0);
});

test("crescimento: não arredonda — quem formata é a tela", () => {
  const r = cresc(serie([[1, 5], [10, 7]]));
  assert.equal(r, 2 / 9 * 7);
  assert.ok(String(r).includes("."), `esperava fração, veio ${r}`);
});

/* ─── A ESCOLHA DO PAR DE PESAGENS ─────────────────────────────────────── */

const bios = [
  { data: "2026-03-01", gramatura: 2 },
  { data: "2026-03-08", gramatura: 4 },
  { data: "2026-03-15T09:30", gramatura: 7 },
];

test("par: acha as duas pesagens pelas datas informadas", () => {
  const p = par(bios, "2026-03-01", "2026-03-08");
  assert.equal(p[0].gramatura, 2);
  assert.equal(p[1].gramatura, 4);
});

test("par: compara pelos dez primeiros caracteres, dos DOIS lados", () => {
  const p = par(bios, "2026-03-08", "2026-03-15");
  assert.equal(p[1].gramatura, 7, "o fim gravado com hora é encontrado");
  // E o mesmo vale para o início: sem o recorte, este par não existiria.
  const q = par(bios, "2026-03-15", "2026-03-20");
  assert.equal(q, null, "2026-03-20 não existe, então o par é nulo");
  const r = par([{data:"2026-03-15T09:30",gramatura:7},{data:"2026-03-20",gramatura:9}],
                "2026-03-15", "2026-03-20");
  assert.equal(r[0].gramatura, 7, "o início gravado com hora também é encontrado");
});

test("par: intervalo incompleto ou invertido devolve null", () => {
  assert.equal(par(bios, "", "2026-03-08"), null, "sem início");
  assert.equal(par(bios, "2026-03-01", ""), null, "sem fim");
  assert.equal(par(bios, null, null), null);
  assert.equal(par(bios, "2026-03-08", "2026-03-01"), null, "invertido");
  assert.equal(par(bios, "2026-03-08", "2026-03-08"), null, "mesma data nos dois lados");
});

test("par: data sem pesagem correspondente devolve null", () => {
  assert.equal(par(bios, "2026-03-01", "2026-03-09"), null, "o fim não existe");
  assert.equal(par(bios, "2026-02-28", "2026-03-08"), null, "o início não existe");
  assert.equal(par([], "2026-03-01", "2026-03-08"), null, "sem pesagem nenhuma");
});

test("par: com datas repetidas, fica a PRIMEIRA ocorrência de cada uma", () => {
  /* `find` para na primeira. Se houver duas pesagens no mesmo dia — e há,
     quando o produtor corrige —, a escolhida é a primeira da lista, não a
     mais recente. ATUAL, registrado e não corrigido. */
  const repetidas = [
    { data: "2026-03-01", gramatura: 2 },
    { data: "2026-03-01", gramatura: 99 },
    { data: "2026-03-08", gramatura: 4 },
  ];
  assert.equal(par(repetidas, "2026-03-01", "2026-03-08")[0].gramatura, 2);
});

/* ─── AS DUAS JUNTAS ───────────────────────────────────────────────────── */

test("par e crescimento combinam para o período escolhido na tela", () => {
  const p = par(bios, "2026-03-01", "2026-03-15");
  const s = serie([[1, p[0].gramatura], [15, p[1].gramatura]]);
  assert.equal(cresc(s), (7 - 2) / 14 * 7, "2,5 g por semana no período inteiro");
});
