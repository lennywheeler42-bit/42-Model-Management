// Staff sign in only with an agency address (owner, 2026-12-30). The database
// enforces this (migration 048, is_staff_email); these checks give a clear message
// and a second layer. Talent logins use /portal and any email. Pure: unit-tested.
export const STAFF_EMAIL_DOMAIN = "42modelmanagement.com";
export const STAFF_EMAIL_MESSAGE = `Staff sign-in is only for @${STAFF_EMAIL_DOMAIN} emails.`;

export function isStaffEmail(email: string | null | undefined) {
  const parts = (email ?? "").toLowerCase().split("@");
  return parts.length === 2 && /^\S+$/.test(parts[0]) && parts[1] === STAFF_EMAIL_DOMAIN;
}
