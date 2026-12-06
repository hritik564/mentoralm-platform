/** Private academic uploads are default-off in Production. */
export function privateUploadsEnabled(
  env: Record<string, string | undefined> = process.env,
) {
  const configured = env.MENTORALM_PRIVATE_UPLOADS_ENABLED;
  if (configured === 'false') return false;
  if (configured === 'true') return true;
  return env.MENTORALM_ENV !== 'production' && env.NODE_ENV !== 'production';
}

export function fileSubmissionAllowed(
  kind: 'TEXT' | 'FILE' | 'TEXT_AND_FILE',
  env: Record<string, string | undefined> = process.env,
) {
  return kind === 'TEXT' || privateUploadsEnabled(env);
}
