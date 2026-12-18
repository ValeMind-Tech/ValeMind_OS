CREATE TYPE "public"."client_person_type" AS ENUM('pj', 'pf');--> statement-breakpoint
CREATE TYPE "public"."client_registration_status" AS ENUM('pendente', 'incompleto', 'conferido');--> statement-breakpoint
CREATE TYPE "public"."contract_document_kind" AS ENUM('contrato', 'aditivo', 'tap', 'anexo');--> statement-breakpoint
ALTER TYPE "public"."api_token_access" ADD VALUE 'vm_pmo';--> statement-breakpoint
ALTER TYPE "public"."contract_doc_status" ADD VALUE 'revisao' BEFORE 'enviado';--> statement-breakpoint
ALTER TYPE "public"."contract_doc_status" ADD VALUE 'aprovado' BEFORE 'enviado';--> statement-breakpoint
ALTER TYPE "public"."contract_template_type" ADD VALUE 'personalizado';--> statement-breakpoint
CREATE TABLE "contract_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"contract_id" uuid NOT NULL,
	"version_number" integer NOT NULL,
	"label" text,
	"source" text DEFAULT 'manual' NOT NULL,
	"status_at_version" "contract_doc_status" DEFAULT 'rascunho' NOT NULL,
	"content" text NOT NULL,
	"content_hash" text NOT NULL,
	"snapshot_data" jsonb NOT NULL,
	"attachments_snapshot" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"internal_audit_notes" text,
	"change_summary" text,
	"created_by_id" uuid,
	"created_by_token_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "person_type" "client_person_type" DEFAULT 'pj' NOT NULL;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "trade_name" text;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "representative_role" text;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "representative_document" text;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "official_email" text;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "registration_status" "client_registration_status" DEFAULT 'pendente' NOT NULL;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "registration_checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "clients" ADD COLUMN "registration_notes" text;--> statement-breakpoint
ALTER TABLE "company_settings" ADD COLUMN "representative_role" text;--> statement-breakpoint
ALTER TABLE "company_settings" ADD COLUMN "representative_document" text;--> statement-breakpoint
ALTER TABLE "company_settings" ADD COLUMN "bank_details" text;--> statement-breakpoint
ALTER TABLE "company_settings" ADD COLUMN "default_forum_city" text;--> statement-breakpoint
ALTER TABLE "company_settings" ADD COLUMN "default_signature_platform" text;--> statement-breakpoint
ALTER TABLE "company_settings" ADD COLUMN "legal_notes" text;--> statement-breakpoint
ALTER TABLE "contract_documents" ADD COLUMN "document_kind" "contract_document_kind" DEFAULT 'contrato' NOT NULL;--> statement-breakpoint
ALTER TABLE "contract_documents" ADD COLUMN "parent_contract_id" uuid;--> statement-breakpoint
ALTER TABLE "contract_documents" ADD COLUMN "current_version" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "contract_documents" ADD COLUMN "source" text DEFAULT 'template' NOT NULL;--> statement-breakpoint
ALTER TABLE "contract_documents" ADD COLUMN "content_hash" text;--> statement-breakpoint
ALTER TABLE "contract_documents" ADD COLUMN "snapshot_data" jsonb;--> statement-breakpoint
ALTER TABLE "contract_documents" ADD COLUMN "attachments" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "contract_documents" ADD COLUMN "internal_audit_notes" text;--> statement-breakpoint
ALTER TABLE "contract_documents" ADD COLUMN "signature_provider" text;--> statement-breakpoint
ALTER TABLE "contract_documents" ADD COLUMN "reviewed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "contract_documents" ADD COLUMN "approved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "contract_documents" ADD COLUMN "approved_by_id" uuid;--> statement-breakpoint
ALTER TABLE "contract_documents" ADD COLUMN "sent_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "contract_terms" jsonb;--> statement-breakpoint
ALTER TABLE "contract_versions" ADD CONSTRAINT "contract_versions_contract_id_contract_documents_id_fk" FOREIGN KEY ("contract_id") REFERENCES "public"."contract_documents"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contract_versions" ADD CONSTRAINT "contract_versions_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contract_versions" ADD CONSTRAINT "contract_versions_created_by_token_id_api_tokens_id_fk" FOREIGN KEY ("created_by_token_id") REFERENCES "public"."api_tokens"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "contract_versions_contract_ver_uidx" ON "contract_versions" USING btree ("contract_id","version_number");--> statement-breakpoint
CREATE INDEX "contract_versions_contract_id_idx" ON "contract_versions" USING btree ("contract_id");--> statement-breakpoint
ALTER TABLE "contract_documents" ADD CONSTRAINT "contract_documents_approved_by_id_users_id_fk" FOREIGN KEY ("approved_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "contract_documents_parent_id_idx" ON "contract_documents" USING btree ("parent_contract_id");