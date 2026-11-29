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

// Série do relatório: o chamador fornece os lançamentos ordenados de UM ciclo.
// A comparação usa a data integral e a soma mantém os tipos originais.
function _consumoAcumuladoCicloAte(racoesSorted, ds) {
  return racoesSorted.filter(r => r.data <= ds).reduce((s, r) => s + r.racao, 0);
}

// Resultado entre biometrias: dia inicial no acumulado anterior; final no período.
// As linhas retornadas também alimentam a cobertura e os custos do viveiro.
function _consumoEntreBiometrias(v, d1, d2) {
  const racoes=(v.racoes||[]).filter(r=>r.data>=v.dataPovoamento && String(r.data).slice(0,10)<=d2);
  const periodo=racoes.filter(r=>String(r.data).slice(0,10)>d1);
  const antes=racoes.filter(r=>String(r.data).slice(0,10)<=d1).reduce((a,r)=>a+Number(r.racao||0),0);
  const rsem=periodo.reduce((a,r)=>a+Number(r.racao||0),0);
  return { periodo, antes, rsem };
}

Object.assign(globalThis, { _consumoUltimoDia, _consumoAcumuladoCicloAte, _consumoEntreBiometrias });
})();
