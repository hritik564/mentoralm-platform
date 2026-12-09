import {
  assertLocalEnvironment,
  validateTargetUrl,
  type LocalDatabaseEnvironment,
} from '../local-database/preflight-core';

export type DevelopmentWelcomeWorkerEnvironment = LocalDatabaseEnvironment & {
  RESEND_API_KEY?: string;
  RESEND_WELCOME_TEMPLATE_ID?: string;
};

export function assertDevelopmentWelcomeWorkerReady(
  env: DevelopmentWelcomeWorkerEnvironment,
  args: readonly string[],
) {
  if (args.length !== 1 || args[0] !== '--confirm-development')
    throw new Error(
      'Development worker requires the exact --confirm-development flag.',
    );
  if (env.NODE_ENV !== 'development')
    throw new Error('Development worker requires NODE_ENV=development.');

  assertLocalEnvironment(env, 'dev');
  const databaseUrl = validateTargetUrl(env.DATABASE_URL, 'dev');
  if (decodeURIComponent(databaseUrl.username) !== 'mentoralm_dev_app')
    throw new Error(
      'Development worker requires the non-elevated mentoralm_dev_app role.',
    );
  if (!env.RESEND_API_KEY?.trim() || !env.RESEND_WELCOME_TEMPLATE_ID?.trim())
    throw new Error(
      'Development worker requires Development Resend credentials and template configuration.',
    );
}
