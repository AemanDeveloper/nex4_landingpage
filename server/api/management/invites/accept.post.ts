import { minimumPasswordLength, usernamePattern } from "../../../utils/management-invites";

type AttemptRecord = { count: number; resetAt: number };

const attempts = new Map<string, AttemptRecord>();
const attemptWindowMs = 15 * 60 * 1000;
const maximumAttempts = 10;

class InviteError extends Error {
  constructor(public statusCode: number, message: string) {
    super(message);
  }
}

// Public: uses an invite to create a management account, then signs the new user in.
// The invite row is locked and marked used in the same transaction as the account is
// created, so one link can never produce two accounts, even with simultaneous requests.
export default defineEventHandler(async (event) => {
  setResponseHeader(event, "Cache-Control", "no-store");

  if (!isManagementAuthConfigured(event)) {
    throw createError({ statusCode: 503, statusMessage: "Management login is not configured" });
  }

  const clientKey = getRequestIP(event, { xForwardedFor: true }) ?? "unknown";
  const now = Date.now();
  const record = attempts.get(clientKey);
  if (record && record.resetAt > now && record.count >= maximumAttempts) {
    throw createError({ statusCode: 429, statusMessage: "Too many attempts. Try again later." });
  }
  const current = record && record.resetAt > now ? record : { count: 0, resetAt: now + attemptWindowMs };
  current.count += 1;
  attempts.set(clientKey, current);

  const body = await readBody<{ token?: unknown; username?: unknown; password?: unknown }>(event);
  const username = typeof body?.username === "string" ? body.username.trim().toLowerCase() : "";
  const password = typeof body?.password === "string" ? body.password : "";

  if (!isWellFormedInviteToken(body?.token)) {
    throw createError({ statusCode: 410, statusMessage: "This invite link is not valid" });
  }
  if (!usernamePattern.test(username)) {
    throw createError({
      statusCode: 400,
      statusMessage: "Username must be 3–100 characters: letters, numbers, dot, dash or underscore",
    });
  }
  if (password.length < minimumPasswordLength || password.length > 256) {
    throw createError({
      statusCode: 400,
      statusMessage: `Password must be at least ${minimumPasswordLength} characters`,
    });
  }

  await ensureInviteSchema(event);

  const tokenHash = hashInviteToken(body.token as string);
  const passwordHash = hashManagementPassword(password);

  let user: { id: string; username: string };
  try {
    user = await runManagementQuery(event, (sql) => sql.begin(async (transaction) => {
      const [invite] = await transaction<{ id: string; used_at: string | null; revoked_at: string | null; expires_at: string }[]>`
        select id, used_at::text, revoked_at::text, expires_at::text
        from management.user_invites
        where token_hash = ${tokenHash}
        for update
      `;

      if (!invite) throw new InviteError(410, "This invite link is not valid");
      const status = inviteStatus(invite);
      if (status === "used") throw new InviteError(410, "This invite link has already been used");
      if (status === "revoked") throw new InviteError(410, "This invite link was cancelled");
      if (status === "expired") throw new InviteError(410, "This invite link has expired");

      const [created] = await transaction<{ id: string; username: string }[]>`
        -- They are signed in straight after registering, so this counts as their first sign-in.
        insert into management.users (username, password_hash, last_login_at)
        values (${username}, ${passwordHash}, now())
        on conflict do nothing
        returning id, username
      `;
      if (!created) throw new InviteError(409, "That username is already taken");

      await transaction`
        update management.user_invites
        set used_at = now(), used_by = ${created.id}
        where id = ${invite.id}
      `;

      return created;
    }));
  } catch (error) {
    if (error instanceof InviteError) {
      throw createError({ statusCode: error.statusCode, statusMessage: error.message });
    }
    throw error;
  }

  attempts.delete(clientKey);
  createManagementSession(event, user);
  return { registered: true, username: user.username };
});
