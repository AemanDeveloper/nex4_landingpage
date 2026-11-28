export default defineEventHandler(async (event) => {
  const path = getRequestURL(event).pathname;
  const isManagementPage =
    path === "/management" ||
    (path.startsWith("/management/") &&
      path !== "/management/login" &&
      path !== "/management/register");
  const isProtectedApi =
    path.startsWith("/api/management/") &&
    ![
      "/api/management/login",
      "/api/management/session",
      // An invite link is the credential for these two.
      "/api/management/invites/check",
      "/api/management/invites/accept",
    ].includes(path);

  if (!isManagementPage && !isProtectedApi) return;
  if (await hasValidManagementSession(event)) return;

  if (isProtectedApi) {
    throw createError({ statusCode: 401, statusMessage: "Authentication required" });
  }

  return sendRedirect(event, "/management/login", 302);
});
