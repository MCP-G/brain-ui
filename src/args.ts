// Command-line options shared by the server and the static build.
import { resolve } from 'node:path';

export function arg(name: string, fallback: string): string {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

export function vaultArg(): string {
  const vault = arg('vault', process.env.BRAIN_VAULT ?? '');
  if (!vault) {
    console.error('Which vault? Pass --vault <folder> or set BRAIN_VAULT. To look around first: npm run demo');
    process.exit(2);
  }
  return resolve(vault);
}
