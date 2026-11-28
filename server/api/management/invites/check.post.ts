import type { InviteRow } from "../../../utils/management-invites";

// Public: tells the register page whether an invite link can still be used.
export default defineEventHandler(async (event) => {
  setResponseHeader(event, "Cache-Control", "no-store");

  const body = await readBody<{ token?: unknown }>(event);
  if (!isWellFormedInviteToken(body?.token)) return { status: "invalid" as const };

  await ensureInviteSchema(event);

  const [invite] = await runManagementQuery(event, (sql) => sql<InviteRow[]>`
    select id, label, created_at::text, expires_at::text, used_at::text, revoked_at::text,
      null as created_by_username, null as used_by_username
    from management.user_invites
    where token_hash = ${hashInviteToken(body.token as string)}
    limit 1
  `);

  if (!invite) return { status: "invalid" as const };

  const status = inviteStatus(invite);
  return status === "pending"
    ? { status, label: invite.label, expiresAt: invite.expires_at }
    : { status };
});
