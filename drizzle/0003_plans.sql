CREATE TABLE "subscriptions" (
	"org_id" uuid PRIMARY KEY NOT NULL,
	"id" text NOT NULL,
	"customer_id" text NOT NULL,
	"payer_id" uuid,
	"status" text NOT NULL,
	"every" text NOT NULL,
	"floors" integer NOT NULL,
	"next_floors" integer,
	"amount" integer NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"ending" boolean DEFAULT false NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"checked_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscriptions_id_unique" UNIQUE("id")
);
--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "floors" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_org_id_organizations_id_fk" FOREIGN KEY ("org_id") REFERENCES "public"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_payer_id_users_id_fk" FOREIGN KEY ("payer_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
-- у кого уже больше девяти ИИ, тот не теряет места
UPDATE "organizations" o SET "floors" = least(6, ceil(n.c / 9.0)::int) FROM (SELECT org_id, count(*) AS c FROM "staff" WHERE kind = 'ai' AND archived_at IS NULL GROUP BY org_id) n WHERE n.org_id = o.id AND n.c > 9;
