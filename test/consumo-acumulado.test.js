const { test } = require("node:test");
const assert = require("node:assert/strict");
const { _consumoAcumuladoCicloAte: acumulado, _consumoEntreBiometrias: entre,
  _semanaCobertura: cobertura } = require("./helpers/carregar-app");

test("entre biometrias: respeita povoamento, dias de corte e cada lançamento em kg", () => {
  const item = (data, racao, tipoRacaoId) => Object.freeze({data, racao, tipoRacaoId});
  const oferta = item("2026-11-28T16:30", "2.125", "engorda");
  const racoes = Object.freeze([item("2026-11-01", 100), item("2026-11-29", 0),
    item("2026-11-26", 1), oferta, item("2026-11-30", 80),
    item("2026-11-27T12:00", 3), item("2026-11-28", 0.5, "inicial"), oferta]);
  const v = {dataPovoamento:"2026-11-26", racoes};
  const {periodo, antes, rsem} = entre(v, "2026-11-27", "2026-11-29");
  assert.equal(antes, 4);
  assert.equal(rsem, 4.75);
  assert.deepEqual(Array.from(periodo), [racoes[1], oferta, racoes[6], oferta]);
  assert.equal(entre({...v,dataPovoamento:"2026-11-29"}, "2026-11-27", "2026-11-29").rsem, 0);
});

test("histórico parcial: zero registrado, falta de registro e domingo de folga são distintos", () => {
  const v = {dataPovoamento:"2026-11-01", racoes:[{data:"2026-11-27",racao:0}]};
  const r = entre(v,"2026-11-26","2026-11-29");
  assert.equal(r.rsem,0);
  const c = cobertura(r.periodo,"2026-11-26","2026-11-29",false);
  assert.equal(c.completo,false);
  assert.deepEqual(Array.from(c.faltantes),["2026-11-28"]);
  assert.deepEqual(Array.from(c.folgas),["2026-11-29"]);
  assert.equal(cobertura([], "2026-11-28","2026-11-29",true).completo,false);
  const vazio = entre({dataPovoamento:"2026-11-26"},"2026-11-26","2026-11-29");
  assert.deepEqual([vazio.antes,vazio.rsem,vazio.periodo.length],[0,0,0]);
});

test("acumulado da série usa só a lista do ciclo e o limite inclusivo da data integral", () => {
  const a = [{data:"2026-11-26",racao:1.125},{data:"2026-11-27",racao:2},
    {data:"2026-11-27",racao:2},{data:"2026-11-27T20:00",racao:4}];
  const b = [{data:"2026-11-26",racao:50}];
  assert.equal(acumulado(a,"2026-11-27"),5.125);
  assert.equal(acumulado(a,"2026-11-28"),9.125);
  assert.equal(acumulado(b,"2026-11-27"),50);
  assert.equal(acumulado([],"2026-11-27"),0);
  assert.equal(acumulado(a,"2026-11-25"),0);
});

test("as somas da série e do período conservam suas coerções históricas distintas", () => {
  const racoes = [{data:"2026-11-27",racao:"2.5"}];
  assert.equal(acumulado(racoes,"2026-11-27"),"02.5");
  assert.equal(entre({dataPovoamento:"2026-11-26",racoes},"2026-11-26","2026-11-27").rsem,2.5);
});
