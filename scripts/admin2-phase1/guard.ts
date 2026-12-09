const approvedMigrations = [
  '20261207120000_admin2_program_metadata',
  '20261207150000_admin2_phase1_batch_sessions',
] as const;

export function assertLocalDevelopmentEnvironment(
  env: Record<string, string | undefined>,
  callerEnvironment: string | undefined,
) {
  if (
    env.MENTORALM_ENV !== 'local' ||
    callerEnvironment !== 'development' ||
    env.REPLIT_DEPLOYMENT === '1' ||
    env.CI ||
    env.VERCEL ||
    env.NETLIFY ||
    env.RENDER ||
    env.FLY_APP_NAME
  )
    throw Error('Local Development environment required.');
  if (
    !env.CLERK_SECRET_KEY?.startsWith('sk_test_') ||
    !env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.startsWith('pk_test_')
  )
    throw Error('Clerk Development configuration required.');
}

export function validateLoopbackDatabaseUrl(
  value: string | undefined,
  expectedDatabase: string,
  expectedPort: string,
  expectedRole?: string,
) {
  let url: URL;
  try {
    url = new URL(value || '');
  } catch {
    throw Error(`${expectedDatabase} is not a local PostgreSQL URL.`);
  }
  const host = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname);
  if (
    !host ||
    !['postgres:', 'postgresql:'].includes(url.protocol) ||
    url.port !== expectedPort ||
    decodeURIComponent(url.pathname.slice(1)) !== expectedDatabase ||
    (expectedRole !== undefined &&
      decodeURIComponent(url.username) !== expectedRole) ||
    url.hash ||
    [...url.searchParams].some(
      ([key, value]) => key !== 'schema' || value !== 'public',
    )
  )
    throw Error(
      `${expectedDatabase} must use the isolated loopback PostgreSQL target.`,
    );
  return url.toString();
}

/** Require the untouched release prefix and only a suffix of its two Admin migrations. */
export function assertAdmin2MigrationBaseline(
  appliedCount: number,
  manifestNames: readonly string[],
) {
  const firstApprovedIndex = manifestNames.indexOf(approvedMigrations[0]);
  if (firstApprovedIndex < 0 || appliedCount < firstApprovedIndex)
    throw Error(
      'Test database is missing the verified historical migration baseline.',
    );
}

export function assertApprovedAdmin2PendingMigrations(
  pendingNames: readonly string[],
) {
  if (pendingNames.length > approvedMigrations.length)
    throw Error(
      'Only the two approved Admin 2.0 release migrations may be pending.',
    );
  const expectedSuffix = approvedMigrations.slice(
    approvedMigrations.length - pendingNames.length,
  );
  if (!expectedSuffix.every((name, index) => name === pendingNames[index]))
    throw Error(
      'Only an ordered suffix of the two approved Admin migrations may be pending.',
    );
}
