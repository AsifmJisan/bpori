// TODO: Replace client-generated codes with Postgres sequences / RPCs in Phase 2.
export function generateCode(
  prefix: string,
  options?: { includeYear?: boolean; sliceLength?: number }
): string {
  const len = options?.sliceLength ?? 6;
  const token = crypto.randomUUID().replace(/-/g, '').slice(0, len).toUpperCase();
  if (options?.includeYear === false) {
    return `${prefix}-${token}`;
  }
  const year = new Date().getFullYear();
  return `${prefix}-${year}-${token}`;
}
