import type { z } from 'zod';
import { HttpError } from './http-error.js';

export function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (result.success) return result.data;
  const issue = result.error.issues[0];
  const field = issue?.path.join('.');
  const message = issue?.message ?? 'Invalid request.';
  throw new HttpError(400, 'INVALID_INPUT', field ? `Invalid ${field}. ${message}` : message);
}
