"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const {
  _seriesCiclo: serie,
  _crescSemanalCiclo: crescCiclo,
  _indicadoresEncerramento: fechamento,
} = require("./helpers/carregar-app");

/*
 * INDICADORES DE CICLO — Fase 3.4.7
 *
 * Caracterização do que as funções fazem HOJE, depois de saírem do
 * app/script.js para app/js/indicadores-ciclo.js. Corpos movidos linha por
 * linha; nenhuma fórmula, arredondamento ou tratamento de ausência alterado.
 */

const plano = (x) => JSON.parse(JSON.stringify(x));

const cicloBase = (ajustes = {}) => Object.assign({
  dataPovoamento: "2026-03-01",
  totalPovoado: "100000",
  biometrias: [
    { data: "2026-03-08", gramatura: 2 },
    { data: "2026-03-22", gramatura: 6 },
  ],
  racoes: [
    { data: "2026-03-05", racao: 10 },
    { data: "2026-03-15", racao: 30 },
    { data: "2026-03-25", racao: 50 },
  ],
  despescas: [],
  producaoTotal: 0,
}, ajustes);

/* ─── A SÉRIE ──────────────────────────────────────────────────────────── */

test("série: um ponto por biometria, na ordem das datas", () => {
  const s = serie(cicloBase());
  assert.equal(s.peso.length, 2);
  assert.deepEqual(plano(s.peso), [2, 6]);
  assert.deepEqual(plano(s.dias), [8, 22], "dia de cultivo, com o povoamento em 1");
});

test("série: ordena biometrias e rações fora de ordem", () => {
  const c = cicloBase({
    biometrias: [{ data: "2026-03-22", gramatura: 6 }, { data: "2026-03-08", gramatura: 2 }],
  });
  assert.deepEqual(plano(serie(c).peso), [2, 6]);
});

test("série: ração acumulada por ponto respeita o corte inclusivo da data", () => {
  const s = serie(cicloBase());
  // até 08/03: só o lançamento de 05/03 (10 kg); até 22/03: 10 + 30.
  assert.deepEqual(plano(s.racaoAcum), [10, 40]);
});

test("série: ARREDONDA dentro do array, não só na saída", () => {
  /* Ao contrário de abrirViveiro, que formata na tela, aqui o número já sai
     arredondado. Quem consumir a série recebe o valor arredondado, não o
     cru — e é por isso que mudar isto mexeria no gráfico e no relatório ao
     mesmo tempo. */
  const s = serie(cicloBase({ racoes: [{ data: "2026-03-05", racao: 10.0666 }] }));
  assert.equal(s.racaoAcum[0], 10.1, "uma casa na ração acumulada");
  const dois = serie(cicloBase());
  for (const v of plano(dois.fca)) {
    assert.equal(v, Number(v.toFixed(2)), "FCA com duas casas");
  }
  for (const v of plano(dois.biomassa)) {
    assert.equal(v, Number(v.toFixed(1)), "biomassa com uma casa");
  }
});

test("série: crescimento do primeiro ponto é null, não zero", () => {
  const s = serie(cicloBase());
  assert.equal(s.cresc[0], null, "não há ponto anterior para comparar");
  assert.equal(s.cresc[1], 4, "do segundo em diante, a diferença de gramatura");
});

test("série: sem biometria, todos os vetores saem vazios", () => {
  const s = serie(cicloBase({ biometrias: [] }));
  for (const campo of ["dias", "peso", "cresc", "biomassa", "fca", "racaoAcum"]) {
    assert.equal(s[campo].length, 0, `${campo} deveria estar vazio`);
  }
});

test("série: sem ração, o FCA de cada ponto é zero e não NaN", () => {
  const s = serie(cicloBase({ racoes: [] }));
  assert.deepEqual(plano(s.racaoAcum), [0, 0]);
  assert.deepEqual(plano(s.fca), [0, 0]);
});

test("série: despesca parcial reduz a biomassa em pé da data em diante", () => {
  const semDespesca = serie(cicloBase());
  const comDespesca = serie(cicloBase({
    despescas: [{ data: "2026-03-10", quantidadeKg: 100, pesoMedio: 4 }],
  }));
  assert.equal(comDespesca.biomassa[0], semDespesca.biomassa[0],
    "antes da despesca, nada muda");
  assert.ok(comDespesca.biomassa[1] < semDespesca.biomassa[1],
    "depois dela, a biomassa em pé cai");
});

test("série: despesca sem peso médio não derruba a população", () => {
  const s = serie(cicloBase({
    despescas: [{ data: "2026-03-10", quantidadeKg: 100, pesoMedio: 0 }],
  }));
  assert.equal(s.biomassa[1], serie(cicloBase()).biomassa[1],
    "sem peso não dá para converter em animais: a despesca é ignorada");
});

test("série: população sem total povoado vira zero, e a biomassa some", () => {
  const s = serie(cicloBase({ totalPovoado: "" }));
  assert.deepEqual(plano(s.biomassa), [0, 0]);
});

/* ─── CRESCIMENTO DO CICLO ─────────────────────────────────────────────── */

test("crescimento do ciclo: mede a série de ponta a ponta", () => {
  // 2 g no dia 8, 6 g no dia 22: 4 g em 14 dias = 2 g/semana.
  assert.equal(crescCiclo(cicloBase()), 2);
});

test("crescimento do ciclo: menos de duas biometrias devolve null", () => {
  assert.equal(crescCiclo(cicloBase({ biometrias: [] })), null);
  assert.equal(crescCiclo(cicloBase({ biometrias: [{ data: "2026-03-08", gramatura: 2 }] })), null);
});

test("crescimento do ciclo: aceita ganho negativo, ao contrário da projeção", () => {
  const c = cicloBase({ biometrias: [
    { data: "2026-03-08", gramatura: 6 }, { data: "2026-03-22", gramatura: 2 }] });
  assert.equal(crescCiclo(c), -2, "aqui se MEDE; _simFutCrescMedido é que sugere e recusa");
});

/* ─── O FECHAMENTO ─────────────────────────────────────────────────────── */

const fecha = (ajustes = {}) => fechamento(Object.assign({
  despescaParcial: 0, producaoFinal: 1000, pesoFinal: 12,
  racaoConsumida: 1500, despescas: [], tamanho: "2", totalPovoado: "100000",
}, ajustes));

test("fechamento: produção total soma as parciais à final", () => {
  assert.equal(fecha({ despescaParcial: 200 }).producaoTotal, 1200);
});

test("fechamento: FCA é ração sobre produção total", () => {
  assert.equal(fecha({ despescaParcial: 200 }).fca, 1500 / 1200);
});

test("fechamento: produtividade é produção por hectare", () => {
  assert.equal(fecha().produtividade, 1000 / 2);
});

test("fechamento: cada despesca parcial conta com O SEU peso médio", () => {
  /* O ponto que o comentário original destaca: 200 kg a 10 g são 20.000
     animais. Usar o peso FINAL (12 g) daria 16.667 e subestimaria quem saiu
     vivo. */
  const r = fecha({
    despescaParcial: 200,
    despescas: [{ quantidadeKg: 200, pesoMedio: 10 }],
  });
  const animaisParcial = 200 / (10 / 1000);
  const animaisFinal = 1000 / (12 / 1000);
  assert.equal(r.quantidadeFinal, animaisParcial + animaisFinal);
  assert.equal(r.sobrevivencia, (animaisParcial + animaisFinal) / 100000 * 100);
});

test("fechamento: aceita gramatura no lugar de pesoMedio", () => {
  const comPesoMedio = fecha({ despescas: [{ quantidadeKg: 200, pesoMedio: 10 }] });
  const comGramatura = fecha({ despescas: [{ quantidadeKg: 200, gramatura: 10 }] });
  assert.equal(comGramatura.quantidadeFinal, comPesoMedio.quantidadeFinal);
});

test("fechamento: despesca sem quilo ou sem peso é descartada, não vira zero", () => {
  const base = fecha().quantidadeFinal;
  for (const d of [{ quantidadeKg: 0, pesoMedio: 10 }, { quantidadeKg: 200, pesoMedio: 0 },
                   { quantidadeKg: -5, pesoMedio: 10 }, {}]) {
    assert.equal(fecha({ despescas: [d] }).quantidadeFinal, base,
      `despesca ${JSON.stringify(d)} não deveria mudar a conta`);
  }
});

test("fechamento: os três guardas devolvem ZERO, não null nem Infinity", () => {
  /* É o que o relatório grava e espera. Sem eles, viveiro sem tamanho
     cadastrado gravaria Infinity. */
  assert.equal(fecha({ producaoFinal: 0, despescaParcial: 0 }).fca, 0, "sem produção");
  assert.equal(fecha({ tamanho: "" }).produtividade, 0, "sem tamanho");
  assert.equal(fecha({ tamanho: "0" }).produtividade, 0);
  assert.equal(fecha({ totalPovoado: "" }).sobrevivencia, 0, "sem povoamento");
  for (const v of Object.values(fecha({ tamanho: "", totalPovoado: "", producaoFinal: 0 }))) {
    assert.ok(Number.isFinite(v), `indicador não finito: ${v}`);
  }
});

test("fechamento: peso final zero não gera divisão por zero", () => {
  const r = fecha({ pesoFinal: 0 });
  assert.equal(r.quantidadeFinal, 0);
  assert.ok(Number.isFinite(r.sobrevivencia));
});

test("fechamento: total povoado com pontos é lido como número", () => {
  assert.equal(fecha({ totalPovoado: "100.000" }).sobrevivencia,
               fecha({ totalPovoado: "100000" }).sobrevivencia);
});

/* ─── A FIAÇÃO COM salvarEncerramentoCiclo ─────────────────────────────── */

test("fechamento: salvarEncerramentoCiclo consome os quatro nomes da função", () => {
  /* salvarEncerramentoCiclo não tem teste — escreve no banco por RPC. Esta
     guarda cobre o único ponto que a extração tocou: a substituição do
     bloco de cálculo pela chamada. Se alguém mudar o nome de um campo de um
     lado só, o encerramento gravaria undefined no relatório sem erro nenhum. */
  const src = fs.readFileSync(path.join(__dirname, "..", "app", "script.js"), "utf8");
  const i = src.indexOf("async function salvarEncerramentoCiclo");
  assert.ok(i > 0, "salvarEncerramentoCiclo sumiu");
  const corpo = src.slice(i, i + 9000);

  assert.match(corpo, /_indicadoresEncerramento\(\{/, "a chamada saiu do encerramento");
  for (const campo of ["producaoTotal", "fca", "produtividade", "sobrevivencia"]) {
    assert.match(corpo, new RegExp(`\\b${campo}\\b`), `${campo} não é mais usado no encerramento`);
  }
  // E os quatro nomes têm de sair MESMO da função, não de outro lugar.
  const destruct = corpo.match(/const \{([^}]*)\} =\s*_indicadoresEncerramento/);
  assert.ok(destruct, "a desestruturação mudou de forma");
  for (const campo of ["producaoTotal", "fca", "produtividade", "sobrevivencia"]) {
    assert.ok(destruct[1].includes(campo), `${campo} não vem da função extraída`);
  }
});
