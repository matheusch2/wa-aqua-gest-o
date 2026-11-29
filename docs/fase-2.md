# Retomada da refatoração — 29/11/2026

Ponto de retorno: `backup/pre-sync-seguranca-20261129` (73c189d). Base publicada: 8d4583d. Esta sincronização não extrai funções nem altera fórmulas. A migração, a reversão e os ensaios da quota usam a versão definitiva; o bloqueio, suas RPCs, o painel e a Edge Function acompanham o PR #8.

## Estrutura de execução

- `app/index.html` carrega `app/js/numeros-br.js` antes de `app/script.js`; handlers HTML continuam resolvendo nomes globais.
- `sw.js` na raiz controla o cache; `ch2/` contém o painel administrativo e `supabase/functions/` os serviços. Não mover URLs nem mudar o escopo do PWA.
- `banco/{migracoes,reversoes,diagnosticos,historico}/` separa SQL vigente, reversões específicas, inspeções e material superado. Não executar SQL para sincronizar branches.
- `test/` contém a suíte Node/Chromium. `test/postgres/` usa clusters temporários independentes para quota/concorrência e bloqueio/exclusão. O workflow da refatoração roda as duas rotinas com PostgreSQL 17.6, sem rede ou credenciais.

## Próximas extrações (um grupo por PR)

| Ordem | Funções atuais | Dependências e prova de equivalência |
|---|---|---|
| 1. Apresentação numérica | formatarNumeroBR, fmtG, _fmtHa | Somente argumentos, Number e locale pt-BR. Comparar saídas literais, casas decimais, zero e o marcador de área ausente. Não incluir campos de formulário nem conversão monetária. |
| 2. Datas locais | formatarData, _maParse, _maYmd, _maAddDias | _maAddDias chama as duas anteriores. Preservar datas locais, retorno vazio e viradas de mês/ano; testar em UTC e America/Fortaleza. Não incorporar validade comercial nem converter para UTC. |
| 3. Agregação de ração | _consumoUltimoDia | Só lê a lista recebida. Cobrir lista vazia, dia sem oferta e dois lançamentos no último dia; conferir biomassa exibida sem mover a fórmula. |

Antes de cada extração, levantar chamadas em HTML, template strings, scripts e contextos VM; fixar casos de caracterização. Manter nomes, assinaturas e a ordem de inicialização. Registrar o novo script clássico antes do consumidor no HTML e nos carregadores de testes. Deixar permissões, pagamentos, rateios, quota e eventos de tela para revisão própria.

Trocar a versão do script alterado e o nome do cache, incluir cada novo arquivo em ESSENCIAIS e manter rede primeiro. Validar em Chromium: abrir online, esperar o worker controlar a página, recarregar offline e verificar as funções e os handlers; depois atualizar de cache anterior com rede e repetir offline. Não misturar conversão para módulos ES com remoção de eventos inline. Se a extração falhar, reverter o pequeno commit e atribuir uma versão nova ao cache.
