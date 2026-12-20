const TOKEN_KEY = 'cbt_practice_token';

export function readPracticeToken(): string {
  try {
    return localStorage.getItem(TOKEN_KEY) ?? '';
  } catch {
    return '';
  }
}

export function savePracticeToken(value: string): string {
  const token = value.trim().toUpperCase();
  try {
    localStorage.setItem(TOKEN_KEY, token);
  } catch {
    // Ignore storage errors (private browsing, etc.).
  }
  return token;
}

export function clearPracticeToken(): void {
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {
    // Ignore storage errors.
  }
}
