import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { db } from "@/db";
import {
  deletionApprovals,
  meetings,
  tasks,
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

export type AtomicApprovedDeleteResult<TDeleted> =
  | { outcome: "not_approved" }
  | { outcome: "not_found" }
  | {
      outcome: "deleted";
      deleted: TDeleted;
      approval: {
        id: string;
        approvedById: string | null;
        reason: string | null;
      };
    };

/**
 * Valida a aprovação ativa (com lock FOR UPDATE), marca como consumida e exclui o
 * registro em uma única transação atômica no PostgreSQL.
 * Se o registro não existir, a transação faz rollback para não consumir a aprovação.
 */
export async function executeApprovedTaskDeletion(params: {
  taskId: string;
  tokenId: string | null;
}): Promise<
  AtomicApprovedDeleteResult<{
    id: string;
    title: string;
    projectId: string | null;
  }>
> {
  return db.transaction(async (tx) => {
    const now = new Date();
    const [approval] = await tx
      .select({
        id: deletionApprovals.id,
        approvedById: deletionApprovals.approvedById,
        reason: deletionApprovals.reason,
      })
      .from(deletionApprovals)
      .where(
        and(
          eq(deletionApprovals.entityType, "task"),
          eq(deletionApprovals.entityId, params.taskId),
          isNull(deletionApprovals.consumedAt),
          gt(deletionApprovals.expiresAt, now)
        )
      )
      .orderBy(desc(deletionApprovals.createdAt))
      .limit(1)
      .for("update");

    if (!approval) {
      return { outcome: "not_approved" };
    }

    const [deleted] = await tx
      .delete(tasks)
      .where(eq(tasks.id, params.taskId))
      .returning({
        id: tasks.id,
        title: tasks.title,
        projectId: tasks.projectId,
      });

    if (!deleted) {
      return { outcome: "not_found" };
    }

    const [consumed] = await tx
      .update(deletionApprovals)
      .set({
        consumedAt: now,
        consumedByTokenId: params.tokenId,
      })
      .where(
        and(
          eq(deletionApprovals.id, approval.id),
          isNull(deletionApprovals.consumedAt)
        )
      )
      .returning({ id: deletionApprovals.id });

    if (!consumed) {
      throw new Error("Falha de concorrência ao consumir aprovação de exclusão");
    }

    return {
      outcome: "deleted",
      deleted,
      approval,
    };
  });
}

export async function executeApprovedMeetingDeletion(params: {
  meetingId: string;
  tokenId: string | null;
}): Promise<
  AtomicApprovedDeleteResult<{
    id: string;
    title: string;
    projectId: string | null;
  }>
> {
  return db.transaction(async (tx) => {
    const now = new Date();
    const [approval] = await tx
      .select({
        id: deletionApprovals.id,
        approvedById: deletionApprovals.approvedById,
        reason: deletionApprovals.reason,
      })
      .from(deletionApprovals)
      .where(
        and(
          eq(deletionApprovals.entityType, "meeting"),
          eq(deletionApprovals.entityId, params.meetingId),
          isNull(deletionApprovals.consumedAt),
          gt(deletionApprovals.expiresAt, now)
        )
      )
      .orderBy(desc(deletionApprovals.createdAt))
      .limit(1)
      .for("update");

    if (!approval) {
      return { outcome: "not_approved" };
    }

    const [deleted] = await tx
      .delete(meetings)
      .where(eq(meetings.id, params.meetingId))
      .returning({
        id: meetings.id,
        title: meetings.title,
        projectId: meetings.projectId,
      });

    if (!deleted) {
      return { outcome: "not_found" };
    }

    const [consumed] = await tx
      .update(deletionApprovals)
      .set({
        consumedAt: now,
        consumedByTokenId: params.tokenId,
      })
      .where(
        and(
          eq(deletionApprovals.id, approval.id),
          isNull(deletionApprovals.consumedAt)
        )
      )
      .returning({ id: deletionApprovals.id });

    if (!consumed) {
      throw new Error("Falha de concorrência ao consumir aprovação de exclusão");
    }

    return {
      outcome: "deleted",
      deleted,
      approval,
    };
  });
}
