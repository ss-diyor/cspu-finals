export interface GoogleCredentialResponse {
  credential?: string;
  select_by?: string;
  clientId?: string;
}

export interface GoogleIdInitializeConfig {
  client_id: string;
  callback: (response: GoogleCredentialResponse) => void;
  nonce?: string;
  auto_select?: boolean;
  cancel_on_tap_outside?: boolean;
  context?: 'signin' | 'signup' | 'use';
  ux_mode?: 'popup' | 'redirect';
  itp_support?: boolean;
}

export interface GoogleRenderButtonOptions {
  type?: 'standard' | 'icon';
  theme?: 'outline' | 'filled_blue' | 'filled_black';
  size?: 'large' | 'medium' | 'small';
  text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
  shape?: 'rectangular' | 'pill' | 'circle' | 'square';
  logo_alignment?: 'left' | 'center';
  width?: number;
  locale?: string;
}

export interface GoogleAccountsIdApi {
  initialize: (config: GoogleIdInitializeConfig) => void;
  renderButton: (parent: HTMLElement, options: GoogleRenderButtonOptions) => void;
  cancel: () => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleAccountsIdApi;
      };
    };
  }
}

const GIS_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';
const GIS_LOAD_TIMEOUT_MS = 8000;

let gisLoadPromise: Promise<GoogleAccountsIdApi> | null = null;

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Generates a cryptographically random raw nonce and its lowercase SHA-256 hex digest.
 * Google receives `hashedNonce` in the ID token request, while Supabase verifies `rawNonce`
 * by hashing it with SHA-256 and matching it against the JWT `nonce` claim.
 */
export async function createGoogleAuthNonce(): Promise<{ rawNonce: string; hashedNonce: string }> {
  const randomBytes = new Uint8Array(32);
  window.crypto.getRandomValues(randomBytes);
  const rawNonce = toHex(randomBytes);

  if (!window.crypto?.subtle) {
    throw new Error('WEB_CRYPTO_UNAVAILABLE');
  }

  const encoded = new TextEncoder().encode(rawNonce);
  const hashBuffer = await window.crypto.subtle.digest('SHA-256', encoded);
  const hashedNonce = toHex(new Uint8Array(hashBuffer));
  return { rawNonce, hashedNonce };
}

/**
 * Lazily loads Google Identity Services (`accounts.google.com/gsi/client`) only when needed
 * on the Admin Login page so student pages never fetch third-party Google scripts.
 */
export function loadGoogleIdentityScript(): Promise<GoogleAccountsIdApi> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('GIS_WINDOW_UNAVAILABLE'));
  }

  const existingApi = window.google?.accounts?.id;
  if (existingApi) {
    return Promise.resolve(existingApi);
  }

  if (gisLoadPromise) {
    return gisLoadPromise;
  }

  gisLoadPromise = new Promise<GoogleAccountsIdApi>((resolve, reject) => {
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      fn();
    };

    const timeoutId = window.setTimeout(() => {
      gisLoadPromise = null;
      finish(() => reject(new Error('GIS_LOAD_TIMEOUT')));
    }, GIS_LOAD_TIMEOUT_MS);

    const onReady = () => {
      const api = window.google?.accounts?.id;
      if (api) {
        finish(() => resolve(api));
      } else {
        gisLoadPromise = null;
        finish(() => reject(new Error('GIS_API_MISSING')));
      }
    };

    const onError = () => {
      gisLoadPromise = null;
      finish(() => reject(new Error('GIS_LOAD_FAILED')));
    };

    const existingScript = document.querySelector<HTMLScriptElement>(
      `script[src="${GIS_SCRIPT_SRC}"]`
    );

    if (existingScript) {
      if (window.google?.accounts?.id) {
        onReady();
        return;
      }
      existingScript.addEventListener('load', onReady, { once: true });
      existingScript.addEventListener('error', onError, { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = GIS_SCRIPT_SRC;
    script.async = true;
    script.defer = true;
    script.addEventListener('load', onReady, { once: true });
    script.addEventListener('error', onError, { once: true });
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}
