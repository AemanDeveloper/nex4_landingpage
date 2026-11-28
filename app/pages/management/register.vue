<script setup lang="ts">
import { computed, ref } from "vue";

type InviteCheck =
  | { status: "pending"; label: string | null; expiresAt: string }
  | { status: "used" | "expired" | "revoked" | "invalid" };

const route = useRoute();
const token = computed(() => String(route.query.invite ?? ""));

const username = ref("");
const password = ref("");
const confirmPassword = ref("");
const submitting = ref(false);
const errorMessage = ref("");

const { data: invite, status: checkStatus } = await useFetch<InviteCheck>("/api/management/invites/check", {
  method: "POST",
  body: computed(() => ({ token: token.value })),
  server: false,
  lazy: true,
});

const expiryFormatter = new Intl.DateTimeFormat("en-MY", {
  day: "numeric",
  month: "short",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kuala_Lumpur",
});

const unavailableMessage = computed(() => {
  switch (invite.value?.status) {
    case "used": return "This invite link has already been used. Each link works only once — ask for a new one.";
    case "expired": return "This invite link has expired. Ask for a new one.";
    case "revoked": return "This invite link was cancelled. Ask for a new one.";
    case "invalid": return "This invite link isn't valid. Check you copied the whole link.";
    default: return "";
  }
});

const passwordTooShort = computed(() => password.value.length > 0 && password.value.length < 10);
const passwordsDiffer = computed(() => confirmPassword.value.length > 0 && confirmPassword.value !== password.value);

async function register() {
  errorMessage.value = "";
  if (password.value !== confirmPassword.value) {
    errorMessage.value = "The two passwords don't match.";
    return;
  }

  submitting.value = true;
  try {
    await $fetch("/api/management/invites/accept", {
      method: "POST",
      body: { token: token.value, username: username.value, password: password.value },
    });
    await navigateTo("/management");
  } catch (error: unknown) {
    const data = typeof error === "object" && error !== null && "data" in error
      ? (error as { data?: { statusMessage?: string } }).data
      : undefined;
    errorMessage.value = data?.statusMessage ?? "Something went wrong. Please try again.";
  } finally {
    submitting.value = false;
  }
}

useSeoMeta({
  title: "Join the management console — NEX4",
  description: "Accept an invite to the NEX4 management console.",
  robots: "noindex, nofollow",
});
</script>

<template>
  <main class="register-page">
    <div class="mgmt-grid" aria-hidden="true" />
    <div class="mgmt-glow" aria-hidden="true" />

    <section class="register-card" aria-labelledby="register-title">
      <div class="register-card-inner">
        <NuxtLink to="/" class="mgmt-brand mgmt-enter" aria-label="Back to NEX4 home">
          <img src="/images/nex4-icon.png" alt="" />
          <span>NEX4</span>
        </NuxtLink>

        <div class="register-heading">
          <p class="mgmt-enter" style="--i: 1"><span /> You're invited</p>
          <h1 id="register-title" class="mgmt-enter" style="--i: 2">Join the <em>console</em></h1>
          <div class="mgmt-enter" style="--i: 3">Create your own sign-in for NEX4 system management.</div>
        </div>

        <p v-if="checkStatus === 'pending' || !invite" class="checking">Checking your invite…</p>

        <div v-else-if="invite.status !== 'pending'" class="unavailable" role="alert">
          {{ unavailableMessage }}
          <NuxtLink to="/management/login">Already have an account? Sign in</NuxtLink>
        </div>

        <form v-else @submit.prevent="register">
          <p class="invite-note">
            <template v-if="invite.label">Invite for <strong>{{ invite.label }}</strong> · </template>
            works once, until {{ expiryFormatter.format(new Date(invite.expiresAt)) }}
          </p>

          <label>
            Username
            <input
              v-model="username"
              name="username"
              type="text"
              autocomplete="username"
              autocapitalize="none"
              spellcheck="false"
              minlength="3"
              maxlength="100"
              placeholder="e.g. ali"
              required
              autofocus
            />
            <small>Letters, numbers, dot, dash or underscore.</small>
          </label>

          <label>
            Password
            <input v-model="password" name="new-password" type="password" autocomplete="new-password" minlength="10" required />
            <small :class="{ warn: passwordTooShort }">At least 10 characters.</small>
          </label>

          <label>
            Confirm password
            <input v-model="confirmPassword" name="confirm-password" type="password" autocomplete="new-password" required />
            <small v-if="passwordsDiffer" class="warn">Passwords don't match yet.</small>
          </label>

          <p v-if="errorMessage" class="error-message" role="alert">{{ errorMessage }}</p>

          <button type="submit" :disabled="submitting || passwordTooShort || passwordsDiffer">
            {{ submitting ? "Creating your account…" : "Create account & sign in" }}
            <span aria-hidden="true">→</span>
          </button>
        </form>
      </div>
    </section>
  </main>
</template>

<style scoped>
.register-page { position: relative; min-height: 100vh; display: grid; place-items: center; overflow: hidden; padding: 32px; background: #03050a; }
.register-card { position: relative; z-index: 1; width: min(100%, 470px); padding: 1px; overflow: hidden; border-radius: 25px; background: rgba(255,255,255,.1); box-shadow: 0 30px 90px rgba(0,0,0,.5); animation: mgmt-enter .9s var(--motion-ease) backwards; }
.register-card::before { content: ""; position: absolute; inset: -60%; background: conic-gradient(from 0deg, transparent 0 72%, rgba(221,168,18,.15) 80%, #dda812 90%, #fff1b8 94%, transparent 100%); animation: mgmt-spin 5s linear infinite; }
.register-card-inner { position: relative; padding: 36px; border-radius: 24px; background: linear-gradient(145deg, #121a2b, #070a12); box-shadow: inset 0 1px rgba(255,255,255,.06); }

.register-heading { margin: 40px 0 24px; }
.register-heading > p { display: flex; align-items: center; gap: 8px; margin-bottom: 13px; color: var(--nex4-text-secondary); font-size: 11px; font-weight: 700; letter-spacing: 1.4px; text-transform: uppercase; }
.register-heading > p span { width: 6px; height: 6px; border-radius: 50%; background: var(--nex4-green); box-shadow: 0 0 12px rgba(221,168,18,.75); animation: status-pulse 2.2s ease-in-out infinite; }
.register-heading h1 { font-family: "Manrope", sans-serif; font-size: 40px; font-weight: 600; line-height: 1.1; letter-spacing: -2px; }
.register-heading h1 em { font-style: normal; color: transparent; background: var(--nex4-gradient); background-clip: text; -webkit-background-clip: text; }
.register-heading > div { margin-top: 12px; color: var(--nex4-text-secondary); font-size: 14px; }

.checking { color: var(--nex4-text-muted); font-size: 14px; }
.unavailable { display: grid; gap: 14px; padding: 16px 18px; border: 1px solid rgba(248,113,113,.28); border-radius: 14px; background: rgba(127,29,29,.16); color: #fca5a5; font-size: 14px; line-height: 1.6; }
.unavailable a { color: var(--nex4-text); font-weight: 700; }

.invite-note { margin-bottom: 4px; padding: 10px 13px; border: 1px solid rgba(221,168,18,.22); border-radius: 11px; background: rgba(221,168,18,.06); color: var(--nex4-text-secondary); font-size: 13px; }
.invite-note strong { color: var(--nex4-text); }

form { display: grid; gap: 16px; }
label { display: grid; gap: 7px; color: var(--nex4-text-secondary); font-size: 13px; font-weight: 700; transition: color .2s ease; }
label:focus-within { color: var(--nex4-gold); }
label small { color: var(--nex4-text-muted); font-size: 12px; font-weight: 500; }
label small.warn { color: #fca5a5; }
input { width: 100%; min-height: 50px; padding: 0 15px; border: 1px solid rgba(255,255,255,.12); border-radius: 12px; outline: none; background: rgba(3,5,10,.62); color: var(--nex4-text); font-size: 15px; transition: border-color .2s ease, box-shadow .2s ease, background .2s ease; }
input:hover { border-color: rgba(255,255,255,.22); }
input:focus { border-color: var(--nex4-green); background: rgba(3,5,10,.9); box-shadow: 0 0 0 4px rgba(221,168,18,.12); }
form button { min-height: 52px; display: flex; align-items: center; justify-content: space-between; margin-top: 4px; padding: 0 18px; border: 0; border-radius: 12px; background: var(--nex4-green); color: var(--nex4-navy); font-size: 14px; font-weight: 800; cursor: pointer; transition: background .25s ease, box-shadow .25s ease, translate .25s var(--motion-ease); }
form button span { transition: transform var(--motion-fast) var(--motion-ease); }
form button:hover:not(:disabled) { translate: 0 -2px; background: var(--nex4-green-bright); box-shadow: 0 14px 34px rgba(221,168,18,.24); }
form button:hover:not(:disabled) span { transform: translateX(5px); }
form button:disabled { cursor: not-allowed; opacity: .55; }
.error-message { padding: 10px 13px; border: 1px solid rgba(248,113,113,.28); border-radius: 10px; background: rgba(127,29,29,.16); color: #fca5a5; font-size: 13px; }

@media (max-width: 520px) {
  .register-page { padding: 16px; }
  .register-card-inner { padding: 26px 22px; }
  .register-heading { margin-top: 34px; }
}
</style>
