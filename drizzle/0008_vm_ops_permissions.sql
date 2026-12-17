CREATE TYPE "public"."deletion_approval_entity" AS ENUM('task', 'meeting');--> statement-breakpoint
ALTER TYPE "public"."api_token_access" ADD VALUE 'vm_ops';--> statement-breakpoint
CREATE TABLE "deletion_approvals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"entity_type" "deletion_approval_entity" NOT NULL,
	"entity_id" uuid NOT NULL,
	"approved_by_id" uuid,
	"reason" text,
	"expires_at" timestamp with time zone NOT NULL,
	"consumed_at" timestamp with time zone,
	"consumed_by_token_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "activities" ADD COLUMN "actor_token_id" uuid;--> statement-breakpoint
ALTER TABLE "activities" ADD COLUMN "metadata" jsonb;--> statement-breakpoint
ALTER TABLE "deletion_approvals" ADD CONSTRAINT "deletion_approvals_approved_by_id_users_id_fk" FOREIGN KEY ("approved_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deletion_approvals" ADD CONSTRAINT "deletion_approvals_consumed_by_token_id_api_tokens_id_fk" FOREIGN KEY ("consumed_by_token_id") REFERENCES "public"."api_tokens"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "deletion_approvals_entity_idx" ON "deletion_approvals" USING btree ("entity_type","entity_id");--> statement-breakpoint
CREATE INDEX "deletion_approvals_expires_idx" ON "deletion_approvals" USING btree ("expires_at");--> statement-breakpoint
ALTER TABLE "activities" ADD CONSTRAINT "activities_actor_token_id_api_tokens_id_fk" FOREIGN KEY ("actor_token_id") REFERENCES "public"."api_tokens"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "activities_actor_token_idx" ON "activities" USING btree ("actor_token_id");