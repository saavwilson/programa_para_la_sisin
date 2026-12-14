import fs from 'node:fs';
import path from 'node:path';
import { app } from 'electron';

export interface DesktopAuthConfig {
  clientId: string;
  clientSecret: string;
  firebaseProjectId: string;
}

export interface FirebaseWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
}

function parseEnvFile(filePath: string): void {
  if (!fs.existsSync(filePath)) {
    return;
  }

  const content = fs.readFileSync(filePath, 'utf-8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) {
      continue;
    }

    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) {
      continue;
    }

    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (process.env[key] === undefined) {
      process.env[key] = value;
    }
  }
}

export function loadMainEnv(): void {
  const projectRoot = path.resolve(__dirname, '../..');
  const candidateFiles = [
    path.join(projectRoot, '.env.local'),
    path.join(projectRoot, '.env')
  ];

  try {
    const userDataDir = app.getPath('userData');
    candidateFiles.push(path.join(userDataDir, '.env.local'));
  } catch {
    // app.getPath may not be ready in non-Electron test contexts
  }

  for (const filePath of candidateFiles) {
    parseEnvFile(filePath);
  }
}

export function getDesktopAuthConfig(): DesktopAuthConfig {
  return {
    clientId: (process.env.GOOGLE_OAUTH_CLIENT_ID ?? '').trim(),
    clientSecret: (process.env.GOOGLE_OAUTH_CLIENT_SECRET ?? '').trim(),
    firebaseProjectId: (process.env.VITE_FIREBASE_PROJECT_ID ?? '').trim()
  };
}

export function getFirebaseWebConfig(): FirebaseWebConfig {
  return {
    apiKey: (process.env.VITE_FIREBASE_API_KEY ?? '').trim(),
    authDomain: (process.env.VITE_FIREBASE_AUTH_DOMAIN ?? '').trim(),
    projectId: (process.env.VITE_FIREBASE_PROJECT_ID ?? '').trim(),
    appId: (process.env.VITE_FIREBASE_APP_ID ?? '').trim()
  };
}
