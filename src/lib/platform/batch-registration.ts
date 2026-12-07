/** Public Batch admission remains closed in hosted environments until legal/release gates pass. */
export function batchRegistrationEnabled(
  env: Record<string, string | undefined> = process.env,
) {
  return (
    env.MENTORALM_ENV !== 'production' &&
    env.MENTORALM_ENV !== 'staging' &&
    env.NODE_ENV !== 'production' &&
    env.MENTORALM_BATCH_REGISTRATION_ENABLED !== 'false'
  );
}
