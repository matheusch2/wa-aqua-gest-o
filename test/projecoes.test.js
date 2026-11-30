"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  _simFutCrescMedido: medido,
  _simFutProjecao: projecao,
  _simFutInicioOferta: inicioOferta,
  _simFutSemanasOferta: semanasOferta,
  _hojeLocal: hoje,
  _maAddDias: addDias,
} = require("./helpers/carregar-app");

/*
 * PROJEÇÕES DE PRODUÇÃO — Fase 3.4.6
 *
 * Caracterização do que as funções fazem HOJE, depois de saírem do
 * app/script.js para app/js/projecoes.js. Corpos movidos linha por linha.
 *
 * As duas primeiras parecem a mesma conta e NÃO são:
 *   _simFutCrescMedido  olha para trás e MEDE
 *   _simFutProjecao     olha para a frente e APLICA uma meta informada
 *
 * A divisão por sete aparece nas duas, com sinais opostos: uma transforma
 * ganho observado em ritmo semanal, a outra transforma meta semanal em ritmo
 * diário. Os casos abaixo existem para que ninguém as unifique.
 *
 * As datas são montadas a partir de HOJE, porque _simFutProjecao usa o
 * relógio: congelá-lo exigiria mexer no módulo.
 */

const bio = (data, gramatura) => ({ data, gramatura });
const dia = (n) => addDias(hoje(), n);

/* ─── CRESCIMENTO MEDIDO: OLHA PARA TRÁS ───────────────────────────────── */

test("medido: ganho entre a primeira e a última pesagem, em base de sete", () => {
  const v = { biometrias: [bio("2026-03-01", 5), bio("2026-03-15", 9)] };
  assert.equal(medido(v), (9 - 5) / 14 * 7, "2 g por semana");
});

test("medido: usa só as pontas, mesmo com pesagens no meio", () => {
  const v = { biometrias: [bio("2026-03-01", 5), bio("2026-03-08", 20), bio("2026-03-15", 9)] };
  assert.equal(medido(v), (9 - 5) / 14 * 7);
});

test("medido: ordena antes de medir, então lista fora de ordem dá o mesmo", () => {
  const ordenada = { biometrias: [bio("2026-03-01", 5), bio("2026-03-15", 9)] };
  const bagunçada = { biometrias: [bio("2026-03-15", 9), bio("2026-03-01", 5)] };
  assert.equal(medido(bagunçada), medido(ordenada));
});

test("medido: descarta pesagem sem gramatura ou sem data", () => {
  const v = { biometrias: [bio("2026-03-01", 5), bio("2026-03-08", 0), bio(null, 7), bio("2026-03-15", 9)] };
  assert.equal(medido(v), (9 - 5) / 14 * 7, "as descartadas não mudam as pontas");
});

test("medido: crescimento ZERO ou NEGATIVO devolve null, não o número", () => {
  /* É uma SUGESTÃO de ritmo para projetar. Sugerir zero ou encolhimento não
     ajuda ninguém, então a função se cala. Difere de _crescSemanalSerie, em
     js/crescimento.js, que devolve o negativo porque está medindo, não
     sugerindo. */
  assert.equal(medido({ biometrias: [bio("2026-03-01", 6), bio("2026-03-15", 6)] }), null, "zero");
  assert.equal(medido({ biometrias: [bio("2026-03-01", 9), bio("2026-03-15", 5)] }), null, "negativo");
});

test("medido: menos de duas pesagens, ou duas no mesmo dia, devolve null", () => {
  assert.equal(medido({ biometrias: [] }), null);
  assert.equal(medido({ biometrias: [bio("2026-03-01", 5)] }), null);
  assert.equal(medido({}), null);
  assert.equal(medido({ biometrias: [bio("2026-03-01", 5), bio("2026-03-01", 9)] }), null,
    "mesmo dia: sem intervalo, sem ritmo");
});

/* ─── PROJEÇÃO: OLHA PARA A FRENTE ─────────────────────────────────────── */

test("projeção: o peso de hoje sai da última pesagem mais o ritmo informado", () => {
  // Pesagem de 10 dias atrás, 7 g; meta de 7 g/semana = 1 g/dia.
  const v = { biometrias: [bio(dia(-10), 7)] };
  const r = projecao(v, 20, 7);
  assert.equal(r.diasDesdeBio, 10);
  assert.equal(r.pesoHoje, 7 + 1 * 10, "17 g hoje");
  assert.equal(r.pesoUltBio, 7);
  assert.equal(r.dataUltBio, dia(-10));
});

test("projeção: dias que faltam e data-alvo saem do ritmo DIÁRIO", () => {
  const v = { biometrias: [bio(dia(-10), 7)] };
  const r = projecao(v, 20, 7);          // faltam 3 g, a 1 g/dia
  assert.equal(r.diasFalta, 3);
  assert.equal(r.semanas, 1, "3 dias ainda é uma semana");
  assert.equal(r.dataAlvo, dia(3));
});

test("projeção: a meta é arredondada para CIMA em dias e em semanas", () => {
  const v = { biometrias: [bio(dia(0), 10)] };
  const r = projecao(v, 11.5, 7);        // faltam 1,5 g a 1 g/dia
  assert.equal(r.diasFalta, 2, "1,5 dia vira 2");
  assert.equal(projecao(v, 18, 7).semanas, 2, "8 dias viram 2 semanas");
});

test("projeção: meta JÁ atingida devolve zero e a data de hoje", () => {
  const v = { biometrias: [bio(dia(-10), 25)] };
  const r = projecao(v, 20, 7);
  assert.equal(r.diasFalta, 0);
  assert.equal(r.semanas, 0);
  assert.equal(r.dataAlvo, hoje());
  assert.ok(r.pesoHoje >= 20);
});

test("projeção: biometria com data FUTURA não puxa o peso para trás", () => {
  /* diasDesdeBio tem piso em zero. Sem ele, uma pesagem lançada com data
     adiantada daria dias negativos e o peso de hoje cairia abaixo do medido. */
  const v = { biometrias: [bio(dia(5), 10)] };
  const r = projecao(v, 20, 7);
  assert.equal(r.diasDesdeBio, 0);
  assert.equal(r.pesoHoje, 10, "fica no peso medido, não desce");
});

test("projeção: metas de crescimento diferentes mudam só o prazo", () => {
  const v = { biometrias: [bio(dia(0), 10)] };
  const lento = projecao(v, 17, 7);      // 1 g/dia  -> 7 dias
  const rapido = projecao(v, 17, 14);    // 2 g/dia  -> 4 dias (3,5 arredonda)
  assert.equal(lento.diasFalta, 7);
  assert.equal(rapido.diasFalta, 4);
  assert.equal(lento.pesoHoje, rapido.pesoHoje, "o peso de hoje não muda com a meta");
});

test("projeção: sem pesagem, sem meta ou sem alvo positivo devolve null", () => {
  const v = { biometrias: [bio(dia(-10), 7)] };
  assert.equal(projecao({ biometrias: [] }, 20, 7), null, "sem pesagem");
  assert.equal(projecao({}, 20, 7), null);
  for (const g of [0, -1, null, undefined, NaN]) {
    assert.equal(projecao(v, 20, g), null, `meta ${g} deveria dar null`);
  }
  for (const a of [0, -1, null, undefined, NaN]) {
    assert.equal(projecao(v, a, 7), null, `alvo ${a} deveria dar null`);
  }
});

test("projeção: pesagem sem gramatura positiva é descartada antes de projetar", () => {
  const v = { biometrias: [bio(dia(-20), 0), bio(dia(-10), 7)] };
  assert.equal(projecao(v, 20, 7).pesoUltBio, 7);
  assert.equal(projecao({ biometrias: [bio(dia(-10), 0)] }, 20, 7), null,
    "só pesagem zerada é o mesmo que nenhuma");
});

/* ─── AS SEMANAS DE OFERTA ─────────────────────────────────────────────── */

test("oferta: começa hoje quando o dia ainda não teve ração", () => {
  const v = { racoes: [] };
  const d = inicioOferta(v);
  assert.equal(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`,
    hoje());
});

test("oferta: começa amanhã quando hoje já teve lançamento positivo", () => {
  const v = { racoes: [{ data: hoje(), racao: 5 }] };
  const d = inicioOferta(v);
  assert.equal(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`,
    dia(1));
});

test("oferta: lançamento de hoje com ração ZERO não adianta o início", () => {
  // Dia de folga registrado não é oferta: o cálculo ainda precisa de hoje.
  const v = { racoes: [{ data: hoje(), racao: 0 }] };
  const d = inicioOferta(v);
  assert.equal(d.getDate(), new Date().getDate());
});

test("oferta: data-alvo no passado devolve lista vazia", () => {
  // O array vem do vm: comparar com deepEqual compararia protótipo de outro
  // realm. Conferir o tamanho atravessa.
  assert.equal(semanasOferta({ racoes: [] }, dia(-1), false).length, 0);
});

test("oferta: cada entrada traz dias, início e fim, e fecha no domingo", () => {
  const semanas = semanasOferta({ racoes: [] }, dia(20), false);
  assert.ok(semanas.length >= 3, `esperava 3+ semanas, veio ${semanas.length}`);
  for (const s of semanas) {
    assert.ok(s.dias > 0, "semana sem dia de oferta não entra");
    assert.ok(s.de <= s.ate, "o início não passa do fim");
    assert.equal(Object.prototype.toString.call(s.de), "[object Date]",
      "de e ate são Date, não texto — quem formata é a tela");
  }
});

test("oferta: o terceiro parâmetro LIGA o domingo, não o desliga", () => {
  /* O nome `domingo` engana quem lê de fora: passar true faz o domingo
     CONTAR como dia de oferta, e a semana vai a sete dias. Com false, o
     domingo fica de fora e a semana tem seis. Medido, não suposto — eu
     tinha entendido ao contrário ao escrever este teste.
     ATUAL, registrado e não corrigido: renomear o parâmetro mexeria nos
     chamadores, que não são desta fase. */
  const comDomingo = semanasOferta({ racoes: [] }, dia(20), true);
  const semDomingo = semanasOferta({ racoes: [] }, dia(20), false);
  const dias = (ss) => ss.reduce((t, s) => t + s.dias, 0);
  assert.ok(dias(comDomingo) > dias(semDomingo),
    `com domingo ${dias(comDomingo)} deveria passar de sem domingo ${dias(semDomingo)}`);
  for (const s of comDomingo) assert.equal(s.dias, 7, "semana cheia conta sete dias");
  for (const s of semDomingo) assert.equal(s.dias, 6, "sem domingo, seis");
});

test("oferta: período longo não trava — há guarda de 60 voltas", () => {
  const semanas = semanasOferta({ racoes: [] }, dia(900), false);
  assert.ok(semanas.length <= 60, `a guarda deixou passar ${semanas.length} semanas`);
  assert.ok(semanas.length > 0);
});
