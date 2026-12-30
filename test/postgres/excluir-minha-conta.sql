-- Banco efêmero: ensaios de public.excluir_minha_conta.
-- Titulares: ...01 (já existe, vai ser bloqueado), ...0a (admin),
-- ...02 (caminho feliz), ...03 (Pix pendente), ...04 (arquivo no Storage),
-- ...05 (dependência sem cascata, para provar que nada fica pela metade).

-- O esqueleto não tem as cascatas que produção tem (conferidas em
-- 30/12/2026); sem elas o ensaio não mostraria o que sai junto com auth.users.
ALTER TABLE public.perfis ADD FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.contatos ADD FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.whatsapp_vinculos ADD FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.tipos_racao ADD FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.custos ADD FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;
ALTER TABLE public.viveiros ADD FOREIGN KEY (user_id) REFERENCES auth.users(id);
ALTER TABLE public.racoes ADD FOREIGN KEY (user_id) REFERENCES auth.users(id);
INSERT INTO auth.users VALUES
 ('00000000-0000-0000-0000-000000000002','dois@example.invalid'),
 ('00000000-0000-0000-0000-000000000003','tres@example.invalid'),
 ('00000000-0000-0000-0000-000000000004','quatro@example.invalid'),
 ('00000000-0000-0000-0000-000000000005','cinco@example.invalid');
INSERT INTO public.assinaturas(user_id,plano,ciclo,status,limite_viveiros,proximo_vencimento)
 SELECT id,'basico','mensal','ativo',5,current_date+30 FROM auth.users
  WHERE email IN ('dois@example.invalid','tres@example.invalid','quatro@example.invalid','cinco@example.invalid');
INSERT INTO public.perfis VALUES ('00000000-0000-0000-0000-000000000002','cliente');
INSERT INTO public.viveiros(user_id,ativo,nome) VALUES
 ('00000000-0000-0000-0000-000000000002',true,'d1'),
 ('00000000-0000-0000-0000-000000000005',true,'c1');
INSERT INTO public.viveiro_gratuito_escolha SELECT user_id,id FROM public.viveiros WHERE nome='d1';
INSERT INTO public.racoes SELECT user_id,id FROM public.viveiros WHERE nome='d1';
INSERT INTO public.biometrias SELECT user_id,id FROM public.viveiros WHERE nome='d1';
INSERT INTO public.custos SELECT user_id,id FROM public.viveiros WHERE nome='d1';
INSERT INTO public.whatsapp_vinculos SELECT user_id,id FROM public.viveiros WHERE nome='d1';
INSERT INTO public.contatos SELECT user_id,id FROM public.viveiros WHERE nome='d1';
INSERT INTO public.produtos VALUES ('00000000-0000-0000-0000-000000000002');
INSERT INTO public.boletos VALUES ('00000000-0000-0000-0000-000000000002');
INSERT INTO public.custos_fixos VALUES ('00000000-0000-0000-0000-000000000002');
INSERT INTO public.tipos_racao VALUES ('00000000-0000-0000-0000-000000000002');
INSERT INTO public.cobrancas_pix VALUES
 ('00000000-0000-0000-0000-000000000002','pago',current_date-40),
 ('00000000-0000-0000-0000-000000000003','pendente',current_date+3);
INSERT INTO public.periodos_cartao VALUES ('00000000-0000-0000-0000-000000000002',current_date-10);
INSERT INTO public.admin_historico(admin_id,alvo_user_id,acao) VALUES
 ('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-000000000002','liberar'),
 ('00000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-000000000005','liberar');
INSERT INTO storage.objects VALUES ('00000000-0000-0000-0000-000000000004',NULL);
CREATE TABLE obstaculo(id uuid REFERENCES auth.users);
INSERT INTO obstaculo VALUES ('00000000-0000-0000-0000-000000000005');

-- O ...01 fica sob bloqueio administrativo.
SELECT set_config('wa.uid','00000000-0000-0000-0000-00000000000a',false);
SELECT public.admin_bloquear_cliente('00000000-0000-0000-0000-000000000001','ensaio da exclusão');
SELECT set_config('wa.uid','',false);

-- Quem não está logado (anon) nem chega a executar.
SET ROLE anon;
DO $$ BEGIN
 BEGIN PERFORM public.excluir_minha_conta('EXCLUIR'); RAISE EXCEPTION 'FALHOU: anon executou';
 EXCEPTION WHEN insufficient_privilege THEN
   IF position('permission denied' in SQLERRM)=0 THEN RAISE; END IF; END;
END $$;
RESET ROLE;

SET ROLE authenticated;
DO $$
DECLARE
 procura text;
 casos text[][] := ARRAY[
   -- uid, confirmação, pedaço esperado da mensagem
   ['', 'EXCLUIR', 'NAO_AUTENTICADO'],
   ['00000000-0000-0000-0000-000000000002', 'excluir?', 'CONFIRMACAO_INVALIDA'],
   ['00000000-0000-0000-0000-000000000002', '', 'CONFIRMACAO_INVALIDA'],
   ['00000000-0000-0000-0000-00000000000a', 'EXCLUIR', 'CONTA_ADMIN'],
   ['00000000-0000-0000-0000-000000000001', 'EXCLUIR', 'CONTA_BLOQUEADA'],
   ['00000000-0000-0000-0000-000000000003', 'EXCLUIR', 'COBRANCA_EM_ABERTO'],
   ['00000000-0000-0000-0000-000000000004', 'EXCLUIR', 'ARQUIVOS']];
BEGIN
 FOR i IN 1..array_length(casos,1) LOOP
   PERFORM set_config('wa.uid', casos[i][1], true);
   procura := casos[i][3];
   BEGIN
     PERFORM public.excluir_minha_conta(casos[i][2]);
     RAISE EXCEPTION 'FALHOU: aceitou o caso %', procura;
   EXCEPTION WHEN raise_exception OR insufficient_privilege THEN
     IF position(procura in SQLERRM)=0 THEN RAISE; END IF;
   END;
 END LOOP;
 -- Dependência que não sai em cascata: a exclusão falha inteira.
 PERFORM set_config('wa.uid','00000000-0000-0000-0000-000000000005',true);
 BEGIN PERFORM public.excluir_minha_conta('EXCLUIR'); RAISE EXCEPTION 'FALHOU: exclusão parcial';
 EXCEPTION WHEN foreign_key_violation THEN NULL; END;
END $$;
RESET ROLE;

DO $$ BEGIN
 IF (SELECT count(*) FROM auth.users) <> 6 THEN RAISE EXCEPTION 'FALHOU: uma recusa apagou usuário'; END IF;
 IF NOT EXISTS (SELECT FROM public.viveiros WHERE user_id='00000000-0000-0000-0000-000000000005')
    OR NOT EXISTS (SELECT FROM public.admin_historico WHERE alvo_user_id='00000000-0000-0000-0000-000000000005')
 THEN RAISE EXCEPTION 'FALHOU: a exclusão que deu erro deixou dados pela metade'; END IF;
 IF NOT EXISTS (SELECT FROM public.assinaturas WHERE user_id='00000000-0000-0000-0000-000000000001' AND bloqueio_admin_em IS NOT NULL)
 THEN RAISE EXCEPTION 'FALHOU: o bloqueio sumiu'; END IF;
END $$;

-- Caminho feliz: o ...02 apaga a própria conta, com "excluir" minúsculo e espaço.
SET ROLE authenticated;
SELECT set_config('wa.uid','00000000-0000-0000-0000-000000000002',false);
SELECT public.excluir_minha_conta(' excluir ');
RESET ROLE;

DO $$
DECLARE t text; alvo uuid := '00000000-0000-0000-0000-000000000002'; n int;
BEGIN
 IF EXISTS (SELECT FROM auth.users WHERE id=alvo) THEN RAISE EXCEPTION 'FALHOU: usuário ficou'; END IF;
 FOREACH t IN ARRAY ARRAY['assinaturas','perfis','viveiros','viveiro_gratuito_escolha','racoes','biometrias',
   'despescas','ciclos','custos','produtos','boletos','custos_fixos','tipos_racao','whatsapp_vinculos',
   'contatos','cobrancas_pix','periodos_cartao'] LOOP
   EXECUTE format('SELECT count(*) FROM public.%I WHERE user_id=$1',t) INTO n USING alvo;
   IF n > 0 THEN RAISE EXCEPTION 'FALHOU: sobrou % em %', n, t; END IF;
 END LOOP;
 IF EXISTS (SELECT FROM public.admin_historico WHERE alvo_user_id=alvo) THEN RAISE EXCEPTION 'FALHOU: sobrou histórico'; END IF;
 -- Os outros titulares continuam inteiros.
 IF (SELECT count(*) FROM auth.users) <> 5 THEN RAISE EXCEPTION 'FALHOU: apagou mais de um usuário'; END IF;
 IF NOT EXISTS (SELECT FROM public.viveiros WHERE user_id='00000000-0000-0000-0000-000000000001')
    OR NOT EXISTS (SELECT FROM public.cobrancas_pix WHERE user_id='00000000-0000-0000-0000-000000000003')
 THEN RAISE EXCEPTION 'FALHOU: mexeu em dado de outro titular'; END IF;
END $$;
