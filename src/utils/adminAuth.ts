const ADMIN_AUTH_SESSION_KEY = 'quizstream_admin_authenticated';

function getExpectedCredentials(): { username: string; password: string } {
  const envUser = (
    import.meta.env.VITE_ADMIN_USERNAME as string | undefined
  )?.trim();
  const envPass = (
    import.meta.env.VITE_ADMIN_PASSWORD as string | undefined
  )?.trim();

  return {
    username: envUser || 'admin',
    password: envPass || 'tuborg123',
  };
}

export function verifyAdminCredentials(
  username: string,
  password: string
): boolean {
  const expected = getExpectedCredentials();
  return username.trim() === expected.username && password === expected.password;
}

export function markAdminSessionAuthenticated(): void {
  sessionStorage.setItem(ADMIN_AUTH_SESSION_KEY, 'yes');
}

export function isAdminSessionAuthenticated(): boolean {
  return sessionStorage.getItem(ADMIN_AUTH_SESSION_KEY) === 'yes';
}

export function clearAdminSession(): void {
  sessionStorage.removeItem(ADMIN_AUTH_SESSION_KEY);
}
