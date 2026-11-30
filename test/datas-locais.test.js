"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {spawnSync} = require("node:child_process");
const path = require("node:path");

// Um processo por fuso: o runtime e o contexto VM nascem já no fuso testado.
for (const tz of ["UTC", "America/Fortaleza"]) test("contrato das datas em " + tz, () => {
  const r = spawnSync(process.execPath, ["-e", `
    const assert = require("node:assert/strict");
    const {formatarData, _maParse, _maYmd, _maAddDias} = require("./helpers/carregar-app");
    assert.equal(formatarData("2024-02-29"), "29/02/2024");
    assert.equal(formatarData("2023-02-29"), "29/02/2023");
    assert.equal(formatarData("x"), "undefined/undefined/x");
    assert.equal(formatarData(null), "");
    for (const f of [_maParse, _maYmd, _maAddDias]) assert.throws(() => f(null), {name:"TypeError"});
    assert.equal(_maYmd(new Date(NaN)), "NaN-NaN-NaN");
    assert.ok(Number.isNaN(_maParse("invalida").getTime()));
    assert.equal(_maAddDias("invalida", 1), "NaN-NaN-NaN");
    assert.equal(_maYmd(_maParse("2023-02-29")), "2023-03-01");
    assert.equal(_maParse("2024-02-29").getHours(), 0);
    assert.equal(_maYmd(new Date("2027-01-01T01:00:00Z")), process.env.TZ === "UTC" ? "2027-01-01" : "2026-12-31");
    for (const [data,n,esperado] of [
      ["2024-02-28",1,"2024-02-29"],["2024-02-29",1,"2024-03-01"],
      ["2023-03-01",-1,"2023-02-28"],["2026-12-31",1,"2027-01-01"],
      ["2027-01-01",-1,"2026-12-31"],["2026-04-30",1,"2026-05-01"],
      ["2026-04-30",0,"2026-04-30"]
    ]) assert.equal(_maAddDias(data,n), esperado);
  `], {cwd:path.resolve(__dirname),env:{...process.env,TZ:tz},encoding:"utf8"});
  assert.equal(r.status,0,r.stderr);
});

const { _parseDataLocal, calcularDiasCultivo, _maParse } = require("./helpers/carregar-app");

/* ───────────────────────────────────────────────────────────────────────────
   AS DUAS QUE VIERAM DO script.js NA REVISÃO DA FASE 3.4.2

   _parseDataLocal e calcularDiasCultivo saíram do script principal para cá
   porque app/js/consumo-racao.js as chamava e não as encontrava quando o
   módulo era carregado sozinho. Os corpos vieram idênticos. Estes casos
   registram o comportamento, e o último registra por que _parseDataLocal e
   _maParse continuam SEPARADOS.
   ─────────────────────────────────────────────────────────────────────────── */

test("_parseDataLocal: texto, Date e data com hora caem na meia-noite local", () => {
  const d = _parseDataLocal("2026-03-05");
  assert.equal(d.getFullYear(), 2026);
  assert.equal(d.getMonth(), 2);
  assert.equal(d.getDate(), 5);
  assert.equal(d.getHours(), 0);
  assert.equal(_parseDataLocal("2026-03-05T18:30").getDate(), 5, "corta o T e a hora");
  assert.equal(_parseDataLocal("2026-03-05T18:30").getHours(), 0);
});

/* O ramo `d instanceof Date` de _parseDataLocal NÃO é exercitável por aqui.
   O módulo roda dentro de um vm, e um Date criado neste processo não é
   instance do Date DAQUELE realm: a função cai no caminho de texto e devolve
   outra coisa. Não é defeito do app — no navegador há um realm só.
   Esse ramo é conferido no ensaio em Chromium, em test/sw-rede-primeiro.test.js,
   que roda na página de verdade. */

test("_parseDataLocal: mês e dia ausentes caem para 1", () => {
  assert.equal(_parseDataLocal("2026").getMonth(), 0);
  assert.equal(_parseDataLocal("2026").getDate(), 1);
  assert.equal(_parseDataLocal("2026-07").getDate(), 1);
});

test("_parseDataLocal e _maParse NÃO são a mesma função, e continuam separadas", () => {
  /* As duas convertem "AAAA-MM-DD" para data local e concordam nesse caso.
     Divergem fora dele, e é por isso que não foram unificadas nesta fase:
     unificar mudaria o comportamento de um dos lados. */
  assert.equal(_parseDataLocal("2026-03-05").getTime(), _maParse("2026-03-05").getTime(),
    "no caso bem formado, concordam");

  // _maParse não corta o "T": o dia sai como NaN.
  assert.ok(Number.isNaN(_maParse("2026-03-05T18:30").getTime()),
    "ATUAL: _maParse não lida com hora");
  assert.equal(_parseDataLocal("2026-03-05T18:30").getDate(), 5);

  // _maParse não aceita Date.
  assert.throws(() => _maParse(new Date(2026, 2, 5)), /split is not a function/,
    "ATUAL: _maParse só aceita texto");
});

test("calcularDiasCultivo: o dia do povoamento é o dia 1", () => {
  assert.equal(calcularDiasCultivo("2026-03-01", "2026-03-01"), 1);
  assert.equal(calcularDiasCultivo("2026-03-01", "2026-03-02"), 2);
  assert.equal(calcularDiasCultivo("2026-03-01", "2026-03-31"), 31);
});

test("calcularDiasCultivo: sem povoamento, e antes dele, devolve zero", () => {
  assert.equal(calcularDiasCultivo(null, "2026-03-01"), 0);
  assert.equal(calcularDiasCultivo("", "2026-03-01"), 0);
  assert.equal(calcularDiasCultivo("2026-03-10", "2026-03-09"), 0,
    "a véspera dá 0, e é esse zero que _racaoPorSemana descarta pelo !dia");
  assert.equal(calcularDiasCultivo("2026-03-10", "2026-03-08"), 0, "dois dias antes também");
});

test("calcularDiasCultivo: atravessa o fim do mês e o ano", () => {
  assert.equal(calcularDiasCultivo("2026-02-27", "2026-03-01"), 3, "2026 não é bissexto");
  assert.equal(calcularDiasCultivo("2024-02-27", "2024-03-01"), 4, "2024 é bissexto");
  assert.equal(calcularDiasCultivo("2026-12-30", "2027-01-02"), 4);
});

test("calcularDiasCultivo: aceita hora na data e ignora", () => {
  assert.equal(calcularDiasCultivo("2026-03-01", "2026-03-05T23:59"), 5);
  assert.equal(calcularDiasCultivo("2026-03-01T06:00", "2026-03-05"), 5);
});
