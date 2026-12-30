#!/usr/bin/env bash
# Ensaio da RPC excluir_minha_conta num cluster descartável em socket Unix,
# sem escutar TCP — mesmo molde de validar-bloqueio.sh. Aplica as migrações
# que já estão no ar (quota e bloqueio administrativo), depois a nova, roda
# os ensaios e a reversão.
set -euo pipefail
cd "$(dirname "$0")/../.."
tmp=$(mktemp -d)
export PATH="${PG_BIN_DIR:-$(pg_config --bindir)}:$PATH"
unset PGHOSTADDR PGSERVICE PGOPTIONS
export PGHOST="$tmp" PGPORT=54878 PGUSER=postgres PGDATABASE=postgres
trap 'pg_ctl -D "$tmp/db" -m immediate stop >/dev/null 2>&1 || :; rm -rf "$tmp"' EXIT
initdb -U postgres -A trust -D "$tmp/db" >/dev/null
pg_ctl -D "$tmp/db" -o "-k $tmp -p $PGPORT -c listen_addresses=''" -w start >/dev/null
sql=(psql -X -v ON_ERROR_STOP=1)

# Esqueleto mínimo, copiado de validar-bloqueio.sh.
"${sql[@]}" <<'SQL'
CREATE ROLE service_role BYPASSRLS; CREATE ROLE anon; CREATE ROLE authenticated;
CREATE SCHEMA auth;
GRANT USAGE ON SCHEMA auth TO authenticated,service_role;
CREATE TABLE auth.users(id uuid PRIMARY KEY, email text);
CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS
  $$ SELECT nullif(current_setting('wa.uid', true),'')::uuid $$;
CREATE TABLE public.perfis(user_id uuid, role text);
CREATE TABLE public.assinaturas(user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE, asaas_checkout_id text, checkout_expira_em timestamptz, plano text, ciclo text, status text,
  limite_viveiros int, proximo_vencimento date, asaas_subscription_id text, atualizado_em timestamptz);
CREATE TABLE public.admin_historico(admin_id uuid, alvo_user_id uuid, acao text, detalhes jsonb,
  criado_em timestamptz DEFAULT now());
CREATE TABLE public.viveiros(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid, ativo boolean,
  nome text, data_povoamento date);
CREATE TABLE public.viveiro_gratuito_escolha(user_id uuid, viveiro_id uuid);
CREATE TABLE public.boletos(user_id uuid);
CREATE TABLE public.custos_fixos(user_id uuid);
CREATE TABLE public.produtos(user_id uuid REFERENCES auth.users(id) ON DELETE CASCADE);
CREATE SCHEMA storage; CREATE TABLE storage.objects(owner uuid,owner_id text);
CREATE TABLE public.cobrancas_pix(user_id uuid,status text,validade_ate date);
CREATE TABLE public.periodos_cartao(user_id uuid,validade date);
CREATE TABLE public.tipos_racao(user_id uuid);
ALTER TABLE public.viveiros ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.boletos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.custos_fixos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.produtos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tipos_racao ENABLE ROW LEVEL SECURITY;
CREATE FUNCTION public.meu_plano_efetivo() RETURNS jsonb LANGUAGE sql STABLE AS $$ SELECT '{}'::jsonb $$;
CREATE FUNCTION public.viveiro_permite_lancamento(p_viveiro uuid) RETURNS boolean LANGUAGE sql STABLE AS $$ SELECT true $$;
INSERT INTO auth.users VALUES('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-00000000000a');
INSERT INTO public.perfis VALUES('00000000-0000-0000-0000-00000000000a','admin');
INSERT INTO public.assinaturas(user_id,plano,ciclo,status,limite_viveiros,proximo_vencimento)
  VALUES('00000000-0000-0000-0000-000000000001','basico','mensal','ativo',5,current_date+30);
CREATE FUNCTION public.checar_limite_viveiros() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RETURN NEW; END$$;
CREATE TRIGGER trg_limite_viveiros BEFORE INSERT ON public.viveiros FOR EACH ROW EXECUTE FUNCTION public.checar_limite_viveiros();
CREATE FUNCTION public.assinatura_carimbar_valor() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RETURN NEW; END$$;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['racoes','biometrias','despescas','ciclos','custos','whatsapp_vinculos','contatos'] LOOP
   EXECUTE format('CREATE TABLE public.%I (user_id uuid, viveiro_id uuid)',t);
 END LOOP;
END $$;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO service_role;
INSERT INTO public.viveiros(user_id,ativo,nome) VALUES('00000000-0000-0000-0000-000000000001',true,'v1');
SQL

"${sql[@]}" -f banco/migracoes/seguranca-viveiros-20261126.sql
"${sql[@]}" -f banco/migracoes/bloqueio-administrativo-20261127.sql
"${sql[@]}" -f banco/migracoes/excluir-minha-conta-20261230.sql
"${sql[@]}" -f test/postgres/excluir-minha-conta.sql

"${sql[@]}" -f banco/reversoes/excluir-minha-conta-20261230.sql
[[ $("${sql[@]}" -Atc "select count(*)=0 from pg_proc where proname='excluir_minha_conta'") = t ]]
echo 'Excluir a própria conta: recusas, atomicidade, limpeza completa e reversão: OK'
