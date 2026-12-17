/** Google's sign-in button (Google Identity Services). Its script loads only when a grown-up opens sign-in. */
import { GOOGLE_CLIENT_ID } from './config';

interface Gis {
  accounts: { id: {
    initialize(o: { client_id: string; callback: (r: { credential: string }) => void; ux_mode?: string; auto_select?: boolean }): void;
    renderButton(el: HTMLElement, o: Record<string, unknown>): void;
  } };
}
let loading: Promise<Gis> | null = null;

function load(): Promise<Gis> {
  loading ??= new Promise((resolve, reject) => {
    const w = window as unknown as { google?: Gis };
    if (w.google?.accounts) return resolve(w.google);
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
    s.onload = () => (w.google ? resolve(w.google) : reject(new Error('no google')));
    s.onerror = () => { loading = null; reject(new Error('could not load Google sign-in')); };
    document.head.append(s);
  });
  return loading;
}

/** Put a "Sign in with Google" button in `where`. `got` receives the ID token to send to the server. */
export async function googleButton(where: HTMLElement, got: (idToken: string) => void): Promise<boolean> {
  if (!GOOGLE_CLIENT_ID) return false;
  try {
    const g = await load();
    g.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: r => got(r.credential), auto_select: false });
    g.accounts.id.renderButton(where, { theme: 'outline', size: 'large', shape: 'pill', text: 'signin_with' });
    return true;
  } catch {
    return false;
  }
}
