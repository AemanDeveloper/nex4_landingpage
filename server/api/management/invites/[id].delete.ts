// Revokes an invite that has not been used yet.
export default defineEventHandler(async (event) => {
  setResponseHeader(event, "Cache-Control", "no-store");

  const id = getRouterParam(event, "id") ?? "";
  if (!/^[0-9a-f-]{36}$/.test(id)) throw createError({ statusCode: 404, statusMessage: "Invite not found" });

  await ensureInviteSchema(event);

  const revoked = await runManagementQuery(event, (sql) => sql`
    update management.user_invites
    set revoked_at = now()
    where id = ${id} and used_at is null and revoked_at is null
    returning id
  `);

  if (!revoked.length) {
    throw createError({ statusCode: 409, statusMessage: "This invite was already used or revoked" });
  }

  return { revoked: true };
});
