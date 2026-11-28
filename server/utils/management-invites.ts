import { createHash, randomBytes } from "node:crypto";
import type { H3Event } from "h3";

export type InviteStatus = "pending" | "used" | "expired" | "revoked";

export type InviteRow = {
  id: string;
  label: string | null;
  created_at: string;
  expires_at: string;
  used_at: string | null;
  revoked_at: string | null;
  created_by_username: string | null;
  used_by_username: string | null;
};

export const inviteExpiryOptions = [1, 3, 7] as const;
export const usernamePattern = /^[a-z0-9._-]{3,100}$/;
export const minimumPasswordLength = 10;

// The link carries a random token; only its SHA-256 fingerprint is stored, so a database
// leak cannot be turned back into working invite links.
export function createInviteToken() {
  return randomBytes(32).toString("base64url");
}

export function hashInviteToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function isWellFormedInviteToken(token: unknown): token is string {
  return typeof token === "string" && /^[A-Za-z0-9_-]{40,60}$/.test(token);
}

export function inviteStatus(row: Pick<InviteRow, "used_at" | "revoked_at" | "expires_at">): InviteStatus {
  if (row.used_at) return "used";
  if (row.revoked_at) return "revoked";
  if (new Date(row.expires_at).getTime() <= Date.now()) return "expired";
  return "pending";
}

const schemaSql = `
  create table if not exists management.user_invites (
    id uuid primary key default gen_random_uuid(),
    token_hash text not null unique,
    label text,
    created_by uuid references management.users (id) on delete set null,
    created_at timestamptz not null default now(),
    expires_at timestamptz not null,
    used_at timestamptz,
    used_by uuid references management.users (id) on delete set null,
    revoked_at timestamptz,
    constraint user_invites_token_hash_format check (token_hash ~ '^[a-f0-9]{64}$'),
    constraint user_invites_label_length check (label is null or char_length(label) between 1 and 80)
  );

  create index if not exists user_invites_created_idx
    on management.user_invites (created_at desc);

  alter table management.user_invites enable row level security;
  alter table management.user_invites force row level security;
`;

let schemaReady: Promise<void> | undefined;

// The table is created on first use (same statements as database/migrations/006), so the
// feature works on the live database without a separate migration step.
export function ensureInviteSchema(event: H3Event) {
  schemaReady ??= runManagementQuery(event, (sql) => sql.begin(async (transaction) => {
    await transaction`select pg_advisory_xact_lock(hashtext('nex4-user-invites-v1'))`;
    await transaction.unsafe(schemaSql);
  })).then(() => undefined).catch((error) => {
    schemaReady = undefined;
    throw error;
  });
  return schemaReady;
}

export function inviteLink(event: H3Event, token: string) {
  const origin = getRequestURL(event, { xForwardedHost: true, xForwardedProto: true }).origin;
  return `${origin}/management/register?invite=${token}`;
}
