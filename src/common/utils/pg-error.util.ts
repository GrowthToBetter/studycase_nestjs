interface PgErrorLike {
  code?: string;
  constraint?: string;
  cause?: {
    code?: string;
    constraint?: string;
  };
}

export function hasPgCode(err: unknown, code: string): boolean {
  if (typeof err !== 'object' || err === null) return false;
  const e = err as PgErrorLike;
  return e.code === code || e.cause?.code === code;
}

export function getPgConstraint(err: unknown): string | undefined {
  if (typeof err !== 'object' || err === null) return undefined;
  const e = err as PgErrorLike;
  return e.constraint ?? e.cause?.constraint;
}
