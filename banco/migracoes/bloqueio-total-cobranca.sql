BEGIN;
CREATE FUNCTION public.minha_restricao_cobranca() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT (SELECT jsonb_build_object('plano',a.plano,'ciclo',a.ciclo, 'viveiros', coalesce((select jsonb_agg(v.nome order by v.nome,v.id) from public.viveiros v where v.user_id=a.user_id and v.ativo is true),'[]'::jsonb))
 FROM public.assinaturas a WHERE a.user_id=auth.uid() AND
 (a.bloqueio_admin_em IS NOT NULL OR (a.plano <> 'gratis' AND
 a.proximo_vencimento < (now() AT TIME ZONE 'America/Fortaleza')::date)))
$$;
REVOKE ALL ON FUNCTION public.minha_restricao_cobranca() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.minha_restricao_cobranca() TO authenticated;
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['viveiros','racoes','biometrias','despescas','ciclos','custos','produtos','boletos','custos_fixos','tipos_racao','viveiro_gratuito_escolha','whatsapp_vinculos','contatos'] LOOP
 EXECUTE format('CREATE POLICY restricao_cobranca ON public.%I AS RESTRICTIVE FOR ALL TO authenticated USING ((SELECT public.minha_restricao_cobranca()) IS NULL) WITH CHECK ((SELECT public.minha_restricao_cobranca()) IS NULL)',t);
 END LOOP;
END $$;

CREATE OR REPLACE FUNCTION wa_bloqueio_interno.validar_escrita() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE anterior uuid; destino uuid; restrita boolean;
BEGIN
 IF TG_OP='DELETE' THEN
   IF EXISTS (SELECT FROM wa_bloqueio_interno.exclusoes WHERE tx=pg_current_xact_id() AND titular=OLD.user_id AND administrador=auth.uid()) THEN RETURN OLD; END IF;
 END IF;
 IF TG_OP <> 'INSERT' THEN anterior := OLD.user_id; END IF;
 IF TG_OP <> 'DELETE' THEN destino := NEW.user_id; END IF;
 FOR restrita IN SELECT (a.bloqueio_admin_em IS NOT NULL OR (a.plano <> 'gratis' AND a.proximo_vencimento < (now() AT TIME ZONE 'America/Fortaleza')::date)) FROM public.assinaturas a
   WHERE a.user_id IN (anterior,destino) ORDER BY a.user_id FOR SHARE LOOP
   IF restrita THEN RAISE EXCEPTION 'BLOQUEIO_ADMIN: conta somente leitura' USING ERRCODE='42501'; END IF;
 END LOOP;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $$;

-- A conciliação validada marca aplicado_em dentro da transação que estende o plano.
CREATE FUNCTION wa_bloqueio_interno.liberar_pix_aplicado() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM 1 FROM public.assinaturas WHERE user_id=NEW.user_id AND bloqueio_admin_em IS NOT NULL
 AND bloqueio_admin_em <= NEW.aplicado_em AND plano=NEW.plano AND status='ativo'
 AND proximo_vencimento >= (now() AT TIME ZONE 'America/Fortaleza')::date FOR UPDATE;
 IF FOUND THEN
 INSERT INTO wa_bloqueio_interno.autorizacoes VALUES(pg_current_xact_id(),NEW.user_id);
 UPDATE public.assinaturas SET bloqueio_admin_em=NULL,bloqueio_admin_por=NULL,bloqueio_admin_motivo=NULL WHERE user_id=NEW.user_id;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION wa_bloqueio_interno.liberar_pix_aplicado() FROM PUBLIC;
CREATE TRIGGER liberar_pix_aplicado AFTER UPDATE ON public.cobrancas_pix FOR EACH ROW
 WHEN (OLD.aplicado_em IS NULL AND NEW.aplicado_em IS NOT NULL AND NEW.status='pago' AND NEW.finalidade='renovacao')
 EXECUTE FUNCTION wa_bloqueio_interno.liberar_pix_aplicado();
COMMIT;
