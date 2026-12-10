import { auth } from './firebase';

const GUEST_SESSION_KEY = 'sheikh_ai_guest_session_id';

export function getOrCreateGuestSessionId(): string {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return 'local';
    let sid = window.localStorage.getItem(GUEST_SESSION_KEY);
    if (!sid || sid.length < 8) {
      sid = `sess_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
      window.localStorage.setItem(GUEST_SESSION_KEY, sid);
    }
    return sid;
  } catch {
    return 'local';
  }
}

export async function getAuthHeaders(
  extra: Record<string, string> = {}
): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'x-sheikh-session-id': getOrCreateGuestSessionId(),
    ...extra,
  };
  try {
    const user = auth.currentUser;
    if (user) {
      const token = await user.getIdToken();
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }
  } catch {
    // Non-fatal: caller may still hit public endpoints or receive 401
  }
  return headers;
}

