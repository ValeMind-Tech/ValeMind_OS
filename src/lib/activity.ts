import { db } from "@/db";
import { activities } from "@/db/schema";
import { formatActorTag, type ActivityActorMeta } from "@/lib/agent-policy";

export { formatActorTag, type ActivityActorMeta };

export async function logActivity(params: {
  userId?: string | null;
  actor?: ActivityActorMeta | null;
  entityType:
    | "lead"
    | "client"
    | "project"
    | "proposal"
    | "task"
    | "financial"
    | "meeting"
    | "secret"
    | "contract"
    | "user"
    | "system";
  entityId: string;
  action: string;
  description: string;
  metadata?: Record<string, unknown> | null;
}) {
  try {
    const prefix = formatActorTag(params.actor);
    const fullDescription =
      prefix && !params.description.startsWith(prefix)
        ? `${prefix}${params.description}`
        : params.description;

    const mergedMetadata: Record<string, unknown> | null =
      params.actor?.authMethod === "api_token" || params.metadata
        ? {
            ...(params.metadata ?? {}),
            ...(params.actor?.authMethod === "api_token" && params.actor.token
              ? {
                  authMethod: "api_token",
                  tokenId: params.actor.token.id,
                  tokenName: params.actor.token.name,
                  tokenPrefix: params.actor.token.prefix,
                  accessLevel: params.actor.token.accessLevel,
                }
              : {}),
          }
        : null;

    await db.insert(activities).values({
      userId: params.userId ?? null,
      actorTokenId: params.actor?.token?.id ?? null,
      entityType: params.entityType,
      entityId: params.entityId,
      action: params.action,
      description: fullDescription,
      metadata: mergedMetadata,
    });
  } catch (err) {
    console.error("Falha ao registrar atividade:", err);
  }
}
