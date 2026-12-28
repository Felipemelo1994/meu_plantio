ALTER TABLE "regions" DROP CONSTRAINT "regions_number_unique";--> statement-breakpoint
ALTER TABLE "regions" ADD COLUMN "country" text DEFAULT 'Brasil' NOT NULL;--> statement-breakpoint
ALTER TABLE "regions" ADD CONSTRAINT "regions_country_number_unique" UNIQUE("country","number");