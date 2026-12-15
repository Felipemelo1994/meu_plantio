ALTER TYPE "public"."role" ADD VALUE 'COORDENADOR_GERAL' BEFORE 'COORDENADOR_REGIONAL';--> statement-breakpoint
CREATE TABLE "regions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"number" integer NOT NULL,
	"name" text NOT NULL,
	"uf" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "regions_number_unique" UNIQUE("number")
);
--> statement-breakpoint
ALTER TABLE "nucleos" ADD COLUMN "region_id" uuid;--> statement-breakpoint
-- Os núcleos que já existem ficam na 2ª Região (Amazonas); criada só se houver núcleos sem região
INSERT INTO "regions" ("number", "name", "uf") SELECT 2, 'Amazonas', 'AM' WHERE EXISTS (SELECT 1 FROM "nucleos");--> statement-breakpoint
UPDATE "nucleos" SET "region_id" = (SELECT "id" FROM "regions" WHERE "number" = 2);--> statement-breakpoint
ALTER TABLE "nucleos" ALTER COLUMN "region_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "nucleos" ADD CONSTRAINT "nucleos_region_id_regions_id_fk" FOREIGN KEY ("region_id") REFERENCES "public"."regions"("id") ON DELETE no action ON UPDATE no action;