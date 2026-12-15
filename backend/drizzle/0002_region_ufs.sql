-- Uma região pode abranger vários estados: "uf" (um só) vira "ufs" (lista), preservando o estado atual.
ALTER TABLE "regions" ADD COLUMN "ufs" text[];--> statement-breakpoint
UPDATE "regions" SET "ufs" = ARRAY["uf"];--> statement-breakpoint
ALTER TABLE "regions" ALTER COLUMN "ufs" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "regions" DROP COLUMN "uf";
