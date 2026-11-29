const {test} = require("node:test");
const assert = require("node:assert/strict");
const {_consumoUltimoDia: consumo} = require("./helpers/carregar-app");
test("sem oferta positiva não há último consumo", () => {
  for(const itens of [null,undefined,[],[{racao:"0"},{racao:-1},{racao:"inválida"}]]) assert.equal(consumo(itens),null);
});
test("soma ofertas positivas no último dia com ração, mesmo fora de ordem", () => {
  const itens=Object.freeze([{data:"2026-11-28T18:00",racao:"12.5"},{data:"2026-11-29",racao:0},{data:"2026-11-27",racao:100},{data:"2026-11-28",racao:7},{data:"2026-11-28",racao:-3}].map(Object.freeze));
  const {data,total}=consumo(itens);
  assert.equal(data,"2026-11-28"); assert.equal(total,19.5);
});
