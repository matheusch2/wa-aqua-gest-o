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
