CREATE TABLE "cedict_copy" (
	"id" integer PRIMARY KEY NOT NULL,
	"exported" text NOT NULL,
	"sha256" text NOT NULL,
	"loaded_at" text NOT NULL,
	CONSTRAINT "cedict_copy_singleton" CHECK ("cedict_copy"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "cedict_entries" (
	"id" integer PRIMARY KEY NOT NULL,
	"traditional" text NOT NULL,
	"simplified" text NOT NULL,
	"pinyin" text NOT NULL,
	"definitions" text NOT NULL
);
--> statement-breakpoint
CREATE INDEX "cedict_entries_simplified" ON "cedict_entries" USING btree ("simplified");--> statement-breakpoint
CREATE INDEX "cedict_entries_traditional" ON "cedict_entries" USING btree ("traditional");