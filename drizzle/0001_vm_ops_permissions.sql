-- Migration: VM-OPS restricted agent permissions, audit metadata & deletion approvals
-- Apply ONLY after review/approval (do not auto-apply to production during development).

ALTER TYPE api_token_access ADD VALUE IF NOT EXISTS 'vm_ops';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'deletion_approval_entity') THEN
    CREATE TYPE deletion_approval_entity AS ENUM ('task', 'meeting');
  END IF;
END
$$;

ALTER TABLE activities
  ADD COLUMN IF NOT EXISTS actor_token_id uuid REFERENCES api_tokens(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS metadata jsonb;

CREATE INDEX IF NOT EXISTS activities_actor_token_idx ON activities (actor_token_id);

CREATE TABLE IF NOT EXISTS deletion_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type deletion_approval_entity NOT NULL,
  entity_id uuid NOT NULL,
  approved_by_id uuid REFERENCES users(id) ON DELETE SET NULL,
  reason text,
  expires_at timestamptz NOT NULL,
  consumed_at timestamptz,
  consumed_by_token_id uuid REFERENCES api_tokens(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS deletion_approvals_entity_idx
  ON deletion_approvals (entity_type, entity_id);
CREATE INDEX IF NOT EXISTS deletion_approvals_expires_idx
  ON deletion_approvals (expires_at);
