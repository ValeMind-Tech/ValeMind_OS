import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import {
  deletionApprovals,
  type DeletionApprovalEntity,
} from "@/db/schema";

const DEFAULT_APPROVAL_TTL_HOURS = 24;

export async function grantDeletionApproval(params: {
  entityType: DeletionApprovalEntity;
  entityId: string;
  approvedById: string;
  reason?: string | null;
  expiresInHours?: number;
}) {
  const ttlHours = Math.min(
    168,
    Math.max(1, params.expiresInHours ?? DEFAULT_APPROVAL_TTL_HOURS)
  );
  const expiresAt = new Date(Date.now() + ttlHours * 60 * 60 * 1000);

  const [created] = await db
    .insert(deletionApprovals)
    .values({
      entityType: params.entityType,
      entityId: params.entityId,
      approvedById: params.approvedById,
      reason: params.reason?.trim() || null,
      expiresAt,
    })
    .returning();

  return created;
}

export async function findActiveDeletionApproval(
  entityType: DeletionApprovalEntity,
  entityId: string
) {
  const now = new Date();
  const [approval] = await db
    .select()
    .from(deletionApprovals)
    .where(
      and(
        eq(deletionApprovals.entityType, entityType),
        eq(deletionApprovals.entityId, entityId),
        isNull(deletionApprovals.consumedAt),
        gt(deletionApprovals.expiresAt, now)
      )
    )
    .orderBy(desc(deletionApprovals.createdAt))
    .limit(1);

  return approval ?? null;
}

export async function consumeDeletionApproval(params: {
  approvalId: string;
  tokenId: string | null;
}) {
  const [consumed] = await db
    .update(deletionApprovals)
    .set({
      consumedAt: new Date(),
      consumedByTokenId: params.tokenId,
    })
    .where(
      and(
        eq(deletionApprovals.id, params.approvalId),
        isNull(deletionApprovals.consumedAt)
      )
    )
    .returning();

  return consumed ?? null;
}
