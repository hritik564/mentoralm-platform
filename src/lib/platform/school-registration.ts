/** Real student onboarding stays closed in hosted environments until its release gates pass. */
export function schoolRegistrationEnabled(
  env: Record<string, string | undefined> = process.env,
) {
  if (
    env.MENTORALM_ENV === 'production' ||
    env.MENTORALM_ENV === 'staging' ||
    env.NODE_ENV === 'production'
  )
    return false;
  return env.MENTORALM_SCHOOL_REGISTRATION_ENABLED !== 'false';
}

/** When closed, allow only revocation or rejection operations that cannot onboard a student. */
export function schoolRegistrationAdminMutationAllowed(
  path: string[],
  body: unknown,
  enabled: boolean,
) {
  if (enabled) return true;
  if (
    (path.length === 3 && path[2] === 'close') ||
    (path.length === 4 && ['invitations', 'sponsors'].includes(path[2]))
  )
    return true;
  return (
    path.length === 4 &&
    path[2] === 'applications' &&
    !!body &&
    typeof body === 'object' &&
    !Array.isArray(body) &&
    (body as Record<string, unknown>).action === 'REJECT'
  );
}
