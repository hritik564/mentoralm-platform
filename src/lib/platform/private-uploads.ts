/** Private academic uploads are default-off in Production. */
export function privateUploadsEnabled(
  env: Record<string, string | undefined> = process.env,
) {
  const configured = env.MENTORALM_PRIVATE_UPLOADS_ENABLED;
  // The core-only launch cannot enable private files from an environment toggle.
  // Keep the switch available for non-hosted development only.
  if (
    env.MENTORALM_ENV === 'production' ||
    env.MENTORALM_ENV === 'staging' ||
    env.NODE_ENV === 'production'
  )
    return false;
  if (configured === 'false') return false;
  if (configured === 'true') return true;
  return true;
}

export function fileSubmissionAllowed(
  kind: 'TEXT' | 'FILE' | 'TEXT_AND_FILE',
  env: Record<string, string | undefined> = process.env,
) {
  return kind === 'TEXT' || privateUploadsEnabled(env);
}
