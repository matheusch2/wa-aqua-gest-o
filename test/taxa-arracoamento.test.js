const { test } = require("node:test");
const assert = require("node:assert/strict");
const { _obterTaxa: taxa } = require("./helpers/carregar-app");

test("taxa percentual em cada uma das 30 gramaturas da tabela", () => {
  const percentuais = [8, 7.3, 6.6, 6, 5.5, 5.1, 4.7, 4.3, 3.95, 3.65,
    3.38, 3.15, 2.98, 2.83, 2.7, 2.58, 2.47, 2.37, 2.27, 2.18,
    2.09, 2, 1.92, 1.84, 1.77, 1.7, 1.63, 1.57, 1.51, 1.45];
  percentuais.forEach((esperado, i) => assert.equal(taxa(i + 1), esperado));
});

test("interpola sem arredondar, inclusive no primeiro e no último intervalo", () => {
  for (const [g, pct] of [[1.25, 7.825], [14.125, 2.81375], [29.75, 1.465]]) {
    assert.ok(Math.abs(taxa(g) - pct) < 1e-14);
  }
});

test("preserva limites, entradas ausentes e coerção histórica", () => {
  for (const g of [null, undefined, -Infinity, -2, 0, 0.99999, "", NaN, "inválido", "6", "6,5"]) {
    assert.equal(taxa(g), null);
  }
  for (const g of [30, 30.001, Infinity, "30"]) assert.equal(taxa(g), 1.45);
  assert.equal(taxa("6.5"), taxa(6.5));
});
