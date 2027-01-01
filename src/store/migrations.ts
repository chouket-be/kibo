// The format of the saved progress. `version` in a save says which format it is in.

export type Step = (old: Record<string, unknown>) => Record<string, unknown>;

/**
 * One step per change of format: the first turns version 1 into 2, the next 2 into 3. To add one:
 * - write it for partial saves too (old files and the desktop engine's progress miss fields);
 * - add new fields to `ALLOWED_STATE_KEYS` and `MAP_STATE_FIELDS` in `functions/api/sync.ts`;
 * - add a file of the released version in `scripts/fixtures/`.
 */
export const MIGRATIONS: Step[] = [];

export const SAVE_VERSION = MIGRATIONS.length + 1;

/** A save without a version number is from before there was one. */
export function versionOf(raw: unknown): number {
  const version = (raw as { version?: unknown } | null)?.version;
  return Number.isInteger(version) && (version as number) >= 1 ? (version as number) : 1;
}

/** Written by a later Tiwi: it may hold what this one would lose. */
export const isNewer = (raw: unknown, steps: Step[] = MIGRATIONS): boolean => versionOf(raw) > steps.length + 1;

export function migrate(raw: Record<string, unknown>, steps: Step[] = MIGRATIONS): Record<string, unknown> {
  if (isNewer(raw, steps)) throw new Error('This save is from a newer version of Tiwi.');
  let saved = raw;
  for (let version = versionOf(raw); version <= steps.length; version++) saved = { ...steps[version - 1](saved), version: version + 1 };
  return saved;
}
