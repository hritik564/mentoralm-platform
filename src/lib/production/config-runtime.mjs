// Canonical runtime validator: plain ESM so the startup guard needs no TypeScript loader.
export class ConfigurationError extends Error {
  fields;
  constructor(fields) {
    super(`Invalid platform configuration: ${fields.join(', ')}.`);
    this.fields = fields;
    this.name = 'ConfigurationError';
  }
}
export const approvedOrigins = {
  NEXT_PUBLIC_SITE_URL: 'https://mentoralm.com',
  NEXT_PUBLIC_LMS_ORIGIN: 'https://students.mentoralm.com',
  NEXT_PUBLIC_ADMIN_ORIGIN: 'https://admin.mentoralm.com',
};
export function isHostedEnvironment(mode) {
  return mode === 'production' || mode === 'staging';
}
export function platformEnvironment(env = process.env) {
  if (
    ['local', 'test', 'staging', 'production'].includes(env.MENTORALM_ENV || '')
  )
    return env.MENTORALM_ENV;
  if (!env.MENTORALM_ENV && env.NODE_ENV !== 'production') return 'local';
  throw new ConfigurationError(['MENTORALM_ENV']);
}
const loopback = (host) => ['localhost', '127.0.0.1', '[::1]'].includes(host);
function mobileAcceptanceDatabase(value, env) {
  try {
    const u = new URL(value || '');
    return (
      env.MOBILE_ACCEPTANCE_MODE === '1' &&
      env.ALLOW_MOBILE_LMS_TESTS === '1' &&
      ['postgres:', 'postgresql:'].includes(u.protocol) &&
      u.hostname === '127.0.0.1' &&
      u.port === '5435' &&
      decodeURIComponent(u.username) === 'mentoralm_mobile_app' &&
      Boolean(u.password) &&
      decodeURIComponent(u.pathname.slice(1)) === 'mentoralm_mobile_test' &&
      !u.hash &&
      [...u.searchParams].every(
        ([key, param]) => key === 'schema' && param === 'public',
      ) &&
      (!u.searchParams.has('schema') ||
        u.searchParams.getAll('schema').length === 1)
    );
  } catch {
    return false;
  }
}
export function productionDatabaseUrl(value, expected) {
  try {
    const u = new URL(value || '');
    if (
      !expected ||
      !/^[a-zA-Z][a-zA-Z0-9_]{0,62}$/.test(expected) ||
      /(?:_dev$|_test$)/i.test(expected) ||
      !['postgres:', 'postgresql:'].includes(u.protocol) ||
      !u.hostname ||
      loopback(u.hostname) ||
      /^127\./.test(u.hostname) ||
      ['0.0.0.0', '[::]'].includes(u.hostname) ||
      /^\[::ffff:7f[0-9a-f]{2}:/i.test(u.hostname) ||
      u.hostname.endsWith('.localhost') ||
      !u.username ||
      !u.password ||
      u.hash ||
      decodeURIComponent(u.pathname.slice(1)) !== expected ||
      u.searchParams.get('sslmode') !== 'require' ||
      u.searchParams.get('sslaccept') !== 'strict' ||
      (u.searchParams.has('schema') &&
        u.searchParams.get('schema') !== 'public')
    )
      throw Error();
    const seen = new Set();
    for (const [k] of u.searchParams) {
      if (!['schema', 'sslmode', 'sslaccept'].includes(k) || seen.has(k))
        throw Error();
      seen.add(k);
    }
    return u;
  } catch {
    throw new ConfigurationError(['production database']);
  }
}
export function validateEnvironment(env = process.env) {
  const mode = platformEnvironment(env),
    failures = [];
  if (mode === 'production') {
    if (
      env.MENTORALM_PRIVATE_UPLOADS_ENABLED !== undefined &&
      !['true', 'false'].includes(env.MENTORALM_PRIVATE_UPLOADS_ENABLED)
    )
      failures.push('MENTORALM_PRIVATE_UPLOADS_ENABLED');
    for (const [key, value] of Object.entries(approvedOrigins))
      if (env[key] !== value) failures.push(key);
    if (
      !/^pk_live_[a-zA-Z0-9_=+-]+$/.test(
        env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || '',
      )
    )
      failures.push('NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY');
    try {
      const encoded = (env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || '').slice(
        'pk_live_'.length,
      );
      if (atob(encoded) !== 'clerk.mentoralm.com$')
        failures.push('Clerk Production primary domain');
    } catch {
      failures.push('Clerk Production primary domain');
    }
    if (env.NODE_ENV && env.NODE_ENV !== 'production')
      failures.push('production NODE_ENV');
    for (const key of [
      'PGHOST',
      'PGPORT',
      'PGDATABASE',
      'PGUSER',
      'PGPASSWORD',
      'PGOPTIONS',
    ])
      if (env[key]) failures.push('unexpected PG override');
    if (!/^sk_live_[a-zA-Z0-9]+$/.test(env.CLERK_SECRET_KEY || ''))
      failures.push('CLERK_SECRET_KEY');
    try {
      productionDatabaseUrl(env.DATABASE_URL, env.PRODUCTION_DATABASE_NAME);
    } catch {
      failures.push('DATABASE_URL / PRODUCTION_DATABASE_NAME');
    }
    if (env.TEST_DATABASE_URL || env.ALLOW_DATABASE_TESTS === '1')
      failures.push('test configuration forbidden');
    for (const key of [
      'LMS_FILES_ROOT',
      'LMS_SUBMISSIONS_ROOT',
      'RESOURCE_FILES_ROOT',
    ])
      if (env[key]) failures.push(`${key}: local filesystem forbidden`);
    if (
      (env.CLERK_DEBUG && !['0', 'false'].includes(env.CLERK_DEBUG)) ||
      (env.NEXT_PUBLIC_CLERK_DEBUG &&
        !['0', 'false'].includes(env.NEXT_PUBLIC_CLERK_DEBUG)) ||
      env.NODE_TLS_REJECT_UNAUTHORIZED === '0' ||
      env.PGSSLMODE === 'disable'
    )
      failures.push('unsafe debug/TLS override');
    if (
      env.REFERRAL_APP_ORIGIN &&
      env.REFERRAL_APP_ORIGIN !== approvedOrigins.NEXT_PUBLIC_SITE_URL
    )
      failures.push('REFERRAL_APP_ORIGIN');
  } else if (mode === 'staging') {
    const origin = env.STAGING_PUBLIC_ORIGIN || '';
    let originUrl;
    try {
      originUrl = new URL(origin);
      if (
        originUrl.protocol !== 'https:' ||
        originUrl.username ||
        originUrl.password ||
        originUrl.pathname !== '/' ||
        originUrl.search ||
        originUrl.hash ||
        originUrl.hostname !== 'staging.mentoralm.com' ||
        env.STAGING_PUBLIC_HOST !== originUrl.hostname
      )
        throw Error();
    } catch {
      failures.push('STAGING_PUBLIC_ORIGIN');
    }
    if (env.NODE_ENV !== 'production') failures.push('staging NODE_ENV');
    if (env.NEXT_PUBLIC_SITE_URL !== origin)
      failures.push('NEXT_PUBLIC_SITE_URL');
    if (env.NEXT_PUBLIC_LMS_ORIGIN || env.NEXT_PUBLIC_ADMIN_ORIGIN)
      failures.push('staging uses same-origin path routing');
    const publishable = env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY || '';
    let clerkFrontend = '';
    try {
      const encoded = publishable.slice('pk_test_'.length);
      clerkFrontend = atob(encoded).replace(/\$$/, '');
    } catch {
      // Report only the configuration category below.
    }
    if (
      !/^pk_test_[A-Za-z0-9_=+-]+$/.test(publishable) ||
      !/^[a-z0-9.-]+\.accounts\.dev$/i.test(clerkFrontend) ||
      !env.STAGING_PRODUCTION_CLERK_FRONTEND_API ||
      !/^[a-z0-9.-]+$/i.test(env.STAGING_PRODUCTION_CLERK_FRONTEND_API) ||
      clerkFrontend === env.STAGING_PRODUCTION_CLERK_FRONTEND_API.toLowerCase()
    )
      failures.push('staging Clerk Development identity');
    if (!/^sk_test_[A-Za-z0-9]+$/.test(env.CLERK_SECRET_KEY || ''))
      failures.push('CLERK_SECRET_KEY');
    if (env.PRODUCTION_DATABASE_NAME || env.MIGRATION_DATABASE_URL)
      failures.push('Production database configuration forbidden');
    const stagingDatabase = env.STAGING_DATABASE_NAME || '';
    try {
      const db = neonDirectUrl(env.DATABASE_URL, stagingDatabase);
      if (
        !/^mentoralm_staging$/.test(stagingDatabase) ||
        db.hostname !== (env.STAGING_DATABASE_HOST || '').toLowerCase() ||
        db.hostname ===
          (env.STAGING_PRODUCTION_DATABASE_HOST || '').toLowerCase()
      )
        failures.push('isolated staging Neon database');
    } catch {
      failures.push('isolated staging Neon database');
    }
    if (
      !env.STAGING_PRODUCTION_DATABASE_HOST ||
      !/^[a-z0-9.-]+$/i.test(env.STAGING_PRODUCTION_DATABASE_HOST) ||
      !env.STAGING_DATABASE_HOST ||
      !/^[a-z0-9.-]+$/i.test(env.STAGING_DATABASE_HOST)
    )
      failures.push('STAGING_PRODUCTION_DATABASE_HOST');
    if (env.TEST_DATABASE_URL || env.ALLOW_DATABASE_TESTS === '1')
      failures.push('test database configuration forbidden');
    if (env.STAGING_SYNTHETIC_DATA_ONLY !== '1')
      failures.push('STAGING_SYNTHETIC_DATA_ONLY');
    for (const key of [
      'PGHOST',
      'PGPORT',
      'PGDATABASE',
      'PGUSER',
      'PGPASSWORD',
      'PGOPTIONS',
      'LMS_FILES_ROOT',
      'LMS_SUBMISSIONS_ROOT',
      'RESOURCE_FILES_ROOT',
      'RAZORPAY_KEY_ID',
      'RAZORPAY_KEY_SECRET',
      'RAZORPAY_ACCOUNT_ID',
      'RAZORPAY_WEBHOOK_SECRET',
      'RAZORPAY_PREVIOUS_WEBHOOK_SECRET',
      'MARKETPLACE_OPERATOR_CLERK_ID',
      'STAGING_MIGRATION_DATABASE_URL',
    ])
      if (env[key]) failures.push(`${key} forbidden in staging`);
    if (
      (env.CLERK_DEBUG && !['0', 'false'].includes(env.CLERK_DEBUG)) ||
      (env.NEXT_PUBLIC_CLERK_DEBUG &&
        !['0', 'false'].includes(env.NEXT_PUBLIC_CLERK_DEBUG)) ||
      env.NODE_TLS_REJECT_UNAUTHORIZED === '0' ||
      env.PGSSLMODE === 'disable'
    )
      failures.push('unsafe staging debug/TLS override');
    for (const key of Object.keys(env))
      if (
        key.startsWith('PRODUCTION_') &&
        !['PRODUCTION_DATABASE_HOST_DENYLIST'].includes(key) &&
        env[key]
      )
        failures.push(`${key} forbidden in staging`);
    if (
      env.STAGING_REPLIT_HOST &&
      !/^[a-z0-9][a-z0-9-]{0,61}[a-z0-9]\.replit\.app$/.test(
        env.STAGING_REPLIT_HOST,
      )
    )
      failures.push('STAGING_REPLIT_HOST');
    const storageKeys = [
      env.PRIVATE_STORAGE_PROVIDER,
      env.PRIVATE_STORAGE_ENDPOINT,
      env.PRIVATE_STORAGE_REGION,
      env.PRIVATE_STORAGE_BUCKET,
      env.PRIVATE_STORAGE_ACCESS_KEY_ID,
      env.PRIVATE_STORAGE_SECRET_ACCESS_KEY,
      env.STAGING_STORAGE_HOST,
      env.STAGING_PRODUCTION_STORAGE_HOST,
      env.STAGING_STORAGE_BUCKET,
      env.STAGING_PRODUCTION_STORAGE_BUCKET,
    ];
    try {
      const endpoint = new URL(env.PRIVATE_STORAGE_ENDPOINT || '');
      if (
        env.PRIVATE_STORAGE_PROVIDER !== 's3-compatible' ||
        storageKeys.some((value) => !value) ||
        endpoint.protocol !== 'https:' ||
        endpoint.username ||
        endpoint.password ||
        endpoint.search ||
        endpoint.hash ||
        endpoint.pathname !== '/' ||
        endpoint.hostname !== (env.STAGING_STORAGE_HOST || '').toLowerCase() ||
        endpoint.hostname ===
          (env.STAGING_PRODUCTION_STORAGE_HOST || '').toLowerCase() ||
        env.PRIVATE_STORAGE_BUCKET !== env.STAGING_STORAGE_BUCKET ||
        env.PRIVATE_STORAGE_BUCKET === env.STAGING_PRODUCTION_STORAGE_BUCKET ||
        !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/i.test(
          env.PRIVATE_STORAGE_BUCKET || '',
        ) ||
        !/^[a-z0-9-]{2,32}$/i.test(env.PRIVATE_STORAGE_REGION || '') ||
        !env.PRIVATE_STORAGE_ACCESS_KEY_ID ||
        !env.PRIVATE_STORAGE_SECRET_ACCESS_KEY
      )
        throw Error();
    } catch {
      failures.push('isolated staging private object storage');
    }
  } else {
    if (
      env.CLERK_SECRET_KEY?.startsWith('sk_live_') ||
      env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY?.startsWith('pk_live_')
    )
      failures.push('live Clerk forbidden');
    if (env.DATABASE_URL) {
      try {
        const u = new URL(env.DATABASE_URL);
        const schema = u.searchParams.get('schema');
        if (
          u.hash ||
          [...u.searchParams.keys()].some((k) => k !== 'schema') ||
          (schema &&
            (mode === 'local'
              ? schema !== 'public'
              : !/^d4_[a-f0-9]{24}$/.test(schema)))
        )
          failures.push('local/test connection overrides');
        const mobileAcceptance =
          mode === 'local' && mobileAcceptanceDatabase(env.DATABASE_URL, env);
        if (
          !['postgres:', 'postgresql:'].includes(u.protocol) ||
          !(
            loopback(u.hostname) ||
            /^127\./.test(u.hostname) ||
            ['0.0.0.0', '[::]'].includes(u.hostname) ||
            /^\[::ffff:7f[0-9a-f]{2}:/i.test(u.hostname)
          ) ||
          (mode === 'local' && !mobileAcceptance
            ? u.pathname !== '/mentoralm_dev'
            : mode === 'local'
              ? false
              : !/^\/[a-zA-Z0-9_-]+_test$/.test(u.pathname))
        )
          failures.push('local/test DATABASE_URL boundary');
      } catch {
        failures.push('DATABASE_URL');
      }
    }
  }
  const integer = (name, fallback, min, max) => {
    const raw = env[name];
    if (
      raw !== undefined &&
      (!/^\d+$/.test(raw) || Number(raw) < min || Number(raw) > max)
    )
      failures.push(name);
    return raw === undefined ? fallback : Number(raw);
  };
  const poolMax = integer('DATABASE_POOL_MAX', 8, 1, 30);
  const connectTimeout = integer(
    'DATABASE_CONNECT_TIMEOUT_MS',
    5000,
    1000,
    10000,
  );
  const idleTimeout = integer('DATABASE_IDLE_TIMEOUT_MS', 10000, 1000, 60000);
  if (mode === 'production') {
    if (env.RATE_LIMIT_BACKEND && env.RATE_LIMIT_BACKEND !== 'upstash')
      failures.push('RATE_LIMIT_BACKEND');
    try {
      neonDirectUrl(env.DATABASE_URL, env.PRODUCTION_DATABASE_NAME);
      if (env.MIGRATION_DATABASE_URL) {
        const app = neonDirectUrl(
          env.DATABASE_URL,
          env.PRODUCTION_DATABASE_NAME,
        );
        const migration = neonDirectUrl(
          env.MIGRATION_DATABASE_URL,
          env.PRODUCTION_DATABASE_NAME,
        );
        if (
          app.hostname !== migration.hostname ||
          (app.port || '5432') !== (migration.port || '5432')
        )
          failures.push('migration/runtime endpoint mismatch');
      }
    } catch {
      failures.push('Neon direct Singapore endpoint');
    }
    if (
      env.REPLIT_BOOTSTRAP_HOST &&
      !/^[a-z0-9][a-z0-9-]{0,61}[a-z0-9]\.replit\.app$/.test(
        env.REPLIT_BOOTSTRAP_HOST,
      )
    )
      failures.push('REPLIT_BOOTSTRAP_HOST');
    if (env.UPSTASH_REDIS_REST_URL || env.UPSTASH_REDIS_REST_TOKEN) {
      try {
        upstashConfiguration(env);
      } catch {
        failures.push('Upstash configuration');
      }
    }
    if (
      env.PRIVATE_STORAGE_PROVIDER ||
      env.PRIVATE_STORAGE_ENDPOINT ||
      env.PRIVATE_STORAGE_REGION ||
      env.PRIVATE_STORAGE_BUCKET ||
      env.PRIVATE_STORAGE_ACCESS_KEY_ID ||
      env.PRIVATE_STORAGE_SECRET_ACCESS_KEY ||
      env.PRODUCTION_STORAGE_HOST ||
      env.PRODUCTION_STORAGE_BUCKET
    ) {
      try {
        const endpoint = new URL(env.PRIVATE_STORAGE_ENDPOINT || '');
        if (
          env.PRIVATE_STORAGE_PROVIDER !== 's3-compatible' ||
          endpoint.protocol !== 'https:' ||
          endpoint.username ||
          endpoint.password ||
          endpoint.search ||
          endpoint.hash ||
          endpoint.pathname !== '/' ||
          endpoint.hostname !==
            (env.PRODUCTION_STORAGE_HOST || '').toLowerCase() ||
          env.PRIVATE_STORAGE_BUCKET !== env.PRODUCTION_STORAGE_BUCKET ||
          !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/i.test(
            env.PRIVATE_STORAGE_BUCKET || '',
          ) ||
          !/^[a-z0-9-]{2,32}$/i.test(env.PRIVATE_STORAGE_REGION || '') ||
          !env.PRIVATE_STORAGE_ACCESS_KEY_ID ||
          !env.PRIVATE_STORAGE_SECRET_ACCESS_KEY
        )
          throw Error();
      } catch {
        failures.push('Production private object storage');
      }
    }
  } else if (mode === 'staging') {
    if (env.RATE_LIMIT_BACKEND !== 'upstash')
      failures.push('RATE_LIMIT_BACKEND');
    try {
      const db = new URL(env.UPSTASH_REDIS_REST_URL || '');
      if (
        db.hostname !== (env.STAGING_UPSTASH_REDIS_HOST || '').toLowerCase() ||
        db.hostname ===
          (env.STAGING_PRODUCTION_UPSTASH_REDIS_HOST || '').toLowerCase()
      )
        throw Error();
      upstashConfiguration(env);
    } catch {
      failures.push('isolated staging Upstash configuration');
    }
    if (
      !env.STAGING_UPSTASH_REDIS_HOST ||
      !/^[a-z0-9.-]+\.upstash\.io$/i.test(env.STAGING_UPSTASH_REDIS_HOST) ||
      !env.STAGING_PRODUCTION_UPSTASH_REDIS_HOST ||
      !/^[a-z0-9.-]+\.upstash\.io$/i.test(
        env.STAGING_PRODUCTION_UPSTASH_REDIS_HOST,
      )
    )
      failures.push('staging Upstash resource identities');
    if (
      env.STAGING_HTTPS_CONFIRMED &&
      !['0', '1'].includes(env.STAGING_HTTPS_CONFIRMED)
    )
      failures.push('STAGING_HTTPS_CONFIRMED');
  } else {
    if (env.RATE_LIMIT_BACKEND && env.RATE_LIMIT_BACKEND !== 'process-local')
      failures.push('RATE_LIMIT_BACKEND');
    if (
      env.UPSTASH_REDIS_REST_URL ||
      env.UPSTASH_REDIS_REST_TOKEN ||
      env.BETTER_STACK_INGEST_URL ||
      env.BETTER_STACK_SOURCE_TOKEN ||
      env.REPLIT_BOOTSTRAP_HOST ||
      env.PRIVATE_STORAGE_PROVIDER ||
      env.PRIVATE_STORAGE_ENDPOINT ||
      env.PRIVATE_STORAGE_REGION ||
      env.PRIVATE_STORAGE_BUCKET ||
      env.PRIVATE_STORAGE_ACCESS_KEY_ID ||
      env.PRIVATE_STORAGE_SECRET_ACCESS_KEY
    )
      failures.push(
        'Production provider configuration forbidden in local/test',
      );
  }
  if (
    env.PRODUCTION_HTTPS_CONFIRMED &&
    !['0', '1'].includes(env.PRODUCTION_HTTPS_CONFIRMED)
  )
    failures.push('PRODUCTION_HTTPS_CONFIRMED');
  if (failures.length) throw new ConfigurationError(failures);
  return { mode, poolMax, connectTimeout, idleTimeout };
}

/** Direct Neon endpoint only: no transaction pooler and no endpoint/region inference. */
export function neonDirectUrl(value, expected) {
  const u = productionDatabaseUrl(value, expected);
  if (
    !/^ep-[a-z0-9-]+\.(?:c-[0-9]+\.)?ap-southeast-1\.aws\.neon\.tech$/.test(
      u.hostname,
    ) ||
    u.hostname.split('.')[0].endsWith('-pooler') ||
    (u.port && u.port !== '5432') ||
    expected === 'postgres'
  )
    throw new ConfigurationError(['Neon direct Singapore endpoint']);
  return u;
}
export function upstashConfiguration(env = process.env) {
  const u = new URL(env.UPSTASH_REDIS_REST_URL || '');
  const token = env.UPSTASH_REDIS_REST_TOKEN || '';
  if (
    !isHostedEnvironment(env.MENTORALM_ENV) ||
    (env.RATE_LIMIT_BACKEND && env.RATE_LIMIT_BACKEND !== 'upstash') ||
    u.protocol !== 'https:' ||
    !/^[a-z0-9-]+\.upstash\.io$/.test(u.hostname) ||
    u.port ||
    u.username ||
    u.password ||
    u.search ||
    u.hash ||
    u.pathname !== '/' ||
    !token ||
    token.length > 4096 ||
    /\s/.test(token)
  )
    throw new ConfigurationError(['Upstash configuration']);
  return { url: u.origin, token };
}
