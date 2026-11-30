(function () {
/* CONSUMO DE RAÇÃO — as quatro janelas que o app usa
 *
 *   diário       _consumoUltimoDia           soma do último dia com ração
 *   semanal      _racaoPorSemana             por semana de cultivo
 *   acumulado    _consumoAcumuladoCicloAte   tudo até uma data, inclusive
 *   entre pesagens _consumoEntreBiometrias   antes e durante o período
 *   por período  _simFutRacaoPorDia          média por DIA DE OFERTA (7 dias)
 *
 * As cinco são diferentes de propósito e não se substituem. A de período
 * divide por dias com oferta, não pelos 7 do calendário: quem folga no
 * domingo teria a média puxada para baixo. A acumulada compara a data como
 * TEXTO e soma r.racao sem converter — é o contrato de _seriesCiclo, e mudar
 * isso mudaria o FCA dos relatórios.
 *
 * Nada aqui toca em tela, sessão ou banco. O que precisa do calendário do
 * produtor (calcularDiasCultivo, _parseDataLocal) recebe pelo escopo global,
 * no momento da chamada — nunca na carga do arquivo.
 */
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
//
// Os dois detalhes acima parecem descuido e são contrato: um registro com
// hora ("2026-03-05T18:00") é MAIOR que "2026-03-05" e não entra no próprio
// dia; e `s + r.racao`, sem Number(), concatena se a ração vier como texto.
// Sustentam o FCA acumulado do relatório de ciclo — caracterizados em
// test/consumo-acumulado.test.js, não corrigidos aqui.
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

function _racaoPorSemana(viveiro) {
  const povo = viveiro && viveiro.dataPovoamento;
  if (!povo) return [];
  const acc = new Map();
  for (const r of (viveiro.racoes || [])) {
    const dia = calcularDiasCultivo(povo, r.data); // inclui o dia do povoamento (=1)
    if (!dia || dia < 1) continue;
    const semana = Math.ceil(dia / 7);
    acc.set(semana, (acc.get(semana) || 0) + (Number(r.racao) || 0));
  }
  return [...acc.entries()].sort((a, b) => a[0] - b[0]).map(([semana, kg]) => ({ semana, kg }));
}

// Data (AAAA-MM-DD) do último lançamento de ração de um viveiro, pela data.
function _ultimaRacaoData(viveiro) {
  const ultima = (viveiro?.racoes || []).reduce((atual, r) =>
    r.data && (!atual || r.data > atual.data) ? r : atual, null);
  return ultima?.data || null;
}

// Primeiro dia AINDA EM ABERTO para lançar ração num viveiro: o dia seguinte ao
// último lançamento ou, quando o ciclo ainda não tem ração nenhuma, o próprio dia
// do povoamento — que é o primeiro dia que a trava de data libera. Fonte única do
// destino da etiqueta: o texto e o toque leem daqui. Função pura -> tem teste.
function _proximoDiaRacao(viveiro) {
  const ultima = _ultimaRacaoData(viveiro);
  if (ultima) return _maAddDias(ultima, 1);
  const povo = viveiro && viveiro.dataPovoamento ? String(viveiro.dataPovoamento).slice(0, 10) : "";
  return povo || null;
}

// Quanto se oferta POR DIA DE OFERTA, olhando os últimos 7 dias lançados.
// Dividir pelos 7 dias do calendário estaria errado para quem já folga no
// domingo: a média sairia menor do que o que realmente se dá por dia.
function _simFutRacaoPorDia(viveiro) {
  const rs = [...(viveiro.racoes || [])].sort((a, b) => String(a.data).localeCompare(String(b.data)));
  if (!rs.length) return 0;
  const fim = _parseDataLocal(rs[rs.length - 1].data);
  const ini = new Date(fim.getTime() - 6 * 86400000);
  const janela = rs.filter(r => {
    const d = _parseDataLocal(r.data);
    return d >= ini && d <= fim;
  });
  // Dias DISTINTOS com oferta: dois lançamentos no mesmo dia (transição de
  // ração) são um dia só, senão a média cairia pela metade.
  const dias = new Set(janela.filter(r => Number(r.racao) > 0).map(r => String(r.data).substring(0, 10)));
  const total = janela.reduce((s, r) => s + (Number(r.racao) || 0), 0);
  return dias.size > 0 ? total / dias.size : 0;
}

// Ponte para o script clássico. Sai quando os eventos inline saírem.
Object.assign(globalThis, { _consumoUltimoDia, _consumoAcumuladoCicloAte,
  _consumoEntreBiometrias, _racaoPorSemana, _ultimaRacaoData, _proximoDiaRacao,
  _simFutRacaoPorDia });
})();
