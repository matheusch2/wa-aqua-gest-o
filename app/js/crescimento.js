// Crescimento medido entre pesagens. Script clássico, antes de script.js.
(function () {
/* O QUE SE MEDE AQUI É O CRESCIMENTO OBSERVADO, e só ele.
 *
 * _crescSemanalSerie olha a PRIMEIRA e a ÚLTIMA biometria da série e divide o
 * ganho pelo intervalo real em dias, trazendo para uma base de sete. Não é a
 * média das semanas, nem o ganho da última semana: é a inclinação do período
 * inteiro. Quando as pesagens são irregulares — e são —, essa é a conta que
 * não depende do espaçamento.
 *
 * NÃO CONFUNDIR com a divisão por sete de _simFutProjecao, que faz o caminho
 * contrário: pega uma meta semanal INFORMADA pelo produtor e a transforma em
 * ritmo diário para projetar. Uma mede o passado, a outra aplica uma intenção
 * ao futuro. Ver docs/arquitetura.md.
 *
 * _semanaBiometrias escolhe o PAR de pesagens entre as quais a conta é feita.
 * Está aqui, e não na tela, porque é a seleção que define o intervalo — e a
 * mesma seleção alimenta o FCA do período, que sai na fase seguinte.
 */
function _crescSemanalSerie(s) {
  const n = ((s && s.peso) || []).length;
  if (n < 2) return null;
  const dDias = s.dias[n - 1] - s.dias[0];
  if (!(dDias > 0)) return null;
  return (s.peso[n - 1] - s.peso[0]) / dDias * 7;
}

function _semanaBiometrias(bios, inicio, fim) {
  if(!inicio || !fim || inicio>=fim) return null;
  const b1=bios.find(b=>String(b.data).slice(0,10)===inicio);
  const b2=bios.find(b=>String(b.data).slice(0,10)===fim);
  return b1&&b2 ? [b1,b2] : null;
}

Object.assign(globalThis, { _crescSemanalSerie, _semanaBiometrias });
})();
