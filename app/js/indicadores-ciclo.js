// Série de indicadores de um ciclo: peso, crescimento, biomassa, FCA e
// ração acumulada por biometria. Script clássico, antes de script.js.
(function () {
/* O QUE ESTA SÉRIE É, E O QUE ELA NÃO É
 *
 * Um ponto por BIOMETRIA, na ordem das datas. Cada ponto responde "como
 * estava o ciclo naquela pesagem" — não é uma série temporal regular, e os
 * intervalos entre pontos são os que o produtor mediu.
 *
 * DUAS DIVISÕES DE FCA MORAM AQUI, e são diferentes entre si e das três de
 * js/conversao-alimentar.js:
 *
 *   fca[]      racAcum / bm        ração acumulada ÷ biomassa EM PÉ na data
 *   fcaAcum[]  rac / produzido     ração acumulada ÷ produção, que soma o
 *                                  que está na água E o que já saiu
 *
 * A segunda existe porque, depois de uma despesca parcial, a biomassa em pé
 * cai mas a produção não — e o índice da primeira subiria sem o camarão ter
 * convertido pior.
 *
 * ARREDONDA DENTRO DO ARRAY, de propósito e ao contrário de abrirViveiro,
 * que formata só na saída: `fca`, `biomassa`, `racaoAcum` e `cresc` já saem
 * com toFixed. Quem consumir a série depois recebe o número arredondado, não
 * o cru. Mudar isso mexeria no gráfico e no relatório ao mesmo tempo.
 *
 * O ÚLTIMO PONTO USA A PRODUÇÃO REAL quando o ciclo foi encerrado
 * (`producaoTotal`), não a estimada — é o único ponto da série que não é
 * inferência.
 *
 * Despescas parciais entram pelo peso médio de cada uma: quem saiu estava
 * vivo, e continua contando como produzido.
 */
function _seriesCiclo(ciclo) {
  const bios = [...(ciclo.biometrias || [])].sort((a, b) => a.data.localeCompare(b.data));
  const racoesSorted = [...(ciclo.racoes || [])].sort((a, b) => a.data.localeCompare(b.data));
  const despescasSorted = [...(ciclo.despescas || [])].sort((a, b) => a.data.localeCompare(b.data));
  const popNum = ciclo.totalPovoado ? Number(String(ciclo.totalPovoado).replace(/\./g, "")) : 0;
  const producaoTotal = Number(ciclo.producaoTotal) || 0;
  const diaDe = d => calcularDiasCultivo(ciclo.dataPovoamento, d);
  // Animais já despescados (parciais) até uma data — cada despesca com seu peso médio
  const qtdDespescadaAte = ds => despescasSorted.filter(d => d.data <= ds).reduce((s, d) => {
    const kg = Number(d.quantidadeKg) || 0;
    const peso = Number(d.pesoMedio || d.gramatura || 0);
    return (kg > 0 && peso > 0) ? s + kg / (peso / 1000) : s;
  }, 0);
  const diasArr = bios.map(b => diaDe(b.data));
  const dias = [], peso = [], cresc = [], biomassa = [], fca = [], racaoAcum = [], obs = [], datas = [];
  bios.forEach((b, i) => {
    const racAcum = _consumoAcumuladoCicloAte(racoesSorted, b.data);
    const dia = diasArr[i];
    const restante = Math.max(0, popNum - qtdDespescadaAte(b.data));
    const bm = restante * b.gramatura / 1000; // biomassa em pé estimada na data
    datas.push(formatarData(b.data));
    dias.push(dia);
    peso.push(Number(b.gramatura));
    cresc.push(i > 0 ? Number((b.gramatura - bios[i - 1].gramatura).toFixed(2)) : null);
    biomassa.push(Number(bm.toFixed(1)));
    fca.push(Number((bm > 0 ? racAcum / bm : 0).toFixed(2)));
    racaoAcum.push(Number(racAcum.toFixed(1)));
    // Ganho médio por dia no intervalo entre as duas biometrias. Normaliza o
    // crescimento quando as pesagens não são igualmente espaçadas — e, ao
    // contrário de g/semana, não repete a coluna de crescimento quando as
    // biometrias são semanais.
    if (i === 0) {
      obs.push("—");
    } else {
      const dDias = dia - diasArr[i - 1];
      const dPeso = b.gramatura - bios[i - 1].gramatura;
      obs.push(dDias > 0 ? `${(dPeso / dDias).toFixed(2).replace(".", ",")}` : "—");
    }
  });
  // ── Conversão alimentar ao longo do ciclo ────────────────────────────────
  // Base: a sobrevivência FINAL, aplicada como constante desde o início. Não é
  // possível saber quando os animais morreram, e supor uma mortalidade
  // progressiva seria pior: o "ganho de biomassa" de cada período passaria a
  // embutir a morte inventada pela hipótese, inflando o FCA do fim do ciclo e
  // fazendo parecer que a conversão piorou quando talvez só tenha morrido
  // camarão. Com a sobrevivência fixa, o ganho vem apenas do peso subindo —
  // então o FCA do período mede conversão, que é o que se quer diagnosticar.
  // O último ponto usa a despesca final (dado real), e nele o FCA acumulado
  // cai exatamente sobre o FCA do relatório.
  const sobrFinal = (Number(ciclo.sobrevivencia) || 0) / 100;

  // Biomassa estimada em cada biometria, pela MESMA base do FCA acima
  // (sobrevivência final aplicada como constante): vivos × peso médio.
  // Alimenta o gráfico "Biomassa × Ração consumida".
  const biomassaEst = bios.map(b => {
    if (!(sobrFinal > 0) || !(popNum > 0)) return null;
    const vivos = Math.max(0, popNum * sobrFinal - qtdDespescadaAte(b.data));
    return Number((vivos * (Number(b.gramatura) || 0) / 1000).toFixed(1));
  });

  const fcaDias = [], fcaAcum = [], fcaPeriodo = [];
  if (sobrFinal > 0 && popNum > 0) {
    const pontos = bios.map((b, i) => ({ data: b.data, dia: diasArr[i], peso: Number(b.gramatura) }));
    if (ciclo.dataEncerramento && Number(ciclo.pesoFinal) > 0) {
      pontos.push({ data: ciclo.dataEncerramento, dia: diaDe(ciclo.dataEncerramento), peso: Number(ciclo.pesoFinal), fim: true });
    }
    let antRac = null, antProd = null;
    for (const pt of pontos) {
      const kgDespescado = despescasSorted.filter(d => d.data <= pt.data)
        .reduce((s, d) => s + (Number(d.quantidadeKg) || 0), 0);
      // Vivos = povoado × sobrevivência final, menos os que já saíram nas parciais
      const vivos = Math.max(0, popNum * sobrFinal - qtdDespescadaAte(pt.data));
      // Produzido = o que está na água + o que já saiu (também foi produzido)
      const produzido = pt.fim ? producaoTotal : (vivos * pt.peso / 1000 + kgDespescado);
      const rac = _consumoAcumuladoCicloAte(racoesSorted, pt.data);
      if (produzido <= 0) continue;
      fcaDias.push(pt.dia);
      fcaAcum.push(Number((rac / produzido).toFixed(2)));
      const dRac = antRac === null ? null : rac - antRac;
      const dProd = antProd === null ? null : produzido - antProd;
      // Sem ração no período (ou sem ganho de biomassa) não há conversão a
      // medir: vira lacuna no gráfico, não um zero que pareceria um tombo.
      fcaPeriodo.push((dProd > 0 && dRac > 0) ? Number((dRac / dProd).toFixed(2)) : null);
      antRac = rac; antProd = produzido;
    }
  }

  return { bios, dias, peso, cresc, biomassa, biomassaEst, fca, racaoAcum, obs, datas, popNum, producaoTotal,
           fcaDias, fcaAcum, fcaPeriodo };
}

/* Crescimento semanal do ciclo inteiro: a série acima, medida de ponta a
 * ponta por js/crescimento.js. Ficou presa ao script até a fase 3.4.7
 * porque dependia de _seriesCiclo. */
function _crescSemanalCiclo(ciclo) {
  return _crescSemanalSerie(_seriesCiclo(ciclo));
}

/* AS QUATRO CONTAS DO FECHAMENTO DE CICLO.
 *
 * Vieram de dentro de salvarEncerramentoCiclo na fase 3.4.7, linha por
 * linha. A função que encerra continua dona das validações, do payload e da
 * RPC atômica; só a aritmética mudou de lugar.
 *
 * A sobrevivência é o ponto delicado: cada despesca parcial conta com O SEU
 * peso médio, não com o peso final. Uma parcial de 200 kg a 10 g são 20.000
 * animais, e usar o peso final (maior) daria menos — subestimando quem saiu
 * vivo. Despesca sem quilo ou sem peso é descartada, não vira zero no
 * denominador.
 *
 * Os três guardas (`producaoTotal > 0`, `tamanhoNum > 0`, `totalPovoado > 0`)
 * devolvem ZERO, não null: é o que o relatório grava e espera. Sem eles, um
 * viveiro sem tamanho cadastrado gravaria Infinity.
 */
function _indicadoresEncerramento({ despescaParcial, producaoFinal, pesoFinal,
                                    racaoConsumida, despescas, tamanho, totalPovoado }) {
  const producaoTotal = despescaParcial + producaoFinal;
  const fca = producaoTotal > 0 ? racaoConsumida / producaoTotal : 0;

  // Protege contra tamanho/total povoado ausentes (evita Infinity/NaN no relatório)
  const tamanhoNum = parseFloat(tamanho);
  const produtividade = tamanhoNum > 0 ? producaoTotal / tamanhoNum : 0;

  const povoado = parseFloat(String(totalPovoado).replace(/\./g, ""));
  // Sobrevivência correta: cada despesca parcial conta com o SEU peso médio,
  // não com o peso final. (Ex.: parcial 200kg@10g = 20.000 animais.)
  const qtdDespescasParciais = (despescas || []).reduce((total, item) => {
    const kg = Number(item.quantidadeKg) || 0;
    const peso = Number(item.pesoMedio || item.gramatura || 0);
    if (kg <= 0 || peso <= 0) return total;
    return total + kg / (peso / 1000);
  }, 0);
  const qtdDespescaFinal = pesoFinal > 0 ? producaoFinal / (pesoFinal / 1000) : 0;
  const quantidadeFinal = qtdDespescasParciais + qtdDespescaFinal; // total de animais produzidos
  const sobrevivencia = povoado > 0 ? (quantidadeFinal / povoado) * 100 : 0;

  return { producaoTotal, fca, produtividade, sobrevivencia, quantidadeFinal };
}

Object.assign(globalThis, { _seriesCiclo, _crescSemanalCiclo, _indicadoresEncerramento });
})();
