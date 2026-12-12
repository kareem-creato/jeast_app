/**
 * Minimal shape shared by every account lookup that can mint or validate a
 * session. The registration OTP columns are the durable marker that an account
 * was created through a self-registration flow and still owes email proof.
 *
 * Admin-provisioned accounts and faculty accounts released by the institution's
 * approval workflow intentionally have emailVerified=false with no outstanding
 * challenge: approval, not the personal-email OTP, is their gate. Verified
 * accounts that later request an email OTP also remain usable because their
 * emailVerified flag is already true.
 */
export type EmailVerificationState = {
  emailVerified?: boolean | null;
  emailOtpHash?: string | null;
  emailOtpExpires?: Date | null;
};

export function hasPendingEmailVerification(
  account: EmailVerificationState | null | undefined,
): boolean {
  if (!account) return false;
  return (
    account.emailVerified === false &&
    (Boolean(account.emailOtpHash) || Boolean(account.emailOtpExpires))
  );
}
