# Núcleo zootécnico — proposta, sem alteração das fórmulas

Referência: app/script.js e app/js/consumo-racao.js após a extração do último dia. Ordem recomendada: uma linha de responsabilidade por PR, começando pelos cálculos sem tela ou escrita.

| Responsabilidade / módulo proposto | Funções atuais e dependências | Complexidade / risco |
|---|---|---|
| Taxa de arraçoamento — taxas.js | _obterTaxa consulta _TABELA_TAXA e interpola por peso. Extrair a tabela e a função juntas, mantendo os limites. | Baixa / médio: a taxa alimenta a estimativa de sobrevivência. |
| Biomassa e sobrevivência inferidas — estimativas.js | _calcularBiomassa usa taxa, consumo positivo, peso e povoamento. Arredonda a quantidade retornada, mas calcula sobrevivência sobre a quantidade não arredondada. | Baixa / médio. |
| Consumo acumulado — consumo-racao.js | _consumoUltimoDia representa oferta diária, não acumulado. _racaoPorSemana agrega por semana; _seriesCiclo calcula racaoAcumAte para cada ponto; salvarEncerramentoCiclo usa a ração do ciclo. Conferir recorte de ciclo e inclusividade da data antes de extrair. | Média / médio. |
| Crescimento — crescimento.js | _crescSemanalSerie usa primeiro e último pesos e intervalo em dias; _crescSemanalCiclo depende de _seriesCiclo. _simFutProjecao converte o crescimento semanal informado em diário dividindo por sete. | Baixa no cálculo de série; média na projeção por depender da última biometria e de hoje. |
| FCA e cenários — conversao.js | _semanaCenario usa sobrevivência escolhida, pesos, rações anterior e do período; também calcula resultado financeiro. _semanaVariacaoFca compara índices. _seriesCiclo reconstrói biomassa e produção com despescas parciais. | Média a alta / alto: denominadores e ausências não são intercambiáveis. |
| Estimativa de produção — projecoes.js | _simFutProjecao estima peso e dias até o alvo; _simFutResultadoHtml calcula produção e FCA por cenário junto da apresentação. Separar entradas de calendário, população e despescas antes de mover aritmética. | Alta / alto. |
| Indicadores de ciclo — indicadores-ciclo.js | salvarEncerramentoCiclo reúne produção parcial + final, FCA, sobrevivência e produtividade por hectare com leitura de formulário e persistência. _seriesCiclo produz séries usadas nos relatórios. | Alta / alto; deixar os adaptadores de tela e gravação onde estão. |

## Comparações a preservar

- FCA de encerramento e simulação repetem a divisão ração/produção; o FCA do período divide diferenças. Em _semanaCenario, ração zero com ganho positivo resulta em zero; _seriesCiclo representa esse intervalo como lacuna (null). Não consolidar os dois contratos.
- Biomassa inferida do consumo usa consumo/taxa; nos cenários, a biomassa parte de sobreviventes × peso/1000. A série do ciclo considera parciais e usa produção real no último ponto. São bases diferentes, não evidência de erro.
- Crescimento observado por intervalo e crescimento diário derivado de uma meta semanal têm origens diferentes. Não substituir um pelo outro.
- Antes de extrair: caracterizar limites da tabela, ausência de peso, duas ofertas no dia, ganho nulo/negativo e ciclo com despesca parcial. Comparar também as saídas do relatório e da simulação com o mesmo histórico. Preservar null, zero, precisão e ordem das operações. Manter chamadas globais, ordem de scripts e precache; testar a troca de worker e a abertura offline em cada PR.
