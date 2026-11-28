import type { InviteRow } from "../../../utils/management-invites";

// Recent invites and current members, for the Team access panel.
export default defineEventHandler(async (event) => {
  setResponseHeader(event, "Cache-Control", "no-store");

  await ensureInviteSchema(event);

  const [invites, members] = await runManagementQuery(event, (sql) => Promise.all([
    sql<InviteRow[]>`
      select
        invite.id,
        invite.label,
        invite.created_at::text,
        invite.expires_at::text,
        invite.used_at::text,
        invite.revoked_at::text,
        creator.username as created_by_username,
        member.username as used_by_username
      from management.user_invites invite
      left join management.users creator on creator.id = invite.created_by
      left join management.users member on member.id = invite.used_by
      order by invite.created_at desc
      limit 20
    `,
    sql<{ id: string; username: string; is_active: boolean; last_login_at: string | null; created_at: string }[]>`
      select id, username, is_active, last_login_at::text, created_at::text
      from management.users
      order by created_at
    `,
  ]));

  const session = getManagementSession(event);

  return {
    invites: invites.map((row) => ({
      id: row.id,
      label: row.label,
      status: inviteStatus(row),
      createdAt: row.created_at,
      expiresAt: row.expires_at,
      usedAt: row.used_at,
      createdBy: row.created_by_username,
      usedBy: row.used_by_username,
    })),
    members: members.map((row) => ({
      id: row.id,
      username: row.username,
      active: row.is_active,
      lastLoginAt: row.last_login_at,
      createdAt: row.created_at,
      isYou: row.id === session?.userId,
    })),
  };
});
