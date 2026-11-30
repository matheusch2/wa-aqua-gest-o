// Conversão alimentar: o cenário da tela de semana e a variação do índice.
// Script clássico, antes de script.js. Não depende de nenhum outro módulo.
(function () {
/* O FCA NÃO É UMA CONTA SÓ. São oito divisões no app, em seis lugares, com
 * denominadores diferentes — ver docs/arquitetura.md. Este arquivo leva as
 * TRÊS que moram em _semanaCenario, e as leva JUNTAS, dentro da mesma
 * função, exatamente como estavam:
 *
 *   anterior  racaoAntes / b1                  índice até a pesagem anterior
 *   atual     (racaoAntes + racaoPeriodo) / b2 índice acumulado até agora
 *   semanal   racaoPeriodo / ganho             índice DO PERÍODO — divide pelo
 *                                              GANHO de biomassa, não pela
 *                                              biomassa
 *
 * A terceira é a que mais se confunde com as outras duas, e é a que responde
 * "quanto de ração custou cada quilo a mais neste período".
 *
 * As outras cinco divisões ficaram onde estavam, presas ao contexto que as
 * sustenta: o FCA travado na última biometria e o de biomassa produzida, em
 * abrirViveiro; os dois de _seriesCiclo; e o da simulação. Não foram
 * unificadas, e não devem ser.
 *
 * TRÊS AUSÊNCIAS QUE SÃO TRÊS COISAS DIFERENTES, e por isso não viram zero:
 *   b1 <= 0  -> anterior é null (não havia biomassa para comparar)
 *   b2 <= 0  -> atual é null
 *   ganho <= 0 -> semanal é null (ração sem ganho não tem índice, e zero
 *                 diria que converteu de graça)
 */
function _semanaCenario(n, sobrevivencia, p1, p2, racaoAntes, racaoPeriodo, preco1, preco2, custo) {
  const vivos = n * sobrevivencia / 100;
  const b1 = vivos * p1 / 1000, b2 = vivos * p2 / 1000;
  const ganho = b2 - b1;
  const anterior = b1 > 0 ? racaoAntes / b1 : null;
  const atual = b2 > 0 ? (racaoAntes + racaoPeriodo) / b2 : null;
  return { b1, b2, ganho, anterior, atual,
    semanal: ganho > 0 ? racaoPeriodo / ganho : null,
    resultado: preco1 !== null && preco2 !== null && custo !== null ? b2 * preco2 - b1 * preco1 - custo : null };
}

/* Variação percentual entre dois índices. Exige o anterior POSITIVO — sem
 * base não há variação — e o atual FINITO, que descarta null, NaN e Infinity
 * vindos das ausências acima. */
function _semanaVariacaoFca(anterior, atual) {
  return anterior>0 && Number.isFinite(atual) ? (atual/anterior-1)*100 : null;
}

Object.assign(globalThis, { _semanaCenario, _semanaVariacaoFca });
})();
