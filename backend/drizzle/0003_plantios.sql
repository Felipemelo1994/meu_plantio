CREATE TABLE "plantios" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"nucleo_id" uuid NOT NULL,
	"name" text NOT NULL,
	"area" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "nucleos" ADD COLUMN "area" jsonb;--> statement-breakpoint
ALTER TABLE "plants" ADD COLUMN "plantio_id" uuid;--> statement-breakpoint
ALTER TABLE "plantios" ADD CONSTRAINT "plantios_nucleo_id_nucleos_id_fk" FOREIGN KEY ("nucleo_id") REFERENCES "public"."nucleos"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "plantios_nucleo_idx" ON "plantios" USING btree ("nucleo_id");--> statement-breakpoint
ALTER TABLE "plants" ADD CONSTRAINT "plants_plantio_id_plantios_id_fk" FOREIGN KEY ("plantio_id") REFERENCES "public"."plantios"("id") ON DELETE set null ON UPDATE no action;