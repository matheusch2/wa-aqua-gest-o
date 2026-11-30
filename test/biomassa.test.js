"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { _calcularBiomassa: bio, _obterTaxa: taxa } = require("./helpers/carregar-app");

/*
 * BIOMASSA INFERIDA DO CONSUMO — Fase 3.4.3
 *
 * Caracterização do que a função faz HOJE, depois de sair do app/script.js
 * para app/js/biomassa.js. Corpo movido linha por linha; nenhuma fórmula,
 * unidade, precisão ou arredondamento alterado.
 *
 * O que a conta diz, em uma frase: se o animal come uma taxa conhecida da
 * própria biomassa por dia, então a biomassa é o consumo dividido por essa
 * taxa — e, sabendo o peso médio, dá para estimar quantos animais existem.
 */

const RELATIVO = 1e-9;
const perto = (a, b, msg) => assert.ok(Math.abs(a - b) <= Math.abs(b) * RELATIVO,
  `${msg}: ${a} != ${b}`);

/* ─── A CONTA ───────────────────────────────────────────────────────────── */

test("biomassa: consumo dividido pela taxa do peso", () => {
  // 6 g na curva WA Aqua. A taxa vem do módulo já extraído; aqui só se
  // confere que ela é o divisor, sem repetir a tabela.
  const t = taxa(6);
  const r = bio(250000, 68, 6);
  perto(r.biomassa, 68 / (t / 100), "biomassa");
  perto(r.sobrevivencia, (68 / (t / 100) / (6 / 1000)) / 250000 * 100, "sobrevivência");
});

test("biomassa: quantidade é a biomassa dividida pelo peso em kg", () => {
  const r = bio(100000, 50, 10);
  const esperado = (50 / (taxa(10) / 100)) / (10 / 1000);
  assert.equal(r.quantidade, Math.round(esperado));
});

test("biomassa: o peso entra em GRAMAS e sai convertido para kg", () => {
  // Trocar a unidade do peso muda a quantidade em mil vezes. Guarda contra
  // alguém "simplificar" o /1000.
  const r1 = bio(100000, 50, 10);
  const r10 = bio(100000, 50, 20);
  assert.ok(r10.quantidade < r1.quantidade,
    "animal mais pesado, menos animais para a mesma biomassa");
});

/* ─── AS DUAS ASSIMETRIAS QUE SÃO CONTRATO ─────────────────────────────── */

test("biomassa: a quantidade é arredondada, a sobrevivência NÃO", () => {
  /* O retorno traz Math.round(quantidade), mas sobrevivencia divide a
     quantidade original. Consolidar as duas mudaria o percentual em tela.
     Este caso existe para que a diferença não seja apagada por engano. */
  const r = bio(100000, 7, 3.5);
  assert.equal(r.quantidade, Math.round(r.quantidade), "quantidade é inteira");
  const porArredondada = r.quantidade / 100000 * 100;
  assert.notEqual(r.sobrevivencia, porArredondada,
    "ATUAL: a sobrevivência não usa a quantidade arredondada");
  // E a diferença é pequena, mas existe:
  assert.ok(Math.abs(r.sobrevivencia - porArredondada) > 0);
});

test("biomassa: população zero, nula ou negativa NÃO é barrada aqui", () => {
  /* Não há guarda dentro da função: quem chama é que filtra, e os cinco
     chamadores filtram. Trazer o guarda para dentro mudaria o que cada um
     recebe — por isso ficou como está. */
  assert.equal(bio(0, 68, 6).sobrevivencia, Infinity, "ATUAL: zero vira Infinity");
  assert.equal(bio(null, 68, 6).sobrevivencia, Infinity,
    "ATUAL: nula também vira Infinity — null coage para 0 na divisão, não para NaN");
  assert.ok(Number.isNaN(bio(undefined, 68, 6).sobrevivencia),
    "ATUAL: undefined, esse sim, vira NaN");
  assert.ok(bio(-100, 68, 6).sobrevivencia < 0, "ATUAL: negativa vira negativo");
  // A biomassa e a quantidade seguem válidas nos quatro casos: só a
  // sobrevivência depende da população.
  for (const p of [0, null, undefined, -100]) {
    assert.ok(bio(p, 68, 6).biomassa > 0);
    assert.ok(bio(p, 68, 6).quantidade > 0);
  }
});

/* ─── QUANDO NÃO DÁ PARA ESTIMAR ───────────────────────────────────────── */

test("biomassa: sem consumo positivo devolve null", () => {
  for (const c of [0, -5, null, undefined, NaN, ""]) {
    assert.equal(bio(100000, c, 6), null, `consumo ${c} deveria devolver null`);
  }
});

test("biomassa: peso fora da curva devolve null", () => {
  // Abaixo de 1 g a curva não estima; _obterTaxa devolve null e a conta para.
  assert.equal(taxa(0.5), null, "pressuposto: a curva não cobre 0,5 g");
  assert.equal(bio(100000, 30, 0.5), null);
  assert.equal(bio(100000, 30, 0), null);
  assert.equal(bio(100000, 30, null), null);
});

test("biomassa: a partir de 30 g a taxa é a do topo da curva, e ainda estima", () => {
  assert.equal(taxa(30), taxa(50), "pressuposto: a curva satura em 30 g");
  const r = bio(100000, 100, 50);
  assert.ok(r && r.biomassa > 0, "peso grande continua estimando, com a taxa do topo");
  perto(r.biomassa, 100 / (taxa(50) / 100), "usa a taxa saturada");
});

/* ─── VARIAÇÃO DE PESO, POPULAÇÃO, CONSUMO E SOBREVIVÊNCIA ─────────────── */

test("biomassa: ao longo da curva de peso, a biomassa acompanha a taxa", () => {
  // Mesmo consumo, pesos diferentes: a biomassa muda só pela taxa.
  const consumo = 100;
  for (const p of [1, 2, 5, 10, 15, 20, 25, 29.75, 30]) {
    const t = taxa(p);
    assert.ok(t > 0, `taxa ausente em ${p} g`);
    perto(bio(100000, consumo, p).biomassa, consumo / (t / 100), `biomassa em ${p} g`);
  }
});

test("biomassa: dobrar o consumo dobra a biomassa e a quantidade", () => {
  const a = bio(200000, 40, 8);
  const b = bio(200000, 80, 8);
  perto(b.biomassa, a.biomassa * 2, "biomassa proporcional ao consumo");
  assert.equal(b.quantidade, Math.round(a.quantidade * 2));
  perto(b.sobrevivencia, a.sobrevivencia * 2, "sobrevivência também dobra");
});

test("biomassa: a população só desloca a sobrevivência", () => {
  const a = bio(100000, 68, 6);
  const b = bio(200000, 68, 6);
  assert.equal(a.biomassa, b.biomassa, "biomassa não depende da população");
  assert.equal(a.quantidade, b.quantidade);
  perto(b.sobrevivencia, a.sobrevivencia / 2, "o dobro de povoados, metade da sobrevivência");
});

test("biomassa: sobrevivência acima de 100% é possível e não é barrada", () => {
  /* Acontece quando o produtor povoou menos do que informou, ou come mais do
     que a curva supõe. A função não limita; quem mostra é que decide. */
  const r = bio(1000, 68, 6);
  assert.ok(r.sobrevivencia > 100, "ATUAL: passa de 100% sem aviso");
});

test("biomassa: sobrevivências plausíveis saem na faixa esperada", () => {
  // 250.000 povoados, 6 g, consumo de 68 kg: perto de 60% — a conta que o
  // app mostra no painel do viveiro.
  const r = bio(250000, 68, 6);
  assert.equal(r.quantidade, 222222);
  assert.ok(Math.abs(r.sobrevivencia - 88.8888888888889) < 1e-9,
    `sobrevivência mudou: ${r.sobrevivencia}`);
});

test("biomassa: entrada não numérica no consumo ou no peso não trava", () => {
  // Peso em texto: _obterTaxa não acha taxa, e a função devolve null.
  assert.equal(bio(100000, 30, "abc"), null);

  /* Consumo em texto NÃO numérico não devolve null: "abc" é verdadeiro e
     "abc" <= 0 é falso, então passa pelo guarda e a conta produz NaN nos
     três campos. Quem chama compara `res.biomassa > 0`, que é falso para
     NaN, de modo que o efeito prático é o mesmo — mas o valor de retorno é
     diferente, e um `if (res)` sozinho não protegeria.
     ATUAL, registrado e não corrigido nesta fase. */
  const ruim = bio(100000, "abc", 6);
  assert.notEqual(ruim, null, "ATUAL: devolve objeto, não null");
  for (const campo of ["biomassa", "quantidade", "sobrevivencia"]) {
    assert.ok(Number.isNaN(ruim[campo]), `${campo} deveria ser NaN`);
  }

  // Texto NUMÉRICO passa e calcula, porque a divisão coage.
  const r = bio(100000, "68", 6);
  assert.ok(r && r.biomassa > 0, "ATUAL: consumo em texto numérico é aceito");
});
