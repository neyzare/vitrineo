/** Violation d'une contrainte d'unicité (Prisma P2002) : course entre deux écritures. */
export function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002';
}
