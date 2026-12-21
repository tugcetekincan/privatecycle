import type { BackupData } from './BackupService';

/**
 * Canonical JSON-ish stringify: object keys are sorted recursively, undefined
 * properties are omitted like JSON.stringify. Arrays keep their order.
 */
export function stableStringify(value: unknown): string {
  return JSON.stringify(sortForComparison(value));
}

function sortForComparison(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortForComparison);
  if (value && typeof value === 'object') {
    // Null prototype keeps special own keys like __proto__ as data instead of
    // letting assignment mutate the prototype and silently drop them.
    const sorted: Record<string, unknown> = Object.create(null);
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      const entry = (value as Record<string, unknown>)[key];
      if (entry !== undefined) sorted[key] = sortForComparison(entry);
    }
    return sorted;
  }
  return value;
}

/**
 * Compare a candidate saved in-app backup with a freshly built snapshot.
 * The backup timestamp is deliberately ignored; everything else (including
 * unknown extra fields, private section presence/content and metadata) must
 * match. This prevents exporting stale private data or unknown old fields.
 */
export function backupMatchesCurrentData(candidate: unknown, current: BackupData): boolean {
  return backupPayloadKey(candidate) === backupPayloadKey(current);
}

function backupPayloadKey(value: unknown): string {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return stableStringify(value);
  }
  const source = value as Record<string, unknown>;
  const withoutTimestamp: Record<string, unknown> = Object.create(null);
  for (const key of Object.keys(source).sort()) {
    if (key === 'timestamp') continue;
    if (source[key] !== undefined) withoutTimestamp[key] = source[key];
  }
  return stableStringify(withoutTimestamp);
}
