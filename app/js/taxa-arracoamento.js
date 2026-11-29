(function () {
// ── Tabela de taxas de alimentação WA Aqua ──────────────────────────────────
// Curva contínua e suave (v2), calibrada pela referência comercial (Jory 1995) —
// âncora em 6 g = 5,10 %. A versão anterior tinha dois degraus artificiais
// (14→15 g e, sobretudo, 20→21 g) que faziam a sobrevivência estimada "pular"
// de ~63 % para ~79 % quando o camarão crescia 1 g. A queda agora é gradual do
// início ao fim e no topo continua caindo em vez de travar em 1,30 %.
const _TABELA_TAXA = [
  {peso:1,taxa:8.00},{peso:2,taxa:7.30},{peso:3,taxa:6.60},{peso:4,taxa:6.00},
  {peso:5,taxa:5.50},{peso:6,taxa:5.10},{peso:7,taxa:4.70},{peso:8,taxa:4.30},
  {peso:9,taxa:3.95},{peso:10,taxa:3.65},{peso:11,taxa:3.38},{peso:12,taxa:3.15},
  {peso:13,taxa:2.98},{peso:14,taxa:2.83},{peso:15,taxa:2.70},{peso:16,taxa:2.58},
  {peso:17,taxa:2.47},{peso:18,taxa:2.37},{peso:19,taxa:2.27},{peso:20,taxa:2.18},
  {peso:21,taxa:2.09},{peso:22,taxa:2.00},{peso:23,taxa:1.92},{peso:24,taxa:1.84},
  {peso:25,taxa:1.77},{peso:26,taxa:1.70},{peso:27,taxa:1.63},{peso:28,taxa:1.57},
  {peso:29,taxa:1.51},{peso:30,taxa:1.45},
];
function _obterTaxa(peso) {
  if (peso < 1) return null;
  // Acima de 30 g usa a taxa do maior peso da tabela (não trava a estimativa).
  if (peso >= 30) return _TABELA_TAXA[_TABELA_TAXA.length - 1].taxa;
  for (const item of _TABELA_TAXA) { if (peso === item.peso) return item.taxa; }
  for (let i = 0; i < _TABELA_TAXA.length - 1; i++) {
    const a = _TABELA_TAXA[i], b = _TABELA_TAXA[i + 1];
    if (peso > a.peso && peso < b.peso)
      return a.taxa + (b.taxa - a.taxa) * (peso - a.peso) / (b.peso - a.peso);
  }
  return null;
}
Object.assign(globalThis, { _obterTaxa });
})();
