"use strict";
const { test } = require("node:test");
const assert = require("node:assert/strict");
const {formatarNumeroBR, fmtG, _fmtHa} = require("./helpers/carregar-app");

test("número BR preserva precisão fixa, tipo de entrada e erro em nulo", () => {
  assert.equal(formatarNumeroBR(0, 2), "0,00");
  assert.equal(formatarNumeroBR(-1234.565, 2), "-1.234,57");
  assert.equal(formatarNumeroBR(1234.5), "1.235");
  assert.equal(formatarNumeroBR("1234.5", 2), "1234.5");
  for (const v of [null, undefined]) assert.throws(() => formatarNumeroBR(v), {name:"TypeError"});
});

test("gramas converte a entrada e exibe até duas casas", () => {
  for (const [v, texto] of [[null,"0"],[0,"0"],[-1234.565,"-1.234,57"],["12.50","12,5"],["1,5","NaN"],[undefined,"NaN"]])
    assert.equal(fmtG(v), texto);
});

test("hectares distingue zero de ausência e preserva o arredondamento", () => {
  for (const v of [null,undefined,"",NaN,Infinity,"2,5"]) assert.equal(_fmtHa(v), "--");
  for (const [v, texto] of [[0,"0"],["0","0"],[-1.234,"-1,23"],[1234.565,"1.234,57"],["2.50","2,5"]])
    assert.equal(_fmtHa(v), texto);
});
