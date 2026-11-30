// Custos de produção: as contas que não dependem do estado do aplicativo.
// Script clássico, antes de script.js.
(function () {
/* O QUE ESTÁ AQUI, E O QUE FICOU NO SCRIPT
 *
 * Vieram as funções que respondem a partir dos argumentos: o recorte dos
 * custos manuais de um ciclo, as regras de vigência e rótulo do custo fixo,
 * o rateio em partes iguais e a normalização de nomes digitados à mão.
 *
 * NÃO veio a cadeia de RATEIO do custo fixo (_custoFixoRateado e abaixo).
 * Ela lê duas variáveis de ESTADO do aplicativo — `custosFixos` e `viveiros`
 * — e não apenas chama funções. Um módulo que lê estado global passa a
 * depender do ciclo de vida do app, que é diferente de depender de outro
 * módulo. Ver docs/arquitetura.md.
 *
 * TRÊS CRITÉRIOS QUE PARECEM DETALHE E SÃO REGRA:
 *
 *   1. _custosManuaisDoCiclo casa pelo cicloId quando AMBOS os lados têm;
 *      só cai na janela de datas para lançamento legado, sem id. Trocar a
 *      ordem faria custo de ciclo antigo aparecer no novo.
 *   2. _custoFixoValeNaData trata "sem data de fim" e "ativo === false" como
 *      casos distintos: o segundo é legado de antes do campo de vigência.
 *   3. _ratearIgual e _custoRacaoEstimado devolvem NULL, não zero, quando
 *      não há o que ratear ou estimar. Zero diria "custou nada".
 *
 * Nada aqui arredonda: o valor sai cru e quem formata é a tela.
 */
// Custos MANUAIS (reais) que pertencem a um ciclo. Casam pelo ciclo_id quando
// ambos têm; senão (legados sem ciclo_id, criados antes do backfill) usam a
// janela de datas [ini, fim]. Corrige a regressão em que o backfill deu ciclo_id
// ao viveiro mas os custos antigos ficaram null e sumiam do filtro exato.
function _custosManuaisDoCiclo(custos, cicloId, iniYmd, fimYmd) {
  const dentroJanela = (c) => (!iniYmd || !fimYmd) ? true : (c.data >= iniYmd && c.data <= fimYmd);
  return (custos || []).filter(c => {
    if (cicloId && c.cicloId) return c.cicloId === cicloId; // ambos têm id casa exato
    return dentroJanela(c);                                  // legado/sem id janela de datas
  });
}

function _custoFixoValeNaData(c, ymd) {
  if (c.dataInicio && ymd && c.dataInicio > ymd) return false; // ainda não começou
  if (c.dataFim && ymd && ymd > c.dataFim) return false;       // já encerrou
  if (!c.dataFim && c.ativo === false) return false;           // legado sem data de fim
  return true;
}

function _custoFixoCatLabel(cat) {
  return ({ mao_de_obra: "Mão de obra", energia: "Energia", aluguel: "Aluguel", agua: "Água", manutencao: "Manutenção", outro: "Outro" })[cat] || "Outro";
}

function _ehCustoRacao(c) {
  return !!(c && (c.derivado || (c.categoria === "Ração" && c.nomeProduto === "Ração")));
}

function _ratearIgual(valorTotal, n) {
  return (valorTotal > 0 && n > 0) ? valorTotal / n : null;
}

function _custoRacaoEstimado(consumoKg, custoPorKg) {
  return (consumoKg > 0 && custoPorKg > 0) ? consumoKg * custoPorKg : null;
}

function _semAcento(s) {
  return String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "");
}

function _normNomeCusto(s) {
  return _semAcento(s).toLowerCase().replace(/\s+/g, " ").trim();
}

function _melhorRotulo(atual, novo) {
  const temAcento = (x) => String(x) !== _semAcento(x);
  if (!atual) return novo;
  if (temAcento(novo) && !temAcento(atual)) return novo;
  return atual;
}

Object.assign(globalThis, { _custosManuaisDoCiclo, _custoFixoValeNaData, _custoFixoCatLabel, _ehCustoRacao, _ratearIgual, _custoRacaoEstimado, _semAcento, _normNomeCusto, _melhorRotulo });
})();
