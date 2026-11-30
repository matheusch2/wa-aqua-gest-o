// Calendário local do produtor. Script clássico, carregado antes de script.js.
(function () {
/* MOVIDAS DO script.js NA FASE 3.4.2 (revisão). Corpos idênticos.
 * Saíram de lá para que app/js/consumo-racao.js deixasse de depender de um
 * global que só existia depois — _racaoPorSemana e _simFutRacaoPorDia
 * chamavam estas duas. Agora o módulo de consumo carrega depois deste e
 * encontra tudo o que precisa. */

// Converte "AAAA-MM-DD" (ou Date, ou "AAAA-MM-DDTHH:MM") numa data LOCAL à
// meia-noite. Não é igual a _maParse logo acima, e os dois continuam: este
// aceita Date, corta o "T" e tem padrão para mês e dia ausentes; aquele
// supõe texto "AAAA-MM-DD" bem formado. Unificar mudaria o comportamento de
// um dos lados — ver docs/arquitetura.md.
function _parseDataLocal(d) {
  if (d instanceof Date) return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const [ano, mes, dia] = String(d).split("T")[0].split("-").map(Number);
  return new Date(ano, (mes || 1) - 1, dia || 1);
}

function calcularDiasCultivo(dataPovoamento, dataFinal = new Date()) {
  if (!dataPovoamento) return 0;

  const inicio = _parseDataLocal(dataPovoamento);
  const fim = _parseDataLocal(dataFinal);

  const diferenca = fim - inicio;
  const dias = Math.round(diferenca / 86400000) + 1;

  return dias > 0 ? dias : 0;
}

function formatarData(data) {
  if (!data) return "";

  const partes = data.split("-");
  const ano = partes[0];
  const mes = partes[1];
  const dia = partes[2];

  return `${dia}/${mes}/${ano}`;
}

function _maParse(s) {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function _maYmd(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function _maAddDias(s, n) {
  const d = _maParse(s); d.setDate(d.getDate() + n); return _maYmd(d);
}

/* MOVIDAS DO script.js NA FASE 3.4.4. Corpos idênticos.
 * _hojeLocal é o fim da janela de quase todo cálculo do app (58 chamadas) e
 * _dataLocalISO é de quem ela depende. Vieram para cá para que o módulo de
 * projeções, na fase seguinte, não precise alcançar o script principal. */
function _dataLocalISO(d) {
  const dt = (d instanceof Date) ? d : new Date(d);
  if (isNaN(dt.getTime())) return "";
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
}

// "Hoje" na data local — padrão dos formulários e fim das janelas de cálculo.
function _hojeLocal() {
  return _dataLocalISO(new Date());
}

Object.assign(globalThis, { formatarData, _maParse, _maYmd, _maAddDias,
  _parseDataLocal, calcularDiasCultivo, _dataLocalISO, _hojeLocal });
})();
