const STORAGE_KEY = 'pokergame_session_v1';

export interface StoredSession {
  sessionToken: string;
  nickname: string;
  lastRoomCode: string | null;
}

function generateSessionToken(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  const bytes = new Uint8Array(16);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function loadSession(): StoredSession {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<StoredSession>;
      if (parsed.sessionToken && parsed.sessionToken.length >= 8) {
        return {
          sessionToken: parsed.sessionToken,
          nickname: typeof parsed.nickname === 'string' ? parsed.nickname : '',
          lastRoomCode:
            typeof parsed.lastRoomCode === 'string' && parsed.lastRoomCode.length === 6
              ? parsed.lastRoomCode.toUpperCase()
              : null
        };
      }
    }
  } catch {
    // Ignore storage read errors in restricted WebViews
  }

  const fresh: StoredSession = {
    sessionToken: generateSessionToken(),
    nickname: '',
    lastRoomCode: null
  };
  saveSession(fresh);
  return fresh;
}

export function saveSession(session: StoredSession): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota errors
  }
}

export function getRoomCodeFromUrl(): string | null {
  try {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('room')?.trim().toUpperCase() ?? '';
    return /^[A-Z0-9]{6}$/.test(code) ? code : null;
  } catch {
    return null;
  }
}

export function syncRoomCodeToUrl(roomCode: string | null): void {
  try {
    const url = new URL(window.location.href);
    if (roomCode) {
      url.searchParams.set('room', roomCode);
    } else {
      url.searchParams.delete('room');
    }
    window.history.replaceState({}, '', url.toString());
  } catch {
    // Ignore history API restrictions
  }
}

export function buildInviteUrl(roomCode: string): string {
  const url = new URL(window.location.origin + window.location.pathname);
  url.searchParams.set('room', roomCode);
  return url.toString();
}
