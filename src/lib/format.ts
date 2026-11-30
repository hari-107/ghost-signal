export function fmtMs(ms: number): string {
  return ms < 1000 ? `${Math.max(0, Math.round(ms))} ms` : `${(ms / 1000).toFixed(1)} s`;
}

export function fmtDate(d: Date): string {
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  return sameDay
    ? d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
    : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

/** Turns Firebase errors into a sentence a person can act on. */
export function explainError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const msg = raw.toLowerCase();
  if (msg.includes('app check') || msg.includes('appcheck') || msg.includes('app-check')) {
    return 'App Check rejected the request. In development, register the debug token printed in the browser console under Firebase console → App Check → Manage debug tokens.';
  }
  if (msg.includes('api_not_enabled') || msg.includes('has not been used') || msg.includes('firebasevertexai') || msg.includes('generativelanguage')) {
    return 'Firebase AI Logic is not enabled for this project yet. Open the Firebase console → AI Logic → Get started.';
  }
  if (msg.includes('quota') || msg.includes('429') || msg.includes('resource_exhausted')) {
    return 'The cloud model is busy or over its free quota. Try again in a minute.';
  }
  if (msg.includes('failed to fetch') || msg.includes('network') || msg.includes('offline')) {
    return "Couldn't reach the cloud. Check your connection.";
  }
  if (msg.includes('user gesture') || msg.includes('user activation')) {
    return 'Chrome needs a click to start the on-device model download. Press the button again.';
  }
  return raw ? raw.slice(0, 200) : 'Something went wrong.';
}
