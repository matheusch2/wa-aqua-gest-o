// Biomassa, população e sobrevivência estimadas pelo consumo.
// Script clássico, carregado DEPOIS de js/taxa-arracoamento.js (usa _obterTaxa)
// e antes de script.js.
(function () {
/* UMA DAS TRÊS MANEIRAS DE ESTIMAR BIOMASSA NO APP, e a única que mora aqui.
 *
 *   inferida do consumo   consumoKg / (taxa/100)          esta função
 *   em pé, por população  restante * gramatura / 1000     _seriesCiclo
 *   por cenário           sobreviventes * peso / 1000     _semanaCenario
 *
 * A primeira parte do que o animal comeu; as outras partem de quantos animais
 * se supõe existir. Não são versões da mesma conta — ver docs/arquitetura.md.
 *
 * DUAS ASSIMETRIAS QUE SÃO CONTRATO, não descuido:
 *
 *   1. `quantidade` sai ARREDONDADA, mas `sobrevivencia` é calculada sobre a
 *      quantidade NÃO arredondada. Consolidar as duas mudaria o percentual
 *      que aparece na tela.
 *   2. Não há guarda para população zero, nula ou negativa. A divisão devolve
 *      Infinity, -Infinity ou NaN, e quem chama é que decide o que mostrar.
 *      Os cinco chamadores já filtram antes; o guarda não foi trazido para
 *      dentro porque isso mudaria o que cada um recebe.
 *
 * Devolve null quando não dá para estimar: sem taxa (peso fora da curva) ou
 * sem consumo positivo.
 */
function _calcularBiomassa(populacao, consumoKg, pesoG) {
  const taxa = _obterTaxa(pesoG);
  if (!taxa || !consumoKg || consumoKg <= 0) return null;
  const biomassa   = consumoKg / (taxa / 100);
  const quantidade = biomassa / (pesoG / 1000);
  return { biomassa, quantidade: Math.round(quantidade), sobrevivencia: (quantidade / populacao) * 100 };
}

Object.assign(globalThis, { _calcularBiomassa });
})();
