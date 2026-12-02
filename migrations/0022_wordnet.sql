CREATE TABLE "wordnet_copy" (
	"id" integer PRIMARY KEY NOT NULL,
	"edition" text NOT NULL,
	"sha256" text NOT NULL,
	"loaded_at" text NOT NULL,
	CONSTRAINT "wordnet_copy_singleton" CHECK ("wordnet_copy"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "wordnet_forms" (
	"form" text NOT NULL,
	"lemma" text NOT NULL,
	"pos" text NOT NULL,
	CONSTRAINT "wordnet_forms_form_lemma_pos_pk" PRIMARY KEY("form","lemma","pos")
);
--> statement-breakpoint
CREATE TABLE "wordnet_senses" (
	"id" text PRIMARY KEY NOT NULL,
	"synset_id" text NOT NULL,
	"lemma" text NOT NULL,
	"key" text NOT NULL,
	"pos" text NOT NULL,
	"rank" integer NOT NULL,
	"antonyms" text NOT NULL,
	"indirect" text NOT NULL
);
--> statement-breakpoint
CREATE TABLE "wordnet_synsets" (
	"id" text PRIMARY KEY NOT NULL,
	"pos" text NOT NULL,
	"definition" text NOT NULL,
	"example" text,
	"words" text NOT NULL,
	"broader" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "wordnet_senses" ADD CONSTRAINT "wordnet_senses_synset_id_wordnet_synsets_id_fk" FOREIGN KEY ("synset_id") REFERENCES "public"."wordnet_synsets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "wordnet_forms_lemma" ON "wordnet_forms" USING btree ("lemma");--> statement-breakpoint
CREATE INDEX "wordnet_senses_lemma" ON "wordnet_senses" USING btree ("lemma");--> statement-breakpoint
CREATE INDEX "wordnet_senses_key" ON "wordnet_senses" USING btree ("key");