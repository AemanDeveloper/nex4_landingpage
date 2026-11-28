import { inviteExpiryOptions } from "../../../utils/management-invites";

// Creates a one-time invite link. The raw link is returned only here, once.
export default defineEventHandler(async (event) => {
  setResponseHeader(event, "Cache-Control", "no-store");

  const session = getManagementSession(event);
  if (!session) throw createError({ statusCode: 401, statusMessage: "Authentication required" });

  const body = await readBody<{ label?: unknown; expiresInDays?: unknown }>(event);
  const label = typeof body?.label === "string" ? body.label.trim().slice(0, 80) : "";
  const requestedDays = Number(body?.expiresInDays);
  const expiresInDays = (inviteExpiryOptions as readonly number[]).includes(requestedDays) ? requestedDays : 3;

  await ensureInviteSchema(event);

  const token = createInviteToken();
  const [invite] = await runManagementQuery(event, (sql) => sql<{ id: string; expires_at: string }[]>`
    insert into management.user_invites (token_hash, label, created_by, expires_at)
    values (
      ${hashInviteToken(token)},
      ${label || null},
      (select id from management.users where id = ${session.userId} and is_active = true),
      now() + ${`${expiresInDays} days`}::interval
    )
    returning id, expires_at::text
  `);

  return {
    id: invite.id,
    label: label || null,
    expiresAt: invite.expires_at,
    url: inviteLink(event, token),
  };
});
