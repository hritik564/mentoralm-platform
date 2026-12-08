import { spawn } from 'node:child_process';
import { validateEnvironment } from '../../src/lib/production/config-runtime.mjs';

try {
  if (validateEnvironment().mode !== 'staging') throw Error();
  const child = spawn(process.execPath, ['scripts/production/start.mjs'], {
    stdio: 'inherit',
    env: process.env,
  });
  child.on('error', () => {
    console.error(JSON.stringify({ result: 'STAGING_START_FAILED' }));
    process.exitCode = 1;
  });
  child.on('exit', (code) => {
    process.exitCode = code ?? 1;
  });
} catch {
  console.error(JSON.stringify({ result: 'STAGING_START_REFUSED' }));
  process.exitCode = 1;
}
