// Projeções de produção: do peso de hoje até a meta, e as semanas de oferta.
// Script clássico, antes de script.js. Usa o calendário de js/datas-locais.js.
(function () {
/* CRESCIMENTO MEDIDO E CRESCIMENTO PROJETADO SÃO COISAS DIFERENTES, e as duas
 * moram aqui lado a lado — por isso o aviso.
 *
 *   _simFutCrescMedido  OLHA PARA TRÁS. Primeira e última biometria, ganho
 *                       dividido pelo intervalo real, base de sete. Devolve
 *                       null quando o ganho não é positivo: é uma sugestão de
 *                       ritmo, e sugerir encolhimento não ajuda ninguém.
 *
 *   _simFutProjecao     OLHA PARA A FRENTE. Recebe gSem — a meta que o
 *                       produtor informou, que PODE ter vindo da medição
 *                       acima ou do dedo dele — e divide por sete para achar
 *                       o ritmo diário. A divisão aqui é conversão de
 *                       intenção, não medição.
 *
 * Não trocar uma pela outra. _crescSemanalSerie, em js/crescimento.js, é a
 * terceira da família: mede o passado a partir da série do ciclo, e aceita
 * ganho negativo, que esta aqui recusa.
 *
 * O PESO DE HOJE é projetado da última biometria: peso + ritmo × dias
 * decorridos. `diasDesdeBio` nunca é negativo — uma biometria com data no
 * futuro não puxa o peso para trás, só não acrescenta nada.
 */
function _simFutCrescMedido(viveiro) {
  const bios = [...(viveiro.biometrias || [])]
    .filter(b => Number(b.gramatura) > 0 && b.data)
    .sort((a, b) => String(a.data).localeCompare(String(b.data)));
  if (bios.length < 2) return null;
  const pri = bios[0], ult = bios[bios.length - 1];
  const dias = Math.round((_parseDataLocal(ult.data) - _parseDataLocal(pri.data)) / 86400000);
  if (!(dias > 0)) return null;
  const gSem = ((Number(ult.gramatura) - Number(pri.gramatura)) / dias) * 7;
  return gSem > 0 ? gSem : null;
}

function _simFutProjecao(viveiro, alvoG, gSem) {
  const bios = [...(viveiro.biometrias || [])]
    .filter(b => Number(b.gramatura) > 0 && b.data)
    .sort((a, b) => String(a.data).localeCompare(String(b.data)));
  if (!bios.length || !(gSem > 0) || !(alvoG > 0)) return null;

  const ultBio = bios[bios.length - 1];
  const gDia = gSem / 7;
  const hoje = _parseDataLocal(_hojeLocal());
  const diasDesdeBio = Math.max(0, Math.round((hoje - _parseDataLocal(ultBio.data)) / 86400000));
  const pesoHoje = Number(ultBio.gramatura) + gDia * diasDesdeBio;

  if (pesoHoje >= alvoG) {
    return { pesoHoje, diasFalta: 0, semanas: 0, dataAlvo: _hojeLocal(), diasDesdeBio, pesoUltBio: Number(ultBio.gramatura), dataUltBio: ultBio.data };
  }
  const diasFalta = Math.ceil((alvoG - pesoHoje) / gDia);
  const dAlvo = new Date(hoje.getTime() + diasFalta * 86400000);
  const dataAlvo = `${dAlvo.getFullYear()}-${String(dAlvo.getMonth() + 1).padStart(2, "0")}-${String(dAlvo.getDate()).padStart(2, "0")}`;
  return {
    pesoHoje, diasFalta, semanas: Math.ceil(diasFalta / 7), dataAlvo,
    diasDesdeBio, pesoUltBio: Number(ultBio.gramatura), dataUltBio: ultBio.data,
  };
}

/* As semanas de oferta: começam amanhã se hoje já teve ração lançada, e
 * fecham no domingo. Semana que ficaria sem nenhum dia de oferta não entra.
 * A guarda de 60 voltas existe para que uma data-alvo distante não trave a
 * tela num laço. */
function _simFutInicioOferta(viveiro) {
  const hojeStr = _hojeLocal();
  const jaLancou = (viveiro.racoes || []).some(r =>
    String(r.data).substring(0, 10) === hojeStr && Number(r.racao) > 0);
  const hoje = _parseDataLocal(hojeStr);
  return new Date(hoje.getTime() + (jaLancou ? 86400000 : 0));
}

// Devolve uma entrada por semana do calendário: { dias, de, ate }.
// Semana sem nenhum dia de oferta (ex.: sobra só o domingo com a folga
// ligada) não entra — não faz sentido pedir a ração de uma semana vazia.
function _simFutSemanasOferta(viveiro, dataAlvo, domingo) {
  const out = [];
  const fim = _parseDataLocal(dataAlvo);
  let cursor = _simFutInicioOferta(viveiro);
  if (!fim || cursor > fim) return out;

  let guarda = 0;
  while (cursor <= fim && guarda++ < 60) {
    // A semana fecha no domingo; o resto do período entra na próxima volta.
    const ateDomingo = (7 - cursor.getDay()) % 7;
    let fimSemana = new Date(cursor.getTime() + ateDomingo * 86400000);
    if (fimSemana > fim) fimSemana = fim;

    // de/ate são o primeiro e o último dia COM OFERTA, não as bordas do
    // calendário: com a folga ligada a semana fecha no domingo, mas o rótulo
    // precisa dizer sábado — é o último dia em que a ração vai de fato.
    let dias = 0, primeiro = null, ultimo = null;
    for (let d = new Date(cursor); d <= fimSemana; d = new Date(d.getTime() + 86400000)) {
      if (domingo || d.getDay() !== 0) {
        dias++;
        if (!primeiro) primeiro = new Date(d);
        ultimo = new Date(d);
      }
    }
    if (dias > 0) out.push({ dias, de: primeiro, ate: ultimo });
    cursor = new Date(fimSemana.getTime() + 86400000);
  }
  return out;
}

Object.assign(globalThis, { _simFutCrescMedido, _simFutProjecao,
  _simFutInicioOferta, _simFutSemanasOferta });
})();
