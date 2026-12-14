import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { protocol } from 'electron';
import { MEDIA_PROTOCOL_SCHEME, toMediaProtocolUrl } from '../shared/media';

const MIME_BY_EXT: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/x-m4v',
  '.mov': 'video/quicktime',
  '.mkv': 'video/x-matroska',
  '.webm': 'video/webm',
  '.avi': 'video/x-msvideo',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.flac': 'audio/flac',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.wasm': 'application/wasm',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.tflite': 'application/octet-stream'
};

const authorizedMediaPaths = new Set<string>();

export function registerMediaProtocolScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: MEDIA_PROTOCOL_SCHEME,
      privileges: {
        standard: true,
        secure: true,
        supportFetchAPI: true,
        stream: true
      }
    }
  ]);
}

export function authorizeMediaPath(rawPath: string): string | null {
  if (!rawPath || typeof rawPath !== 'string') {
    return null;
  }

  const resolved = path.resolve(rawPath);
  const ext = path.extname(resolved).toLowerCase();
  if (!MIME_BY_EXT[ext]) {
    return null;
  }

  try {
    const stat = fs.statSync(resolved);
    if (!stat.isFile()) {
      return null;
    }
    authorizedMediaPaths.add(resolved);
    return toMediaProtocolUrl(resolved);
  } catch {
    return null;
  }
}

async function handleBundledMediapipeRequest(
  pathname: string
): Promise<Response | null> {
  if (!pathname.startsWith('/mediapipe/')) {
    return null;
  }
  const relRaw = decodeURIComponent(pathname.slice('/mediapipe/'.length));
  if (!relRaw || relRaw.includes('..') || relRaw.includes('\\') || relRaw.startsWith('/')) {
    return new Response('Forbidden', { status: 403 });
  }

  const candidateRoots = [
    path.resolve(__dirname, '../renderer/mediapipe'),
    path.resolve(__dirname, '../../src/renderer/public/mediapipe')
  ];

  for (const rootDir of candidateRoots) {
    const resolved = path.resolve(rootDir, relRaw);
    if (!resolved.startsWith(rootDir + path.sep)) {
      continue;
    }
    try {
      const stat = await fs.promises.stat(resolved);
      if (!stat.isFile()) {
        continue;
      }
      const buf = await fs.promises.readFile(resolved);
      const ext = path.extname(resolved).toLowerCase();
      const contentType = MIME_BY_EXT[ext] ?? 'application/octet-stream';
      const bytes = new Uint8Array(buf.byteLength);
      bytes.set(buf);
      return new Response(bytes, {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'Content-Length': String(bytes.byteLength),
          'Access-Control-Allow-Origin': '*',
          'Cache-Control': 'public, max-age=3600'
        }
      });
    } catch {
      // try next root
    }
  }

  return new Response('Not found', { status: 404 });
}

export function registerMediaProtocol(): void {
  protocol.handle(MEDIA_PROTOCOL_SCHEME, async (request) => {
    let targetPath = '';
    try {
      const parsed = new URL(request.url);
      if (parsed.hostname === 'app-asset') {
        const assetRes = await handleBundledMediapipeRequest(parsed.pathname);
        if (assetRes) {
          return assetRes;
        }
        return new Response('Not found', { status: 404 });
      }
      targetPath = parsed.searchParams.get('path') ?? '';
    } catch {
      return new Response('Bad Request', { status: 400 });
    }

    if (!targetPath) {
      return new Response('Missing path', { status: 400 });
    }

    const resolved = path.resolve(targetPath);
    if (!authorizedMediaPaths.has(resolved)) {
      return new Response('Forbidden', { status: 403 });
    }

    let fileSize: number;
    try {
      const stat = await fs.promises.stat(resolved);
      if (!stat.isFile()) {
        return new Response('Not found', { status: 404 });
      }
      fileSize = stat.size;
    } catch {
      return new Response('Not found', { status: 404 });
    }

    const ext = path.extname(resolved).toLowerCase();
    const contentType = MIME_BY_EXT[ext] ?? 'application/octet-stream';

    if (request.method === 'HEAD') {
      return new Response(null, {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'Content-Length': String(fileSize),
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'no-store'
        }
      });
    }

    if (fileSize === 0) {
      return new Response(new Uint8Array(0), {
        status: 200,
        headers: {
          'Content-Type': contentType,
          'Content-Length': '0',
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'no-store'
        }
      });
    }

    const rangeHeader = request.headers.get('range');
    if (rangeHeader) {
      const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
      if (!match || (!match[1] && !match[2])) {
        return new Response('Range Not Satisfiable', {
          status: 416,
          headers: { 'Content-Range': `bytes */${fileSize}` }
        });
      }

      let start: number;
      let end: number;

      if (!match[1] && match[2]) {
        const suffixLength = Number.parseInt(match[2], 10);
        if (Number.isNaN(suffixLength) || suffixLength <= 0) {
          return new Response('Range Not Satisfiable', {
            status: 416,
            headers: { 'Content-Range': `bytes */${fileSize}` }
          });
        }
        start = Math.max(0, fileSize - suffixLength);
        end = fileSize - 1;
      } else {
        start = Number.parseInt(match[1], 10);
        end = match[2]
          ? Math.min(Number.parseInt(match[2], 10), fileSize - 1)
          : fileSize - 1;
      }

      if (
        Number.isNaN(start) ||
        Number.isNaN(end) ||
        start < 0 ||
        end < start ||
        start >= fileSize
      ) {
        return new Response('Range Not Satisfiable', {
          status: 416,
          headers: { 'Content-Range': `bytes */${fileSize}` }
        });
      }

      const contentLength = end - start + 1;
      const nodeStream = fs.createReadStream(resolved, { start, end });
      nodeStream.on('error', () => {});
      const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;

      return new Response(webStream, {
        status: 206,
        headers: {
          'Content-Type': contentType,
          'Content-Length': String(contentLength),
          'Content-Range': `bytes ${start}-${end}/${fileSize}`,
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'no-store'
        }
      });
    }

    const nodeStream = fs.createReadStream(resolved);
    nodeStream.on('error', () => {});
    const webStream = Readable.toWeb(nodeStream) as ReadableStream<Uint8Array>;

    return new Response(webStream, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(fileSize),
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-store'
      }
    });
  });
}
