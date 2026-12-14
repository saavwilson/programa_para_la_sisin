import crypto from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { shell, type BrowserWindow } from 'electron';
import type { FirebasePublicConfig, GoogleOAuthTokens } from '../shared/types';
import {
  getDesktopAuthConfig,
  getFirebaseWebConfig,
  type FirebaseWebConfig
} from './env';

const OAUTH_TIMEOUT_MS = 180_000;
const MAX_CALLBACK_BODY_BYTES = 32 * 1024;

let activeAuthAbort: ((reason?: Error) => void) | null = null;

export function cancelActiveGoogleSignIn(): void {
  if (activeAuthAbort) {
    const abort = activeAuthAbort;
    activeAuthAbort = null;
    abort(new Error('OAUTH_CANCELLED'));
  }
}

function toBase64Url(buffer: Buffer): string {
  return buffer
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/g, '');
}

function isValidFirebasePublicConfig(
  candidate?: FirebasePublicConfig
): candidate is FirebaseWebConfig {
  if (!candidate) {
    return false;
  }
  const { apiKey, authDomain, projectId, appId } = candidate;
  if (!apiKey || !authDomain || !projectId || !appId) {
    return false;
  }
  return (
    authDomain.endsWith('.firebaseapp.com') ||
    authDomain.endsWith('.web.app') ||
    authDomain === 'localhost'
  );
}

function resolveFirebaseConfig(override?: FirebasePublicConfig): FirebaseWebConfig {
  if (isValidFirebasePublicConfig(override)) {
    return {
      apiKey: override.apiKey.trim(),
      authDomain: override.authDomain.trim(),
      projectId: override.projectId.trim(),
      appId: override.appId.trim()
    };
  }
  return getFirebaseWebConfig();
}

function renderCallbackHtml(title: string, message: string, isError = false): string {
  const accentColor = isError ? '#FACC15' : '#A78BFA';
  return `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${title} — FWS Editor</title>
    <style>
      body {
        margin: 0;
        min-height: 100vh;
        display: grid;
        place-items: center;
        background: #0D0B14;
        color: #F5F3FF;
        font-family: "Plus Jakarta Sans", "Inter", system-ui, -apple-system, sans-serif;
      }
      main {
        max-width: 420px;
        padding: 32px;
        border-radius: 20px;
        background: #161224;
        border: 1px solid #26203A;
        text-align: center;
      }
      h1 {
        margin: 0 0 10px;
        font-size: 20px;
        color: ${accentColor};
      }
      p {
        margin: 0;
        font-size: 14px;
        line-height: 1.5;
        color: #9E95B7;
      }
    </style>
  </head>
  <body>
    <main>
      <h1>${title}</h1>
      <p>${message}</p>
    </main>
  </body>
</html>`;
}

function renderFirebaseBridgeHtml(
  firebaseConfig: FirebaseWebConfig,
  state: string
): string {
  const serializedConfig = JSON.stringify(firebaseConfig).replace(/</g, '\\u003c');
  const serializedState = JSON.stringify(state);

  return `<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Conectar con Google — FWS Editor</title>
    <style>
      * { box-sizing: border-box; }
      body {
        margin: 0;
        min-height: 100vh;
        display: grid;
        place-items: center;
        padding: 24px;
        background: #0D0B14;
        color: #F5F3FF;
        font-family: "Plus Jakarta Sans", "Inter", system-ui, -apple-system, sans-serif;
      }
      main {
        width: 100%;
        max-width: 420px;
        padding: 32px;
        border-radius: 24px;
        background: #161224;
        border: 1px solid #26203A;
        text-align: center;
        box-shadow: 0 24px 64px rgba(109, 40, 217, 0.18);
      }
      .badge {
        display: inline-block;
        padding: 6px 12px;
        border-radius: 999px;
        background: rgba(167, 139, 250, 0.14);
        border: 1px solid rgba(167, 139, 250, 0.35);
        color: #A78BFA;
        font-size: 12px;
        font-weight: 600;
        margin-bottom: 16px;
      }
      h1 {
        margin: 0 0 10px;
        font-size: 22px;
        font-weight: 700;
        letter-spacing: -0.02em;
      }
      p {
        margin: 0 0 24px;
        font-size: 14px;
        line-height: 1.55;
        color: #9E95B7;
      }
      button {
        width: 100%;
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 10px;
        padding: 14px 20px;
        border-radius: 16px;
        border: 0;
        background: #FACC15;
        color: #0D0B14;
        font-size: 14px;
        font-weight: 700;
        cursor: pointer;
        transition: background-color 150ms ease;
      }
      button:hover:not(:disabled) { background: #EAB308; }
      button:disabled { opacity: 0.65; cursor: not-allowed; }
      .status {
        margin-top: 16px;
        font-size: 13px;
        line-height: 1.5;
        color: #A78BFA;
        min-height: 20px;
      }
      .status.error { color: #FACC15; }
    </style>
  </head>
  <body>
    <main>
      <span class="badge">FWS Editor</span>
      <h1>Continuar con Google</h1>
      <p>
        Confirma tu cuenta en esta ventana segura para sincronizar tus proyectos en FWS Editor.
      </p>
      <button id="googleBtn" type="button">
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <path fill="#EA4335" d="M12 10.2v3.9h5.4c-.2 1.3-1.5 3.8-5.4 3.8-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.6 2.4 12 2.4 6.7 2.4 2.4 6.7 2.4 12S6.7 21.6 12 21.6c6.9 0 9.1-4.8 9.1-7.3 0-.5-.1-.9-.1-1.3H12z"/>
          <path fill="#34A853" d="M3.4 7.3l3.2 2.3C7.5 7.4 9.6 6 12 6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.3 14.6 2.4 12 2.4 8.3 2.4 5.1 4.5 3.4 7.3z"/>
          <path fill="#FBBC05" d="M12 21.6c2.5 0 4.6-.8 6.2-2.3l-2.9-2.4c-.8.5-1.9.9-3.3.9-2.5 0-4.7-1.7-5.5-4l-3.3 2.5c1.7 3.2 5 5.3 8.8 5.3z"/>
          <path fill="#4285F4" d="M21.1 14.3c0-.5-.1-.9-.1-1.3H12v3.9h5.4c-.3 1.2-1 2.2-2.1 2.9l2.9 2.4c1.7-1.6 2.9-4 2.9-7.9z"/>
        </svg>
        Elegir cuenta de Google
      </button>
      <div id="status" class="status" role="status"></div>
    </main>

    <script type="module">
      import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-app.js';
      import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js';

      const firebaseConfig = ${serializedConfig};
      const expectedState = ${serializedState};

      const app = initializeApp(firebaseConfig);
      const auth = getAuth(app);
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });

      const button = document.getElementById('googleBtn');
      const statusEl = document.getElementById('status');

      function setStatus(message, isError = false) {
        statusEl.textContent = message;
        statusEl.className = isError ? 'status error' : 'status';
      }

      button.addEventListener('click', async () => {
        button.disabled = true;
        setStatus('Abriendo selector de cuenta de Google...');

        try {
          const result = await signInWithPopup(auth, provider);
          const credential = GoogleAuthProvider.credentialFromResult(result);

          if (!credential || (!credential.idToken && !credential.accessToken)) {
            throw new Error('No se recibieron credenciales de Google.');
          }

          setStatus('Conectando tu sesión con FWS Editor...');
          const response = await fetch('/complete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              state: expectedState,
              idToken: credential.idToken ?? undefined,
              accessToken: credential.accessToken ?? undefined
            })
          });

          if (!response.ok) {
            throw new Error('La aplicación de escritorio rechazó la respuesta.');
          }

          await signOut(auth).catch(() => {});
          button.style.display = 'none';
          setStatus('¡Listo! Ya puedes cerrar esta pestaña y volver a FWS Editor.');
          setTimeout(() => window.close(), 1200);
        } catch (err) {
          const code = err && typeof err === 'object' && 'code' in err ? String(err.code) : '';
          if (code === 'auth/operation-not-allowed') {
            setStatus('Activa el proveedor Google en Firebase Console → Authentication → Sign-in method.', true);
          } else if (code === 'auth/popup-closed-by-user') {
            setStatus('Cerraste la ventana de Google antes de terminar. Inténtalo de nuevo.', true);
          } else if (code === 'auth/popup-blocked') {
            setStatus('El navegador bloqueó la ventana emergente. Permite popups para localhost e inténtalo de nuevo.', true);
          } else {
            const msg = err instanceof Error ? err.message : String(err);
            setStatus('No se pudo completar el acceso: ' + msg, true);
          }
          button.disabled = false;
        }
      });
    </script>
  </body>
</html>`;
}

function focusMainWindow(mainWindow: BrowserWindow | null): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }
    mainWindow.focus();
  }
}

export async function signInWithFirebaseBrowserBridge(
  mainWindow: BrowserWindow | null,
  configOverride?: FirebasePublicConfig
): Promise<GoogleOAuthTokens> {
  const webConfig = resolveFirebaseConfig(configOverride);
  if (!webConfig.apiKey || !webConfig.authDomain || !webConfig.projectId || !webConfig.appId) {
    throw new Error('FIREBASE_NOT_CONFIGURED');
  }

  cancelActiveGoogleSignIn();
  const expectedState = crypto.randomBytes(16).toString('hex');

  return new Promise<GoogleOAuthTokens>((resolve, reject) => {
    let settled = false;
    let timeoutHandle: NodeJS.Timeout | undefined;
    const server = http.createServer();

    const cleanup = () => {
      if (activeAuthAbort === fail) {
        activeAuthAbort = null;
      }
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
        timeoutHandle = undefined;
      }
      if (server.listening) {
        server.closeAllConnections?.();
        server.close();
      }
    };

    const fail = (err: Error = new Error('OAUTH_CANCELLED')) => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      reject(err);
    };

    activeAuthAbort = fail;

    const succeed = (tokens: GoogleOAuthTokens) => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      focusMainWindow(mainWindow);
      resolve(tokens);
    };

    server.on('error', (err) => {
      fail(err instanceof Error ? err : new Error(String(err)));
    });

    server.on('request', (req, res) => {
      const requestUrl = new URL(req.url ?? '/', 'http://localhost');

      if (req.method === 'GET' && requestUrl.pathname === '/auth') {
        res.writeHead(200, {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store'
        });
        res.end(renderFirebaseBridgeHtml(webConfig, expectedState));
        return;
      }

      if (req.method === 'POST' && requestUrl.pathname === '/complete') {
        let rawBody = '';
        let totalBytes = 0;

        req.on('data', (chunk: Buffer) => {
          totalBytes += chunk.length;
          if (totalBytes > MAX_CALLBACK_BODY_BYTES) {
            res.writeHead(413, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Payload too large' }));
            req.destroy();
            return;
          }
          rawBody += chunk.toString('utf-8');
        });

        req.on('end', () => {
          try {
            const payload = JSON.parse(rawBody) as {
              state?: string;
              idToken?: string;
              accessToken?: string;
            };

            if (payload.state !== expectedState) {
              res.writeHead(400, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: 'State mismatch' }));
              return;
            }

            if (!payload.idToken && !payload.accessToken) {
              res.writeHead(400, { 'Content-Type': 'application/json' });
              res.end(JSON.stringify({ error: 'Missing credential tokens' }));
              return;
            }

            res.writeHead(200, {
              'Content-Type': 'application/json',
              'Cache-Control': 'no-store'
            });
            res.end(JSON.stringify({ ok: true }));

            succeed({
              idToken: payload.idToken,
              accessToken: payload.accessToken
            });
          } catch {
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ error: 'Invalid JSON payload' }));
          }
        });
        return;
      }

      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
    });

    server.listen(0, '127.0.0.1', () => {
      const address = server.address() as AddressInfo | null;
      if (!address) {
        fail(new Error('OAUTH_LOOPBACK_BIND_FAILED'));
        return;
      }

      timeoutHandle = setTimeout(() => {
        fail(new Error('OAUTH_TIMEOUT'));
      }, OAUTH_TIMEOUT_MS);

      const bridgeUrl = `http://localhost:${address.port}/auth`;
      void shell.openExternal(bridgeUrl).catch((err) => {
        fail(err instanceof Error ? err : new Error(String(err)));
      });
    });
  });
}

export async function signInWithGoogleLoopback(
  mainWindow: BrowserWindow | null
): Promise<GoogleOAuthTokens> {
  const { clientId, clientSecret } = getDesktopAuthConfig();
  if (!clientId) {
    throw new Error('MISSING_DESKTOP_OAUTH_CLIENT');
  }

  cancelActiveGoogleSignIn();
  const codeVerifier = toBase64Url(crypto.randomBytes(32));
  const codeChallenge = toBase64Url(
    crypto.createHash('sha256').update(codeVerifier).digest()
  );
  const expectedState = crypto.randomBytes(16).toString('hex');

  return new Promise<GoogleOAuthTokens>((resolve, reject) => {
    let settled = false;
    let timeoutHandle: NodeJS.Timeout | undefined;
    const server = http.createServer();

    const cleanup = () => {
      if (activeAuthAbort === fail) {
        activeAuthAbort = null;
      }
      if (timeoutHandle) {
        clearTimeout(timeoutHandle);
        timeoutHandle = undefined;
      }
      if (server.listening) {
        server.closeAllConnections?.();
        server.close();
      }
    };

    const fail = (err: Error = new Error('OAUTH_CANCELLED')) => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      reject(err);
    };

    activeAuthAbort = fail;

    const succeed = (tokens: GoogleOAuthTokens) => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      focusMainWindow(mainWindow);
      resolve(tokens);
    };

    server.on('error', (err) => {
      fail(err instanceof Error ? err : new Error(String(err)));
    });

    server.on('request', (req, res) => {
      const requestUrl = new URL(req.url ?? '/', 'http://127.0.0.1');
      if (requestUrl.pathname !== '/callback') {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('Not found');
        return;
      }

      const errorParam = requestUrl.searchParams.get('error');
      const stateParam = requestUrl.searchParams.get('state');
      const codeParam = requestUrl.searchParams.get('code');

      if (errorParam) {
        res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(
          renderCallbackHtml(
            'Acceso cancelado',
            'No se completó el inicio de sesión. Puedes cerrar esta pestaña y volver a FWS Editor.',
            true
          )
        );
        fail(new Error(`OAUTH_ERROR:${errorParam}`));
        return;
      }

      if (!codeParam || stateParam !== expectedState) {
        res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(
          renderCallbackHtml(
            'Solicitud inválida',
            'No pudimos validar la respuesta de Google. Inténtalo de nuevo desde FWS Editor.',
            true
          )
        );
        fail(new Error('OAUTH_STATE_MISMATCH'));
        return;
      }

      const address = server.address() as AddressInfo | null;
      const redirectUri = `http://127.0.0.1:${address?.port ?? 0}/callback`;

      const tokenBody = new URLSearchParams({
        client_id: clientId,
        code: codeParam,
        code_verifier: codeVerifier,
        grant_type: 'authorization_code',
        redirect_uri: redirectUri
      });
      if (clientSecret) {
        tokenBody.set('client_secret', clientSecret);
      }

      void fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded'
        },
        body: tokenBody.toString()
      })
        .then(async (tokenRes) => {
          const payload = (await tokenRes.json()) as {
            id_token?: string;
            access_token?: string;
            error?: string;
            error_description?: string;
          };

          if (!tokenRes.ok || !payload.id_token) {
            throw new Error(
              payload.error_description || payload.error || 'TOKEN_EXCHANGE_FAILED'
            );
          }

          res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            renderCallbackHtml(
              'Sesión iniciada en FWS Editor',
              'Ya puedes cerrar esta pestaña y continuar editando en la aplicación.'
            )
          );

          succeed({
            idToken: payload.id_token,
            accessToken: payload.access_token
          });
        })
        .catch((err) => {
          res.writeHead(500, { 'Content-Type': 'text/html; charset=utf-8' });
          res.end(
            renderCallbackHtml(
              'Error al conectar con Google',
              'Ocurrió un problema al verificar tu cuenta. Vuelve a FWS Editor e inténtalo de nuevo.',
              true
            )
          );
          fail(err instanceof Error ? err : new Error(String(err)));
        });
    });

    server.listen(0, '127.0.0.1', () => {
      const address = server.address() as AddressInfo | null;
      if (!address) {
        fail(new Error('OAUTH_LOOPBACK_BIND_FAILED'));
        return;
      }

      const redirectUri = `http://127.0.0.1:${address.port}/callback`;
      const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
      authUrl.searchParams.set('client_id', clientId);
      authUrl.searchParams.set('redirect_uri', redirectUri);
      authUrl.searchParams.set('response_type', 'code');
      authUrl.searchParams.set('scope', 'openid email profile');
      authUrl.searchParams.set('code_challenge', codeChallenge);
      authUrl.searchParams.set('code_challenge_method', 'S256');
      authUrl.searchParams.set('state', expectedState);
      authUrl.searchParams.set('prompt', 'select_account');

      timeoutHandle = setTimeout(() => {
        fail(new Error('OAUTH_TIMEOUT'));
      }, OAUTH_TIMEOUT_MS);

      void shell.openExternal(authUrl.toString()).catch((err) => {
        fail(err instanceof Error ? err : new Error(String(err)));
      });
    });
  });
}

export async function signInWithGoogleDesktop(
  mainWindow: BrowserWindow | null,
  configOverride?: FirebasePublicConfig
): Promise<GoogleOAuthTokens> {
  const desktop = getDesktopAuthConfig();
  if (desktop.clientId) {
    return signInWithGoogleLoopback(mainWindow);
  }
  return signInWithFirebaseBrowserBridge(mainWindow, configOverride);
}
