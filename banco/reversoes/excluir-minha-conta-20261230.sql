-- Desfaz banco/migracoes/excluir-minha-conta-20261230.sql.
-- Depois disso o botão "Excluir minha conta" volta a falhar; publique junto
-- uma versão do app que não chame excluir_minha_conta.
BEGIN;
DROP FUNCTION IF EXISTS public.excluir_minha_conta(text);
COMMIT;
