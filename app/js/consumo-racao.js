(function () {
// Soma a ração (kg) do ÚLTIMO dia que teve ração > 0. Com 2 rações no mesmo dia
// (transição inicial→engorda), o consumo diário é a SOMA das duas — a estimativa
// de biomassa usa esse total, não um único lançamento. Devolve null se não há ração.
function _consumoUltimoDia(racoes) {
  const comRacao = (racoes || []).filter(r => Number(r.racao) > 0);
  if (!comRacao.length) return null;
  let ultima = String(comRacao[0].data).substring(0, 10);
  for (const r of comRacao) { const d = String(r.data).substring(0, 10); if (d > ultima) ultima = d; }
  const total = comRacao
    .filter(r => String(r.data).substring(0, 10) === ultima)
    .reduce((s, r) => s + Number(r.racao), 0);
  return { data: ultima, total };
}
Object.assign(globalThis, { _consumoUltimoDia });
})();
