const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  _consumoAcumuladoCicloAte: acumulado,
  _consumoEntreBiometrias: entre,
  _semanaCobertura: cobertura,
  _racaoPorSemana: porSemana,
  _ultimaRacaoData: ultimaData,
  _proximoDiaRacao: proximoDia,
  _simFutRacaoPorDia: porDiaDeOferta,
} = require("./helpers/carregar-app");

test("entre biometrias: respeita povoamento, dias de corte e cada lançamento em kg", () => {
  const item = (data, racao, tipoRacaoId) => Object.freeze({data, racao, tipoRacaoId});
  const oferta = item("2026-11-28T16:30", "2.125", "engorda");
  const racoes = Object.freeze([item("2026-11-01", 100), item("2026-11-29", 0),
    item("2026-11-26", 1), oferta, item("2026-11-30", 80),
    item("2026-11-27T12:00", 3), item("2026-11-28", 0.5, "inicial"), oferta]);
  const v = {dataPovoamento:"2026-11-26", racoes};
  const {periodo, antes, rsem} = entre(v, "2026-11-27", "2026-11-29");
  assert.equal(antes, 4);
  assert.equal(rsem, 4.75);
  assert.deepEqual(Array.from(periodo), [racoes[1], oferta, racoes[6], oferta]);
  assert.equal(entre({...v,dataPovoamento:"2026-11-29"}, "2026-11-27", "2026-11-29").rsem, 0);
});

test("histórico parcial: zero registrado, falta de registro e domingo de folga são distintos", () => {
  const v = {dataPovoamento:"2026-11-01", racoes:[{data:"2026-11-27",racao:0}]};
  const r = entre(v,"2026-11-26","2026-11-29");
  assert.equal(r.rsem,0);
  const c = cobertura(r.periodo,"2026-11-26","2026-11-29",false);
  assert.equal(c.completo,false);
  assert.deepEqual(Array.from(c.faltantes),["2026-11-28"]);
  assert.deepEqual(Array.from(c.folgas),["2026-11-29"]);
  assert.equal(cobertura([], "2026-11-28","2026-11-29",true).completo,false);
  const vazio = entre({dataPovoamento:"2026-11-26"},"2026-11-26","2026-11-29");
  assert.deepEqual([vazio.antes,vazio.rsem,vazio.periodo.length],[0,0,0]);
});

test("acumulado da série usa só a lista do ciclo e o limite inclusivo da data integral", () => {
  const a = [{data:"2026-11-26",racao:1.125},{data:"2026-11-27",racao:2},
    {data:"2026-11-27",racao:2},{data:"2026-11-27T20:00",racao:4}];
  const b = [{data:"2026-11-26",racao:50}];
  assert.equal(acumulado(a,"2026-11-27"),5.125);
  assert.equal(acumulado(a,"2026-11-28"),9.125);
  assert.equal(acumulado(b,"2026-11-27"),50);
  assert.equal(acumulado([],"2026-11-27"),0);
  assert.equal(acumulado(a,"2026-11-25"),0);
});

test("as somas da série e do período conservam suas coerções históricas distintas", () => {
  const racoes = [{data:"2026-11-27",racao:"2.5"}];
  assert.equal(acumulado(racoes,"2026-11-27"),"02.5");
  assert.equal(entre({dataPovoamento:"2026-11-26",racoes},"2026-11-26","2026-11-27").rsem,2.5);
});

/*
 * CARACTERIZAÇÃO DAS QUATRO JANELAS DE CONSUMO
 *
 * Fase 3.4.2. Estes testes registram o que o código faz HOJE, depois de as
 * funções saírem do script.js para app/js/consumo-racao.js. Nenhuma fórmula
 * foi alterada: o corpo movido é o mesmo, linha por linha.
 *
 * Onde o comportamento atual surpreende — e surpreende em três lugares — o
 * nome do caso diz "hoje" e o comentário explica. Corrigir aqui dentro
 * anularia o motivo destes testes existirem, que é provar que a extração não
 * mudou número nenhum de cliente.
 */

const congelar = (lista) => Object.freeze(lista.map(Object.freeze));

/* O módulo roda dentro de um vm: os arrays que ele devolve têm o Array DAQUELE
   realm, e deepStrictEqual compara protótipo. Sem isto a comparação falha com
   "same structure but are not reference-equal", que parece defeito do app e é
   do teste. Atravessar por JSON traz tudo para este realm. */
const plano = (x) => JSON.parse(JSON.stringify(x));

/* ─── ACUMULADO ─────────────────────────────────────────────────────────── */

test("acumulado: soma tudo até a data, inclusive", () => {
  const r = congelar([
    { data: "2026-03-01", racao: 10 },
    { data: "2026-03-05", racao: 5 },
    { data: "2026-03-10", racao: 2 },
  ]);
  assert.equal(acumulado(r, "2026-02-28"), 0, "antes do primeiro lançamento");
  assert.equal(acumulado(r, "2026-03-01"), 10, "o próprio dia entra");
  assert.equal(acumulado(r, "2026-03-05"), 15);
  assert.equal(acumulado(r, "2026-03-31"), 17, "depois do último");
});

test("acumulado: lista vazia dá zero; lista ausente HOJE levanta erro", () => {
  assert.equal(acumulado([], "2026-03-01"), 0);
  /* A função nasceu como closure dentro de _seriesCiclo, onde racoesSorted é
     sempre um array. Por isso não há guarda `|| []`, e chamar com null ou
     undefined levanta TypeError. Mantido fiel ao original: acrescentar a
     guarda seria mudar o contrato de quem chama, não corrigir defeito.
     Registrado para quem for mover a função de lugar. */
  // O erro nasce dentro do vm: o TypeError é o DAQUELE realm, e comparar
  // construtor falha. Compara-se a mensagem, que atravessa.
  for (const ausente of [null, undefined]) {
    assert.throws(() => acumulado(ausente, "2026-03-01"), /reading 'filter'/);
  }
});

test("acumulado: lançamentos duplicados no mesmo dia somam os dois", () => {
  // Transição de ração inicial para engorda: dois lançamentos, mesma data.
  const r = congelar([
    { data: "2026-03-05", racao: 4 },
    { data: "2026-03-05", racao: 6 },
  ]);
  assert.equal(acumulado(r, "2026-03-05"), 10);
});

test("acumulado: dias sem alimentação não atrapalham — só não somam", () => {
  const r = congelar([
    { data: "2026-03-01", racao: 10 },
    { data: "2026-03-02", racao: 0 },
    { data: "2026-03-03", racao: 0 },
    { data: "2026-03-04", racao: 8 },
  ]);
  assert.equal(acumulado(r, "2026-03-03"), 10, "dois dias de folga mantêm o acumulado");
  assert.equal(acumulado(r, "2026-03-04"), 18);
});

test("acumulado: a ordem da lista não importa", () => {
  const fora = congelar([
    { data: "2026-03-10", racao: 2 },
    { data: "2026-03-01", racao: 10 },
    { data: "2026-03-05", racao: 5 },
  ]);
  assert.equal(acumulado(fora, "2026-03-05"), 15);
});

test("acumulado: HOJE a data é comparada como TEXTO, e isso tem efeito", () => {
  /* O corpo original (closure dentro de _seriesCiclo) faz `r.data <= ate`
     direto, sem recortar os 10 primeiros caracteres. Com hora no registro,
     "2026-03-05T18:00" é MAIOR que "2026-03-05" e fica de fora do acumulado
     daquele dia — mas entra no do dia seguinte.

     Não é descuido inofensivo: é o contrato do FCA acumulado no relatório de
     ciclo. Mudar para substring(0,10) mudaria número em tela de cliente, e
     por isso não foi mudado aqui. Fica registrado. */
  const r = congelar([
    { data: "2026-03-05", racao: 4 },
    { data: "2026-03-05T18:00", racao: 6 },
  ]);
  assert.equal(acumulado(r, "2026-03-05"), 4, "ATUAL: o lançamento com hora não entra no próprio dia");
  assert.equal(acumulado(r, "2026-03-06"), 10, "e entra no dia seguinte");
});

test("acumulado: HOJE soma r.racao sem converter, então texto concatena", () => {
  /* `reduce((s, r) => s + r.racao, 0)`, sem Number(). Se a ração vier como
     texto — o que o app não grava, mas um dado antigo pode ter —, o "+" vira
     concatenação a partir do primeiro item. Registrado, não corrigido: a
     correção pertence a quem decidir mexer no contrato de _seriesCiclo. */
  const r = congelar([{ data: "2026-03-01", racao: "10" }, { data: "2026-03-02", racao: 5 }]);
  assert.equal(acumulado(r, "2026-03-02"), "0105",
    "ATUAL: com ração em texto o acumulado concatena em vez de somar");
});

/* ─── SEMANAL ───────────────────────────────────────────────────────────── */

test("semanal: agrupa por semana de cultivo, contando o povoamento como dia 1", () => {
  const v = {
    dataPovoamento: "2026-03-01",
    racoes: congelar([
      { data: "2026-03-01", racao: 1 },   // dia 1  -> semana 1
      { data: "2026-03-07", racao: 2 },   // dia 7  -> semana 1
      { data: "2026-03-08", racao: 4 },   // dia 8  -> semana 2
      { data: "2026-03-14", racao: 8 },   // dia 14 -> semana 2
      { data: "2026-03-15", racao: 16 },  // dia 15 -> semana 3
    ]),
  };
  assert.deepEqual(plano(porSemana(v)), [
    { semana: 1, kg: 3 }, { semana: 2, kg: 12 }, { semana: 3, kg: 16 },
  ]);
});

test("semanal: sem povoamento não há semana de cultivo", () => {
  assert.deepEqual(plano(porSemana({ racoes: [{ data: "2026-03-01", racao: 5 }] })), []);
  assert.deepEqual(plano(porSemana({})), []);
  assert.deepEqual(plano(porSemana(null)), []);
});

test("semanal: sem registro devolve lista vazia", () => {
  assert.deepEqual(plano(porSemana({ dataPovoamento: "2026-03-01", racoes: [] })), []);
  assert.deepEqual(plano(porSemana({ dataPovoamento: "2026-03-01" })), []);
});

test("semanal: lançamento anterior ao povoamento é descartado", () => {
  const v = {
    dataPovoamento: "2026-03-10",
    racoes: congelar([{ data: "2026-03-01", racao: 99 }, { data: "2026-03-10", racao: 5 }]),
  };
  assert.deepEqual(plano(porSemana(v)), [{ semana: 1, kg: 5 }]);
});

test("semanal: a véspera do povoamento cai fora, pelo caminho do zero", () => {
  /* calcularDiasCultivo conta o povoamento como dia 1, então a véspera dá 0 —
     e 0 é falso, descartado pelo `!dia`. O `dia < 1` que vem logo depois cobre
     os negativos. Trocar um pelo outro não muda resultado nenhum: os dois
     guardas se encontram exatamente aqui, e nenhuma entrada cai no meio.
     Registrado porque a redundância parece erro e não é. */
  const v = {
    dataPovoamento: "2026-03-10",
    racoes: congelar([{ data: "2026-03-09", racao: 99 }, { data: "2026-03-10", racao: 5 }]),
  };
  assert.deepEqual(plano(porSemana(v)), [{ semana: 1, kg: 5 }]);
});

test("semanal: semana incompleta aparece com o que tem", () => {
  const v = {
    dataPovoamento: "2026-03-01",
    racoes: congelar([{ data: "2026-03-01", racao: 1 }, { data: "2026-03-16", racao: 3 }]),
  };
  // A semana 2 não existe na saída: o gráfico não inventa semana vazia.
  assert.deepEqual(plano(porSemana(v)), [{ semana: 1, kg: 1 }, { semana: 3, kg: 3 }]);
});

test("semanal: ração inválida entra como zero, sem derrubar a semana", () => {
  const v = {
    dataPovoamento: "2026-03-01",
    racoes: congelar([{ data: "2026-03-02", racao: "abc" }, { data: "2026-03-02", racao: 5 }]),
  };
  assert.deepEqual(plano(porSemana(v)), [{ semana: 1, kg: 5 }]);
});

/* ─── ÚLTIMO DIA LANÇADO E PRÓXIMO DIA EM ABERTO ───────────────────────── */

test("última data: pega a maior, não a última da lista", () => {
  const v = { racoes: congelar([
    { data: "2026-03-10", racao: 1 }, { data: "2026-03-20", racao: 2 }, { data: "2026-03-15", racao: 3 },
  ]) };
  assert.equal(ultimaData(v), "2026-03-20");
});

test("última data: conta o lançamento mesmo com ração zero", () => {
  // Dia de folga lançado com 0 kg é um dia JÁ registrado: o próximo dia em
  // aberto tem de ser o seguinte, senão o produtor cairia em data duplicada.
  const v = { racoes: congelar([{ data: "2026-03-10", racao: 5 }, { data: "2026-03-11", racao: 0 }]) };
  assert.equal(ultimaData(v), "2026-03-11");
});

test("última data: sem registro, sem data", () => {
  for (const v of [null, undefined, {}, { racoes: [] }]) assert.equal(ultimaData(v), null);
});

test("próximo dia: o dia seguinte ao último lançamento", () => {
  assert.equal(proximoDia({ racoes: [{ data: "2026-03-10", racao: 5 }] }), "2026-03-11");
  assert.equal(proximoDia({ racoes: [{ data: "2026-02-28", racao: 5 }] }), "2026-03-01",
    "2026 não é bissexto: fevereiro termina em 28");
});

test("próximo dia: sem ração nenhuma, é o próprio povoamento", () => {
  assert.equal(proximoDia({ dataPovoamento: "2026-03-01", racoes: [] }), "2026-03-01");
  assert.equal(proximoDia({ dataPovoamento: "2026-03-01T00:00:00Z" }), "2026-03-01",
    "corta a hora do povoamento");
});

test("próximo dia: sem ração e sem povoamento, não há destino", () => {
  assert.equal(proximoDia({}), null);
  assert.equal(proximoDia(null), null);
});

/* ─── POR PERÍODO: MÉDIA POR DIA DE OFERTA ─────────────────────────────── */

test("período: divide pelos dias COM oferta, não pelos 7 do calendário", () => {
  // Quem folga no domingo não pode ter a média puxada para baixo.
  const v = { racoes: congelar([
    { data: "2026-03-02", racao: 10 }, { data: "2026-03-03", racao: 10 },
    { data: "2026-03-04", racao: 10 }, { data: "2026-03-05", racao: 10 },
    { data: "2026-03-06", racao: 10 }, { data: "2026-03-07", racao: 10 },
  ]) };
  assert.equal(porDiaDeOferta(v), 10, "6 dias com oferta, 60 kg -> 10");
});

test("período: dois lançamentos no mesmo dia contam como UM dia", () => {
  const v = { racoes: congelar([
    { data: "2026-03-05", racao: 4 }, { data: "2026-03-05", racao: 6 },
  ]) };
  assert.equal(porDiaDeOferta(v), 10, "senão a média cairia pela metade");
});

test("período: a janela são os 7 dias que terminam no último lançamento", () => {
  const v = { racoes: congelar([
    { data: "2026-03-01", racao: 100 },   // fora da janela
    { data: "2026-03-10", racao: 10 },    // fim - 6 dias = 2026-03-04
    { data: "2026-03-11", racao: 20 },
  ]) };
  assert.equal(porDiaDeOferta(v), 15, "só 10 e 20 entram: (10+20)/2");
});

test("período: dias de folga lançados com zero não entram no divisor", () => {
  const v = { racoes: congelar([
    { data: "2026-03-05", racao: 12 },
    { data: "2026-03-06", racao: 0 },
    { data: "2026-03-07", racao: 12 },
  ]) };
  assert.equal(porDiaDeOferta(v), 12, "dois dias com oferta, não três");
});

test("período: sem registro nenhum devolve zero", () => {
  assert.equal(porDiaDeOferta({ racoes: [] }), 0);
  assert.equal(porDiaDeOferta({}), 0);
});

test("período: HOJE, só zeros na janela devolvem zero por divisor vazio", () => {
  /* Nenhum dia com oferta > 0 => o Set fica vazio => o retorno é 0 pelo
     `dias.size > 0 ? ... : 0`, e não por divisão por zero. O resultado é o
     mesmo; o caminho, não. Registrado para que uma futura simplificação do
     `if` não troque isto por NaN. */
  const v = { racoes: congelar([{ data: "2026-03-05", racao: 0 }, { data: "2026-03-06", racao: 0 }]) };
  assert.equal(porDiaDeOferta(v), 0);
  assert.ok(!Number.isNaN(porDiaDeOferta(v)));
});

/* ─── AS QUATRO JANELAS NÃO SE SUBSTITUEM ──────────────────────────────── */

test("as quatro janelas dão respostas diferentes para o mesmo histórico", () => {
  /* Guarda contra uma "unificação" futura: no mesmo viveiro, as quatro
     perguntas têm respostas legitimamente diferentes. */
  const racoes = congelar([
    { data: "2026-03-01", racao: 6 },
    { data: "2026-03-02", racao: 0 },
    { data: "2026-03-03", racao: 6 },
    { data: "2026-03-03", racao: 2 },
  ]);
  const v = { dataPovoamento: "2026-03-01", racoes };

  assert.equal(acumulado(racoes, "2026-03-03"), 14, "acumulado: tudo até a data");
  assert.deepEqual(plano(porSemana(v)), [{ semana: 1, kg: 14 }], "semanal: uma semana só");
  assert.equal(porDiaDeOferta(v), 7, "período: 14 kg em 2 dias com oferta");
  assert.equal(ultimaData(v), "2026-03-03", "último dia lançado");
});
