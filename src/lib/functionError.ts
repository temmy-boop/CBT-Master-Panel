/** Surface the real Edge Function error instead of hiding it behind a generic message. */
export async function functionErrorMessage(
  error: unknown,
  data: unknown,
  fallback: string,
): Promise<string> {
  const body = data as { error?: unknown; message?: unknown } | null;
  if (typeof body?.error === 'string' && body.error) return body.error;
  if (typeof body?.message === 'string' && body.message) return body.message;

  const context = (error as { context?: Response } | null)?.context;
  if (context) {
    try {
      const parsed = (await context.json()) as { error?: string; message?: string };
      if (parsed?.error) return parsed.error;
      if (parsed?.message) return parsed.message;
    } catch {
      // The response body may be empty; fall through to the error message.
    }
  }

  return error instanceof Error && error.message ? error.message : fallback;
}
