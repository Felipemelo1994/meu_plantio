CREATE SEQUENCE "public"."sync_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE TABLE "sync_deletions" (
	"seq" bigint PRIMARY KEY NOT NULL,
	"table_name" text NOT NULL,
	"row_id" uuid NOT NULL,
	"deleted_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sync_requests" (
	"key" text NOT NULL,
	"user_id" uuid NOT NULL,
	"status" integer NOT NULL,
	"body" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sync_requests_user_id_key_pk" PRIMARY KEY("user_id","key")
);
--> statement-breakpoint
ALTER TABLE "users" ALTER COLUMN "nucleo_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "fertilizations" ADD COLUMN "sync_seq" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "nucleos" ADD COLUMN "sync_seq" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "plantios" ADD COLUMN "sync_seq" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "plants" ADD COLUMN "sync_seq" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "regions" ADD COLUMN "sync_seq" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "sync_seq" bigint DEFAULT 0 NOT NULL;--> statement-breakpoint
CREATE INDEX "sync_deletions_table_idx" ON "sync_deletions" USING btree ("table_name","seq");--> statement-breakpoint
-- ---------- Sincronização com o app (escrito à mão: triggers, índices e números das linhas que já existem) ----------
-- 1) Antes de cada comando que grava numa tabela sincronizada, a transação pega uma trava única (até o commit).
--    Assim só uma transação de escrita por vez tira números da sequência, e a ordem dos números é a ordem dos
--    commits: o app que pede "o que mudou depois de N" nunca pula a linha de uma transação mais lenta.
--    A trava é por comando (antes de travar qualquer linha), o que evita deadlock com as travas de linha.
CREATE FUNCTION sync_lock() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_advisory_xact_lock(7274);
  RETURN NULL;
END $$;
--> statement-breakpoint
-- 2) Toda linha gravada ou alterada ganha o próximo número.
CREATE FUNCTION sync_touch() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.sync_seq := nextval('sync_seq');
  RETURN NEW;
END $$;
--> statement-breakpoint
-- 3) Linha apagada (inclusive em cascata) vai para sync_deletions, para o app apagar a cópia dele.
CREATE FUNCTION sync_deleted() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO sync_deletions (seq, table_name, row_id) VALUES (nextval('sync_seq'), TG_TABLE_NAME, OLD.id);
  RETURN OLD;
END $$;
--> statement-breakpoint
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['regions', 'nucleos', 'plantios', 'users', 'plants', 'fertilizations'] LOOP
    EXECUTE format('CREATE TRIGGER %1$s_sync_lock BEFORE INSERT OR UPDATE OR DELETE ON %1$I FOR EACH STATEMENT EXECUTE FUNCTION sync_lock()', t);
    EXECUTE format('CREATE TRIGGER %1$s_sync_touch BEFORE INSERT OR UPDATE ON %1$I FOR EACH ROW EXECUTE FUNCTION sync_touch()', t);
    EXECUTE format('CREATE TRIGGER %1$s_sync_deleted AFTER DELETE ON %1$I FOR EACH ROW EXECUTE FUNCTION sync_deleted()', t);
    EXECUTE format('CREATE INDEX %1$s_sync_seq_idx ON %1$I (sync_seq)', t);
    -- Linhas que já existiam ganham um número (o trigger acima preenche)
    EXECUTE format('UPDATE %1$I SET sync_seq = 0', t);
  END LOOP;
END $$;
