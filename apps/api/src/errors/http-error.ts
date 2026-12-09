import type { ErrorRequestHandler } from 'express';

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export const authenticationRequired = () =>
  new HttpError(401, 'AUTH_REQUIRED', 'Your administrator session is invalid or expired.');

export const handleError: ErrorRequestHandler = (error, _request, response, next) => {
  if (response.headersSent) {
    next(error);
    return;
  }
  if (error instanceof HttpError) {
    response.status(error.status).json({ error: { code: error.code, message: error.message } });
    return;
  }
  if (error?.type === 'entity.parse.failed' || error?.type === 'entity.too.large') {
    response
      .status(400)
      .json({ error: { code: 'INVALID_INPUT', message: 'Invalid request body.' } });
    return;
  }
  console.error('Unexpected API error');
  response
    .status(500)
    .json({ error: { code: 'INTERNAL_ERROR', message: 'Unexpected server error.' } });
};
