// @ts-check
import { resolve } from 'node:path';

const logLevels = new Set(['trace', 'debug', 'info', 'warn', 'error', 'fatal', 'silent']);

/** @param {NodeJS.ProcessEnv} [environment] */
export function loadConfig(environment = process.env) {
  const portText = environment.PORT ?? '4318';
  if (typeof portText !== 'string' || !/^\d+$/.test(portText)) {
    throw new Error('Invalid PORT: expected an integer from 0 to 65535.');
  }
  const port = Number(portText);
  if (!Number.isSafeInteger(port) || port < 0 || port > 65535) {
    throw new Error('Invalid PORT: expected an integer from 0 to 65535.');
  }

  const host = environment.HOST ?? '127.0.0.1';
  if (typeof host !== 'string' || !host.trim() || host.includes('\0')) {
    throw new Error('Invalid HOST: expected a non-empty hostname or IP address.');
  }

  const dataDirectory = environment.DATA_DIR ?? '.data';
  if (typeof dataDirectory !== 'string' || !dataDirectory.trim() || dataDirectory.includes('\0')) {
    throw new Error('Invalid DATA_DIR: expected a non-empty directory path.');
  }

  const logLevel = environment.LOG_LEVEL ?? 'info';
  if (typeof logLevel !== 'string' || !logLevels.has(logLevel)) {
    throw new Error('Invalid LOG_LEVEL: choose trace, debug, info, warn, error, fatal, or silent.');
  }

  /** @param {string} name @param {number} fallback */
  const generationLimit = (name, fallback) => {
    const value = environment[name] ?? String(fallback);
    const active = name === 'GENERATION_MAX_ACTIVE' || name === 'AUDIO_MAX_ACTIVE';
    if (typeof value !== 'string' || !/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) ||
      Number(value) < (active ? 1 : 0)) {
      throw new Error(`Invalid ${name}: expected a non-negative safe integer${active ? ' greater than zero' : ''}.`);
    }
    return Number(value);
  };
  const generationMaxActive = generationLimit('GENERATION_MAX_ACTIVE', 4);
  const generationMaxQueued = generationLimit('GENERATION_MAX_QUEUED', 16);
  // Audio jobs (D24, K73): their own bounds beside the text attempts. At most
  // two speech calls at once by default, within the lower ElevenLabs plans'
  // limit on concurrent requests; raise it to the account's plan.
  const audioMaxActive = generationLimit('AUDIO_MAX_ACTIVE', 2);
  const audioMaxQueued = generationLimit('AUDIO_MAX_QUEUED', 32);
  const diagnosticBudgetBytes = generationLimit('DIAGNOSTIC_BUDGET_BYTES', 256 * 1024 * 1024);
  // References and routing (D385): German cards are written from dictionary
  // entries, by OPENCODE_FALLBACK_MODEL when the lookups they need find nothing.
  // VOCABULARIUM_REFERENCES=off writes every card as before.
  const references = (environment.VOCABULARIUM_REFERENCES ?? 'on') !== 'off';
  if (!['on', 'off', undefined].includes(environment.VOCABULARIUM_REFERENCES)) throw new Error('Invalid VOCABULARIUM_REFERENCES: choose on or off.');
  const fallbackModel = environment.OPENCODE_FALLBACK_MODEL ?? 'gemini-4-argon';
  const diagnosticContent = environment.DIAGNOSTIC_CONTENT ?? 'full';
  if (!['full', 'metadata'].includes(diagnosticContent)) throw new Error('Invalid DIAGNOSTIC_CONTENT: choose full or metadata.');

  const databaseUrl = environment.DATABASE_URL;
  try {
    // An unset URL throws here as well.
    const url = new URL(/** @type {string} */ (databaseUrl));
    if (!['postgres:', 'postgresql:'].includes(url.protocol) || !url.hostname || url.pathname.length < 2) throw new Error();
  } catch { throw new Error('Invalid DATABASE_URL: provide a PostgreSQL database connection URL.'); }
  if (!['127.0.0.1', 'localhost', '::1'].includes(host)) {
    throw new Error('The owner-testing API must bind to loopback.');
  }
  // Checked above: a PostgreSQL URL.
  return Object.freeze({ host, port, directory: resolve(dataDirectory), logLevel, databaseUrl: /** @type {string} */ (databaseUrl),
    generationMaxActive, generationMaxQueued, audioMaxActive, audioMaxQueued, diagnosticBudgetBytes, diagnosticContent, references, fallbackModel });
}
