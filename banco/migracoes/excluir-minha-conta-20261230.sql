-- ESTADO: APLICADA em produção em 30/12/2026, migração excluir_minha_conta. Não reaplicar.
-- Conferido depois: função existe, SECURITY DEFINER, search_path vazio, EXECUTE
-- só para authenticated e service_role (anon não); recusas sem sessão,
-- confirmação errada e usuário inexistente respondem como no ensaio.
--
-- O BOTÃO "EXCLUIR MINHA CONTA" NÃO FUNCIONAVA
--
-- A tela de Configurações (app/script.js, excluirMinhaConta) chamava a Edge
-- Function "excluir-conta". Essa função nunca existiu no Supabase: em
-- 30/12/2026 as funções no ar eram assinar-pix, whatsapp-webhook,
-- criar-assinatura, asaas-webhook, asaas-diagnostico, admin-clientes- e
-- assinar-cartao. A chamada voltava erro e o cliente via "Não foi possível
-- excluir a conta". O único caminho de exclusão era admin_excluir_cliente,
-- que só o administrador pode usar.
--
-- Esta migração cria a RPC excluir_minha_conta: o próprio usuário apaga a
-- PRÓPRIA conta, e só ela. Não recebe id de ninguém — o titular é sempre
-- auth.uid(). As recusas copiam as de admin_excluir_cliente:
--
--   * sem sessão, sem a palavra EXCLUIR, ou conta de administrador: recusa;
--   * conta com bloqueio administrativo: recusa. O bloqueio deixa a conta
--     somente leitura, e quem tira isso é o dono do sistema, não o cliente.
--     (Os gatilhos de bloqueio recusariam de qualquer jeito; aqui a recusa
--     vem antes e com mensagem clara.);
--   * assinatura vinculada no Asaas, checkout aberto, Pix pendente ou
--     período pago ainda valendo: recusa. Apagar nesses casos deixaria
--     cobrança rodando no Asaas sem conta do lado de cá, ou sumiria com o
--     registro de um pagamento recente;
--   * arquivos no Storage: recusa.
--
-- Tudo roda numa transação só: qualquer falha, inclusive no último DELETE,
-- desfaz tudo. Não usa wa_bloqueio_interno.exclusoes: essa autorização é do
-- administrador, e conta bloqueada já foi recusada acima.
--
-- Reversão: banco/reversoes/excluir-minha-conta-20261230.sql
-- Ensaio: test/postgres/validar-excluir-minha-conta.sh

BEGIN;

CREATE OR REPLACE FUNCTION public.excluir_minha_conta(p_confirmacao text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare v_uid uuid := auth.uid();
begin
if v_uid is null then raise exception 'NAO_AUTENTICADO' using errcode = '42501'; end if;
if upper(trim(coalesce(p_confirmacao, ''))) <> 'EXCLUIR' then
  raise exception 'CONFIRMACAO_INVALIDA: digite EXCLUIR para confirmar.';
end if;
if exists(select 1 from public.perfis where user_id = v_uid and role = 'admin') then
  raise exception 'CONTA_ADMIN: contas administrativas não podem ser excluídas por aqui.';
end if;

-- Trava o usuário e a assinatura antes de conferir, para um bloqueio ou um
-- pagamento que chegue no meio não passar entre a conferência e o DELETE.
perform 1 from auth.users where id = v_uid for update;
if not found then raise exception 'CONTA_INEXISTENTE'; end if;
perform 1 from public.assinaturas where user_id = v_uid for update;

if exists(select 1 from public.assinaturas where user_id = v_uid and bloqueio_admin_em is not null) then
  raise exception 'CONTA_BLOQUEADA: esta conta está bloqueada. Fale com o suporte para excluir.';
end if;
if exists(select 1 from public.assinaturas where user_id = v_uid and (asaas_subscription_id is not null or (asaas_checkout_id is not null and (checkout_expira_em is null or checkout_expira_em > now()))))
   or exists(select 1 from public.cobrancas_pix where user_id = v_uid and (status = 'pendente' or validade_ate >= current_date))
   or exists(select 1 from public.periodos_cartao where user_id = v_uid and validade >= current_date) then
  raise exception 'COBRANCA_EM_ABERTO: há pagamento em andamento ou período pago valendo. Fale com o suporte para excluir.';
end if;
if exists(select 1 from storage.objects where owner_id = v_uid::text or owner = v_uid) then
  raise exception 'ARQUIVOS: há arquivos nesta conta. Fale com o suporte para excluir.';
end if;

-- Mesma limpeza de admin_excluir_cliente, na mesma ordem. As tabelas com
-- ON DELETE CASCADE (assinaturas, perfis, contatos, acessos, produtos,
-- custos, tipos_racao, whatsapp_vinculos) saem junto com auth.users.
delete from public.viveiro_gratuito_escolha where user_id = v_uid;
delete from public.custos where user_id = v_uid;
delete from public.racoes where user_id = v_uid;
delete from public.biometrias where user_id = v_uid;
delete from public.despescas where user_id = v_uid;
delete from public.ciclos where user_id = v_uid;
delete from public.viveiros where user_id = v_uid;
delete from public.boletos where user_id = v_uid;
delete from public.custos_fixos where user_id = v_uid;
delete from public.periodos_cartao where user_id = v_uid;
delete from public.cobrancas_pix where user_id = v_uid;
delete from public.admin_historico where alvo_user_id = v_uid;
delete from auth.users where id = v_uid;
if not found then raise exception 'Exclusão não concluída'; end if;
end $function$;

COMMENT ON FUNCTION public.excluir_minha_conta(text) IS
  'O usuário logado apaga a própria conta e todos os dados. Recusa admin, conta bloqueada, cobrança em aberto e arquivos no Storage.';

REVOKE EXECUTE ON FUNCTION public.excluir_minha_conta(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.excluir_minha_conta(text) TO authenticated;

COMMIT;
