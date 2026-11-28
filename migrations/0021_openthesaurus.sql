CREATE TABLE "openthesaurus_antonyms" (
	"term_id" bigint NOT NULL,
	"antonym_id" bigint NOT NULL,
	CONSTRAINT "openthesaurus_antonyms_term_id_antonym_id_pk" PRIMARY KEY("term_id","antonym_id")
);
--> statement-breakpoint
CREATE TABLE "openthesaurus_copy" (
	"id" integer PRIMARY KEY NOT NULL,
	"exported" text NOT NULL,
	"sha256" text NOT NULL,
	"loaded_at" text NOT NULL,
	CONSTRAINT "openthesaurus_copy_singleton" CHECK ("openthesaurus_copy"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "openthesaurus_senses" (
	"id" bigint PRIMARY KEY NOT NULL,
	"categories" text NOT NULL,
	"broader" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "openthesaurus_terms" (
	"id" bigint PRIMARY KEY NOT NULL,
	"sense_id" bigint NOT NULL,
	"word" text NOT NULL,
	"bare" text NOT NULL,
	"level" text
);
--> statement-breakpoint
ALTER TABLE "openthesaurus_antonyms" ADD CONSTRAINT "openthesaurus_antonyms_term_id_openthesaurus_terms_id_fk" FOREIGN KEY ("term_id") REFERENCES "public"."openthesaurus_terms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "openthesaurus_antonyms" ADD CONSTRAINT "openthesaurus_antonyms_antonym_id_openthesaurus_terms_id_fk" FOREIGN KEY ("antonym_id") REFERENCES "public"."openthesaurus_terms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "openthesaurus_terms" ADD CONSTRAINT "openthesaurus_terms_sense_id_openthesaurus_senses_id_fk" FOREIGN KEY ("sense_id") REFERENCES "public"."openthesaurus_senses"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "openthesaurus_terms_word" ON "openthesaurus_terms" USING btree ("word");--> statement-breakpoint
CREATE INDEX "openthesaurus_terms_bare" ON "openthesaurus_terms" USING btree ("bare");--> statement-breakpoint
CREATE INDEX "openthesaurus_terms_sense" ON "openthesaurus_terms" USING btree ("sense_id");