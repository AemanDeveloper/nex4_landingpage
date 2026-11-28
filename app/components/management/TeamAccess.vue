<script setup lang="ts">
import { computed, ref } from "vue";

type Invite = {
  id: string;
  label: string | null;
  status: "pending" | "used" | "expired" | "revoked";
  createdAt: string;
  expiresAt: string;
  usedAt: string | null;
  createdBy: string | null;
  usedBy: string | null;
};

type Member = {
  id: string;
  username: string;
  active: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  isYou: boolean;
};

type CreatedInvite = { id: string; label: string | null; expiresAt: string; url: string };

const { data, error, refresh } = useFetch<{ invites: Invite[]; members: Member[] }>("/api/management/invites", {
  cache: "no-store",
  lazy: true,
  server: false,
});

const label = ref("");
const expiresInDays = ref(3);
const creating = ref(false);
const createError = ref("");
const created = ref<CreatedInvite | null>(null);
const copied = ref(false);
const revoking = ref<string | null>(null);

const invites = computed(() => data.value?.invites ?? []);
const members = computed(() => data.value?.members ?? []);
const pendingCount = computed(() => invites.value.filter((invite) => invite.status === "pending").length);

const dateFormatter = new Intl.DateTimeFormat("en-MY", {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kuala_Lumpur",
});
const formatDate = (value: string | null) => (value ? dateFormatter.format(new Date(value)) : "—");

const statusText: Record<Invite["status"], string> = {
  pending: "Waiting",
  used: "Used",
  expired: "Expired",
  revoked: "Cancelled",
};

const whatsappLink = computed(() =>
  created.value
    ? `https://wa.me/?text=${encodeURIComponent(`You're invited to the NEX4 management console. Create your account here (the link works once): ${created.value.url}`)}`
    : "",
);

async function createInvite() {
  creating.value = true;
  createError.value = "";
  copied.value = false;
  try {
    created.value = await $fetch<CreatedInvite>("/api/management/invites", {
      method: "POST",
      body: { label: label.value, expiresInDays: expiresInDays.value },
    });
    label.value = "";
    await refresh();
  } catch {
    createError.value = "Couldn't create the invite. Please try again.";
  } finally {
    creating.value = false;
  }
}

async function copyLink() {
  if (!created.value) return;
  try {
    await navigator.clipboard.writeText(created.value.url);
    copied.value = true;
    setTimeout(() => (copied.value = false), 2500);
  } catch {
    // Clipboard can be blocked; the link stays selectable in the box.
  }
}

async function revoke(invite: Invite) {
  if (!confirm(`Cancel this invite${invite.label ? ` for ${invite.label}` : ""}? The link will stop working.`)) return;
  revoking.value = invite.id;
  try {
    await $fetch(`/api/management/invites/${invite.id}`, { method: "DELETE" });
    if (created.value?.id === invite.id) created.value = null;
    await refresh();
  } finally {
    revoking.value = null;
  }
}
</script>

<template>
  <section class="team-section" aria-labelledby="team-title">
    <div class="team-heading">
      <div>
        <p class="team-eyebrow">Team access</p>
        <h2 id="team-title">Invite someone</h2>
        <p class="team-intro">
          Create a sign-up link for a teammate. Each link works <strong>once</strong>, then stops — and you can cancel it any time before it's used.
        </p>
      </div>
    </div>

    <div class="team-grid">
      <article class="team-card mgmt-card" data-spotlight>
        <form class="invite-form" @submit.prevent="createInvite">
          <label>
            Who is it for? <small>Optional, so you can recognise the invite</small>
            <input v-model="label" type="text" maxlength="80" placeholder="e.g. Ali — Marketing" />
          </label>
          <label>
            Link expires after
            <select v-model.number="expiresInDays">
              <option :value="1">24 hours</option>
              <option :value="3">3 days</option>
              <option :value="7">7 days</option>
            </select>
          </label>
          <button type="submit" class="create-button" :disabled="creating">
            {{ creating ? "Creating…" : "Create invite link" }}
            <span aria-hidden="true">+</span>
          </button>
          <p v-if="createError" class="team-error" role="alert">{{ createError }}</p>
        </form>

        <div v-if="created" class="created" role="status">
          <div class="created-head">
            <strong>Invite link ready{{ created.label ? ` for ${created.label}` : "" }}</strong>
            <span>Works once · expires {{ formatDate(created.expiresAt) }}</span>
          </div>
          <div class="link-row">
            <input :value="created.url" readonly aria-label="Invite link" @focus="($event.target as HTMLInputElement).select()" />
            <button type="button" class="copy-button" @click="copyLink">{{ copied ? "Copied ✓" : "Copy" }}</button>
          </div>
          <div class="created-actions">
            <a :href="whatsappLink" target="_blank" rel="noopener noreferrer">Send on WhatsApp ↗</a>
            <span>Copy it now — for security, the full link is only shown this once.</span>
          </div>
        </div>
      </article>

      <article class="team-card mgmt-card" data-spotlight>
        <h3>People with access <span>{{ members.length }}</span></h3>
        <ul class="member-list">
          <li v-for="member in members" :key="member.id">
            <span class="avatar" aria-hidden="true">{{ member.username.slice(0, 2).toUpperCase() }}</span>
            <div>
              <strong>{{ member.username }}<em v-if="member.isYou"> · you</em><em v-if="!member.active" class="off"> · disabled</em></strong>
              <small>{{ member.lastLoginAt ? `Last signed in ${formatDate(member.lastLoginAt)}` : "Hasn't signed in yet" }}</small>
            </div>
          </li>
        </ul>

        <h3 class="invites-title">Recent invites <span v-if="pendingCount">{{ pendingCount }} waiting</span></h3>
        <p v-if="error" class="team-error">Couldn't load invites.</p>
        <p v-else-if="!invites.length" class="empty">No invites yet.</p>
        <ul v-else class="invite-list">
          <li v-for="invite in invites" :key="invite.id">
            <span class="status" :class="`status--${invite.status}`"><i />{{ statusText[invite.status] }}</span>
            <div>
              <strong>{{ invite.label || "Unnamed invite" }}</strong>
              <small v-if="invite.status === 'used'">Joined as {{ invite.usedBy ?? "—" }} · {{ formatDate(invite.usedAt) }}</small>
              <small v-else-if="invite.status === 'pending'">Expires {{ formatDate(invite.expiresAt) }}</small>
              <small v-else>Created {{ formatDate(invite.createdAt) }}{{ invite.createdBy ? ` by ${invite.createdBy}` : "" }}</small>
            </div>
            <button
              v-if="invite.status === 'pending'"
              type="button"
              class="revoke-button"
              :disabled="revoking === invite.id"
              @click="revoke(invite)"
            >
              {{ revoking === invite.id ? "Cancelling…" : "Cancel" }}
            </button>
          </li>
        </ul>
      </article>
    </div>
  </section>
</template>

<style scoped>
.team-section { margin-top: 72px; }
.team-heading { margin-bottom: 22px; }
.team-eyebrow { margin-bottom: 6px; color: var(--nex4-green-bright); font-size: 12px; font-weight: 800; letter-spacing: 1.4px; text-transform: uppercase; }
.team-heading h2 { font-family: "Manrope", sans-serif; font-size: 34px; letter-spacing: -1px; }
.team-intro { max-width: 640px; margin-top: 8px; color: var(--nex4-text-secondary); font-size: 15px; }
.team-intro strong { color: var(--nex4-text); }
.team-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 20px; align-items: start; }
.team-card { padding: 26px; }

.invite-form { display: grid; grid-template-columns: 1fr 160px; gap: 14px; align-items: end; }
.invite-form label { display: grid; gap: 7px; color: var(--nex4-text-secondary); font-size: 13px; font-weight: 700; }
.invite-form label:first-child { grid-column: 1 / -1; }
.invite-form label small { color: var(--nex4-text-muted); font-weight: 500; }
.invite-form input,
.invite-form select,
.link-row input { width: 100%; min-height: 48px; padding: 0 14px; border: 1px solid rgba(255,255,255,.12); border-radius: 12px; outline: none; background: rgba(3,5,10,.62); color: var(--nex4-text); font: inherit; font-size: 14px; transition: border-color .2s ease, box-shadow .2s ease; }
.invite-form select { appearance: none; background-image: linear-gradient(45deg, transparent 50%, var(--nex4-text-muted) 50%), linear-gradient(135deg, var(--nex4-text-muted) 50%, transparent 50%); background-position: calc(100% - 18px) 21px, calc(100% - 13px) 21px; background-size: 5px 5px; background-repeat: no-repeat; }
.invite-form input:focus,
.invite-form select:focus { border-color: var(--nex4-green); box-shadow: 0 0 0 4px rgba(221,168,18,.12); }
.create-button { grid-column: 1 / -1; min-height: 50px; display: flex; align-items: center; justify-content: space-between; padding: 0 18px; border: 0; border-radius: 12px; background: var(--nex4-green); color: var(--nex4-navy); font-size: 14px; font-weight: 800; cursor: pointer; transition: background .25s ease, box-shadow .25s ease; }
.create-button span { font-size: 20px; line-height: 1; }
.create-button:hover:not(:disabled) { background: var(--nex4-green-bright); box-shadow: 0 12px 30px rgba(221,168,18,.2); }
.create-button:disabled { opacity: .6; cursor: wait; }

.created { margin-top: 22px; padding: 18px; border: 1px solid rgba(52,211,153,.3); border-radius: 16px; background: rgba(16,185,129,.07); animation: mgmt-enter .6s var(--motion-ease) backwards; }
.created-head { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 4px 12px; margin-bottom: 12px; }
.created-head strong { color: #6ee7b7; font-size: 15px; }
.created-head span { color: var(--nex4-text-muted); font-size: 12px; }
.link-row { display: grid; grid-template-columns: 1fr auto; gap: 8px; }
.link-row input { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; color: var(--nex4-text-secondary); }
.copy-button { min-width: 92px; padding: 0 16px; border: 1px solid rgba(52,211,153,.4); border-radius: 12px; background: rgba(16,185,129,.14); color: #a7f3d0; font-weight: 800; cursor: pointer; }
.copy-button:hover { background: rgba(16,185,129,.22); }
.created-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; margin-top: 12px; font-size: 12px; color: var(--nex4-text-muted); }
.created-actions a { color: #6ee7b7; font-weight: 800; }

.team-card h3 { display: flex; align-items: center; gap: 10px; font-family: "Manrope", sans-serif; font-size: 17px; }
.team-card h3 span { padding: 2px 9px; border-radius: 999px; background: rgba(255,255,255,.07); color: var(--nex4-text-secondary); font-family: "DM Sans", sans-serif; font-size: 12px; font-weight: 700; }
.invites-title { margin-top: 26px; }
.member-list,
.invite-list { display: grid; gap: 8px; margin-top: 14px; list-style: none; }
.member-list li,
.invite-list li { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 12px; padding: 11px 12px; border: 1px solid rgba(255,255,255,.06); border-radius: 12px; background: rgba(255,255,255,.02); }
.member-list strong,
.invite-list strong { display: block; overflow: hidden; color: var(--nex4-text); font-size: 14px; text-overflow: ellipsis; white-space: nowrap; }
.member-list em,
.invite-list em { color: var(--nex4-text-muted); font-style: normal; font-weight: 600; }
.member-list em.off { color: #fca5a5; }
.member-list small,
.invite-list small { display: block; margin-top: 2px; color: var(--nex4-text-muted); font-size: 12px; }
.avatar { width: 36px; height: 36px; display: grid; place-items: center; border-radius: 50%; background: rgba(221,168,18,.14); color: var(--nex4-green-bright); font-size: 12px; font-weight: 800; }
.status { display: inline-flex; align-items: center; gap: 6px; min-width: 86px; padding: 5px 10px; border-radius: 999px; font-size: 11px; font-weight: 800; }
.status i { width: 6px; height: 6px; border-radius: 50%; background: currentColor; }
.status--pending { background: rgba(221,168,18,.12); color: var(--nex4-green-bright); }
.status--used { background: rgba(16,185,129,.12); color: #6ee7b7; }
.status--expired,
.status--revoked { background: rgba(255,255,255,.06); color: var(--nex4-text-muted); }
.revoke-button { min-height: 32px; padding: 0 12px; border: 1px solid rgba(248,113,113,.3); border-radius: 9px; background: transparent; color: #fca5a5; font-size: 12px; font-weight: 700; cursor: pointer; }
.revoke-button:hover:not(:disabled) { background: rgba(248,113,113,.1); }
.empty,
.team-error { margin-top: 12px; color: var(--nex4-text-muted); font-size: 13px; }
.team-error { color: #fca5a5; }

@media (max-width: 1000px) { .team-grid { grid-template-columns: 1fr; } }
@media (max-width: 650px) {
  .team-card { padding: 20px; }
  .invite-form { grid-template-columns: 1fr; }
  .invite-list li { grid-template-columns: 1fr auto; }
  .invite-list li .status { grid-column: 1 / -1; width: max-content; }
}
</style>
