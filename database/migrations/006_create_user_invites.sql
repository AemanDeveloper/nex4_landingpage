-- One-time invite links for new management users.
-- The app also creates this table on first use (server/utils/management-invites.ts),
-- so running this file by hand is optional.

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

revoke all on table management.user_invites from public, anon, authenticated, service_role;
