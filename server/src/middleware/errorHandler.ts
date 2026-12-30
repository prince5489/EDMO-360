import { NextFunction, Request, Response } from 'express';
import { ValidationIssue } from '../types/index.js';

export class HttpError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly details?: ValidationIssue[] | Record<string, unknown>
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof HttpError) {
    res.status(err.statusCode).json({
      error: err.message,
      ...(err.details ? { details: err.details } : {}),
    });
    return;
  }

  // Handle malformed JSON bodies cleanly
  if (err && typeof err === 'object' && 'type' in err && (err as { type: string }).type === 'entity.parse.failed') {
    res.status(400).json({ error: 'Malformed JSON request body.' });
    return;
  }

  console.error('[EDMO 360] Unhandled error:', err instanceof Error ? err.message : err);
  res.status(500).json({ error: 'An unexpected server error occurred.' });
}
