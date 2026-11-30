import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { access, mkdir, readdir, readFile, realpath, rm, stat, writeFile } from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_REPO_ROOT = path.resolve(THIS_DIR, '..', '..', '..');

export const DEFAULT_CHROME_CANDIDATES = Object.freeze([
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/google-chrome',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
]);

export const KNOWN_READY_GLOBALS = Object.freeze([
  '__SCULPT_PREVIEW_READY__',
  '__REPOLIS_READY__',
  '__BRICK_READY__',
  '__SEOUL_READY__',
]);

const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.cjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.wasm': 'application/wasm',
  '.txt': 'text/plain; charset=utf-8',
  '.glsl': 'text/plain; charset=utf-8',
  '.vert': 'text/plain; charset=utf-8',
  '.frag': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
});

const SAFE_IDENTIFIER_RE = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

async function pathExists(targetPath) {
  try {
    await access(targetPath);
    return true;
  } catch {
    return false;
  }
}

export async function findChrome({
  chromeBin,
  env = process.env,
  candidates,
} = {}) {
  const searchList = Array.isArray(candidates)
    ? candidates.filter(Boolean)
    : [chromeBin ?? env?.CHROME_BIN, ...DEFAULT_CHROME_CANDIDATES].filter(Boolean);

  for (const candidate of searchList) {
    if (typeof candidate === 'string' && !candidate.includes('\0') && (await pathExists(candidate))) {
      return candidate;
    }
  }
  return null;
}

/**
 * Resolves a request pathname against rootDir while strictly blocking
 * path traversal (".."), encoded traversal, backslashes, NUL bytes, and dotfiles (.git, etc.).
 */
export function resolveSafeStaticPath(rootDir, requestPathname) {
  if (typeof requestPathname !== 'string' || requestPathname.includes('\0')) {
    return { ok: false, status: 400, reason: 'invalid-path' };
  }

  let decoded;
  try {
    decoded = decodeURIComponent(requestPathname);
  } catch {
    return { ok: false, status: 400, reason: 'malformed-uri' };
  }

  if (decoded.includes('\0') || decoded.includes('\\')) {
    return { ok: false, status: 403, reason: 'path-traversal' };
  }

  const rawSegments = requestPathname.split('/').filter(Boolean);
  const decodedSegments = decoded.split('/').filter(Boolean);
  for (const segment of [...rawSegments, ...decodedSegments]) {
    if (segment === '.' || segment === '..' || segment.startsWith('.')) {
      return { ok: false, status: 403, reason: 'path-traversal' };
    }
  }

  const normalizedRoot = path.resolve(rootDir);
  const relPath = decodedSegments.length === 0 ? 'index.html' : path.join(...decodedSegments);
  const candidate = path.resolve(normalizedRoot, relPath);

  if (candidate !== normalizedRoot && !candidate.startsWith(`${normalizedRoot}${path.sep}`)) {
    return { ok: false, status: 403, reason: 'path-traversal' };
  }

  return { ok: true, filePath: candidate, relativePath: relPath };
}

export async function findLocalThreeDir(startDir, repoRoot = DEFAULT_REPO_ROOT) {
  const candidates = [];
  let cursor = path.resolve(startDir);
  const rootLimit = path.parse(cursor).root;
  for (let depth = 0; depth < 8; depth += 1) {
    candidates.push(path.join(cursor, 'node_modules', 'three'));
    if (cursor === repoRoot || cursor === rootLimit) break;
    cursor = path.dirname(cursor);
  }

  const searchBuckets = [
    path.join(repoRoot, 'examples'),
    path.join(repoRoot, 'adapters'),
  ];
  for (const bucket of searchBuckets) {
    if (!(await pathExists(bucket))) continue;
    try {
      const entries = await readdir(bucket, { withFileTypes: true });
      for (const entry of entries) {
        if (entry.isDirectory()) {
          candidates.push(path.join(bucket, entry.name, 'node_modules', 'three'));
        }
      }
    } catch {
      // Ignore unreadable directories.
    }
  }

  for (const candidate of candidates) {
    const moduleEntry = path.join(candidate, 'build', 'three.module.js');
    if (await pathExists(moduleEntry)) {
      return candidate;
    }
  }
  return null;
}

export function generateFactoryHarnessHtml({
  moduleRelativePath,
  exportName = null,
  seed,
  variant,
  stage,
  camera = {},
  hasLocalThree = true,
}) {
  const importMap = hasLocalThree
    ? {
      imports: {
        three: '/__three__/build/three.module.js',
        'three/addons/': '/__three__/examples/jsm/',
      },
    }
    : { imports: {} };

  const harnessConfig = {
    moduleSpecifier: `./${moduleRelativePath.replace(/^\/+/, '')}`,
    exportName: exportName || null,
    options: {
      ...(seed !== undefined ? { seed } : {}),
      ...(variant !== undefined ? { variant } : {}),
      ...(stage !== undefined ? { stage } : {}),
    },
    camera: {
      azimuthDeg: Number.isFinite(camera?.azimuthDeg) ? camera.azimuthDeg : 35,
      elevationDeg: Number.isFinite(camera?.elevationDeg) ? camera.elevationDeg : 22,
      distance: Number.isFinite(camera?.distance) && camera.distance > 0
        ? camera.distance
        : null,
      fov: Number.isFinite(camera?.fov) && camera.fov > 0 ? camera.fov : 35,
    },
  };

  const importMapJson = JSON.stringify(importMap).replace(/</g, '\\u003c');
  const harnessConfigJson = JSON.stringify(harnessConfig).replace(/</g, '\\u003c');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Sculpt DNA Deterministic Factory Preview</title>
  <style>
    html, body { margin: 0; padding: 0; width: 100%; height: 100%; overflow: hidden; background: #1a1d22; }
    canvas { display: block; width: 100%; height: 100%; }
  </style>
  <script type="importmap">${importMapJson}</script>
</head>
<body>
  <script type="module">
    const CONFIG = ${harnessConfigJson};
    window.__SCULPT_PREVIEW_READY__ = false;
    window.__SCULPT_PREVIEW_ERROR__ = null;
    window.__SCULPT_PREVIEW_STATS__ = null;

    function resolveFactory(mod, explicitName) {
      if (explicitName && typeof mod[explicitName] === 'function') {
        return { name: explicitName, fn: mod[explicitName] };
      }
      if (typeof mod.default === 'function') {
        return { name: 'default', fn: mod.default };
      }
      const createExports = Object.entries(mod).filter(
        ([key, value]) => typeof value === 'function' && /^create[A-Z]/.test(key),
      );
      if (createExports.length > 0) {
        const [name, fn] = createExports[0];
        return { name, fn };
      }
      throw new Error('Factory module does not export a default or create* function.');
    }

    function computeMeshStats(root, THREE) {
      let meshCount = 0;
      let triangleCount = 0;
      root.traverse((obj) => {
        if (obj && obj.isMesh && obj.geometry) {
          meshCount += 1;
          const geom = obj.geometry;
          const instanceCount = obj.isInstancedMesh ? (obj.count ?? 1) : 1;
          if (geom.index) {
            triangleCount += Math.floor(geom.index.count / 3) * instanceCount;
          } else if (geom.attributes?.position) {
            triangleCount += Math.floor(geom.attributes.position.count / 3) * instanceCount;
          }
        }
      });
      const box = new THREE.Box3().setFromObject(root);
      const isEmpty = box.isEmpty();
      const min = isEmpty ? new THREE.Vector3(-0.5, -0.5, -0.5) : box.min.clone();
      const max = isEmpty ? new THREE.Vector3(0.5, 0.5, 0.5) : box.max.clone();
      const size = max.clone().sub(min);
      const center = min.clone().add(max).multiplyScalar(0.5);
      const sphere = new THREE.Sphere();
      if (!isEmpty) {
        box.getBoundingSphere(sphere);
      } else {
        sphere.center.copy(center);
        sphere.radius = 1;
      }
      return {
        meshCount,
        triangleCount,
        bounds: {
          min: [Number(min.x.toFixed(4)), Number(min.y.toFixed(4)), Number(min.z.toFixed(4))],
          max: [Number(max.x.toFixed(4)), Number(max.y.toFixed(4)), Number(max.z.toFixed(4))],
          size: [Number(size.x.toFixed(4)), Number(size.y.toFixed(4)), Number(size.z.toFixed(4))],
          center: [Number(center.x.toFixed(4)), Number(center.y.toFixed(4)), Number(center.z.toFixed(4))],
        },
        center,
        radius: Math.max(sphere.radius, 0.25),
      };
    }

    try {
      const THREE = await import('three');
      const mod = await import(CONFIG.moduleSpecifier);
      const { name: factoryExport, fn: factory } = resolveFactory(mod, CONFIG.exportName);

      const renderer = new THREE.WebGLRenderer({
        antialias: true,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
      });
      renderer.setPixelRatio(1);
      renderer.setSize(window.innerWidth, window.innerHeight);
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.0;
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      document.body.appendChild(renderer.domElement);

      const scene = new THREE.Scene();
      scene.background = new THREE.Color(0x1a1d22);

      const hemi = new THREE.HemisphereLight(0xf3f6ff, 0x2c3038, 1.15);
      scene.add(hemi);
      const key = new THREE.DirectionalLight(0xfff7e8, 2.2);
      key.position.set(8, 14, 10);
      key.castShadow = true;
      scene.add(key);
      const rim = new THREE.DirectionalLight(0xa7c4ff, 0.85);
      rim.position.set(-10, 6, -9);
      scene.add(rim);

      const produced = factory(CONFIG.options);
      const root = produced?.root ?? produced;
      if (!root || !root.isObject3D) {
        throw new Error('Factory did not return a THREE.Object3D or { root: THREE.Object3D }.');
      }
      if (typeof produced?.update === 'function') {
        produced.update(0);
      }
      scene.add(root);
      root.updateMatrixWorld(true);

      const measured = computeMeshStats(root, THREE);
      const fov = CONFIG.camera.fov;
      const aspect = Math.max(window.innerWidth, 1) / Math.max(window.innerHeight, 1);
      const camera = new THREE.PerspectiveCamera(fov, aspect, 0.05, Math.max(measured.radius * 40, 200));

      const fovRad = (fov * Math.PI) / 180;
      const autoDistance = (measured.radius / Math.sin(fovRad / 2)) * 1.18;
      const distance = CONFIG.camera.distance ?? Math.max(autoDistance, 0.75);
      const az = (CONFIG.camera.azimuthDeg * Math.PI) / 180;
      const el = (CONFIG.camera.elevationDeg * Math.PI) / 180;

      camera.position.set(
        measured.center.x + distance * Math.cos(el) * Math.sin(az),
        measured.center.y + distance * Math.sin(el),
        measured.center.z + distance * Math.cos(el) * Math.cos(az),
      );
      camera.lookAt(measured.center);
      camera.updateProjectionMatrix();

      renderer.render(scene, camera);

      window.__SCULPT_PREVIEW_STATS__ = {
        factoryExport,
        meshCount: measured.meshCount,
        triangleCount: measured.triangleCount,
        bounds: measured.bounds,
        factoryStats: produced?.stats ?? null,
      };
      window.__SCULPT_PREVIEW_READY__ = true;
    } catch (error) {
      window.__SCULPT_PREVIEW_ERROR__ = error instanceof Error ? (error.stack || error.message) : String(error);
    }
  </script>
</body>
</html>
`;
}

async function resolveFactoryTarget(targetPath) {
  const resolved = path.resolve(targetPath);
  const info = await stat(resolved);
  if (info.isFile()) {
    return {
      servedRoot: path.dirname(resolved),
      moduleRelativePath: path.basename(resolved),
    };
  }
  if (!info.isDirectory()) {
    throw new Error(`Unsupported factory target: ${resolved}`);
  }
  const entries = await readdir(resolved, { withFileTypes: true });
  const jsFiles = entries
    .filter((entry) => entry.isFile() && /\.(?:m?js)$/.test(entry.name))
    .map((entry) => entry.name)
    .sort();
  const preferred = jsFiles.find((name) => /^create[A-Z]/.test(name))
    ?? jsFiles.find((name) => name === 'index.mjs' || name === 'index.js')
    ?? jsFiles[0];
  if (!preferred) {
    throw new Error(`No .js or .mjs factory module found inside ${resolved}.`);
  }
  return {
    servedRoot: resolved,
    moduleRelativePath: preferred,
  };
}

async function resolveHtmlTarget(targetPath) {
  const resolved = path.resolve(targetPath);
  const info = await stat(resolved);
  if (info.isDirectory()) {
    return {
      servedRoot: resolved,
      entryPathname: '/',
    };
  }
  if (info.isFile() && /\.html?$/i.test(resolved)) {
    return {
      servedRoot: path.dirname(resolved),
      entryPathname: `/${encodeURIComponent(path.basename(resolved))}`,
    };
  }
  throw new Error(`html-dir targetPath must be a directory or .html file: ${resolved}`);
}

export async function startEphemeralStaticServer({
  servedRoot,
  virtualRoutes = new Map(),
  threeDir = null,
}) {
  const canonicalRoot = await realpath(servedRoot);
  const canonicalThree = threeDir ? await realpath(threeDir) : null;

  const server = http.createServer(async (req, res) => {
    try {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.writeHead(405, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('Method Not Allowed');
        return;
      }

      const rawUrl = req.url || '/';
      const queryIndex = rawUrl.indexOf('?');
      const rawPathname = queryIndex >= 0 ? rawUrl.slice(0, queryIndex) : rawUrl;

      if (virtualRoutes.has(rawPathname)) {
        const entry = virtualRoutes.get(rawPathname);
        res.writeHead(200, {
          'content-type': entry.contentType || 'text/html; charset=utf-8',
          'cache-control': 'no-store',
          'x-content-type-options': 'nosniff',
        });
        res.end(req.method === 'HEAD' ? undefined : entry.body);
        return;
      }

      let mountRoot = canonicalRoot;
      let targetPathname = rawPathname;
      if (canonicalThree && rawPathname.startsWith('/__three__/')) {
        mountRoot = canonicalThree;
        targetPathname = rawPathname.slice('/__three__'.length);
      }

      const safe = resolveSafeStaticPath(mountRoot, targetPathname);
      if (!safe.ok) {
        res.writeHead(safe.status, {
          'content-type': 'text/plain; charset=utf-8',
          'cache-control': 'no-store',
        });
        res.end(safe.reason);
        return;
      }

      let fileToServe = safe.filePath;
      let fileStat;
      try {
        fileStat = await stat(fileToServe);
        if (fileStat.isDirectory()) {
          fileToServe = path.join(fileToServe, 'index.html');
          fileStat = await stat(fileToServe);
        }
      } catch {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('Not Found');
        return;
      }

      const resolvedReal = await realpath(fileToServe);
      if (
        resolvedReal !== mountRoot
        && !resolvedReal.startsWith(`${mountRoot}${path.sep}`)
      ) {
        res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
      }

      const relResolved = path.relative(mountRoot, resolvedReal);
      if (
        relResolved
          .split(path.sep)
          .some((segment) => segment.length > 0 && segment.startsWith('.'))
      ) {
        res.writeHead(403, { 'content-type': 'text/plain; charset=utf-8' });
        res.end('Forbidden');
        return;
      }

      const ext = path.extname(resolvedReal).toLowerCase();
      const contentType = MIME_TYPES[ext] || 'application/octet-stream';
      const payload = await readFile(resolvedReal);
      res.writeHead(200, {
        'content-type': contentType,
        'content-length': String(payload.length),
        'cache-control': 'no-store',
        'x-content-type-options': 'nosniff',
      });
      res.end(req.method === 'HEAD' ? undefined : payload);
    } catch {
      res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Internal Server Error');
    }
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });

  const address = server.address();
  if (!address || typeof address !== 'object') {
    throw new Error('Failed to bind ephemeral loopback server.');
  }

  return {
    server,
    port: address.port,
    baseUrl: `http://127.0.0.1:${address.port}`,
    close: async () => {
      server.closeAllConnections?.();
      await new Promise((resolve) => server.close(() => resolve()));
    },
  };
}

class MinimalCdpClient {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.eventWaiters = new Map();
    this.closed = false;

    ws.addEventListener('message', (event) => {
      let payload;
      try {
        payload = JSON.parse(String(event.data));
      } catch {
        return;
      }
      if (payload.id !== undefined) {
        const entry = this.pending.get(payload.id);
        if (!entry) return;
        this.pending.delete(payload.id);
        clearTimeout(entry.timer);
        if (payload.error) {
          entry.reject(
            new Error(`CDP ${entry.method} failed: ${payload.error.message || JSON.stringify(payload.error)}`),
          );
        } else {
          entry.resolve(payload.result ?? {});
        }
        return;
      }
      if (payload.method) {
        const waiters = this.eventWaiters.get(payload.method);
        if (waiters && waiters.length > 0) {
          this.eventWaiters.delete(payload.method);
          for (const resolve of waiters) {
            resolve(payload.params ?? {});
          }
        }
      }
    });

    const rejectAll = (reason) => {
      this.closed = true;
      for (const [, entry] of this.pending) {
        clearTimeout(entry.timer);
        entry.reject(reason);
      }
      this.pending.clear();
    };

    ws.addEventListener('close', () => {
      rejectAll(new Error('CDP WebSocket closed unexpectedly.'));
    });
    ws.addEventListener('error', () => {
      rejectAll(new Error('CDP WebSocket error.'));
    });
  }

  send(method, params = {}, sessionId = undefined, timeoutMs = 15_000) {
    if (this.closed) {
      return Promise.reject(new Error(`CDP client is closed before sending ${method}.`));
    }
    const id = this.nextId;
    this.nextId += 1;
    const message = { id, method, params };
    if (sessionId) {
      message.sessionId = sessionId;
    }
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`CDP command ${method} timed out after ${timeoutMs}ms.`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer, method });
      this.ws.send(JSON.stringify(message));
    });
  }

  close() {
    this.closed = true;
    try {
      this.ws.close();
    } catch {
      // Ignore close error.
    }
  }
}

async function openWebSocket(wsUrl, timeoutMs) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    const timer = setTimeout(() => {
      try {
        ws.close();
      } catch {
        // ignore
      }
      reject(new Error(`Timed out connecting to Chrome DevTools WebSocket (${wsUrl}).`));
    }, timeoutMs);

    ws.addEventListener('open', () => {
      clearTimeout(timer);
      resolve(ws);
    }, { once: true });

    ws.addEventListener('error', () => {
      clearTimeout(timer);
      reject(new Error(`Failed to connect to Chrome DevTools WebSocket (${wsUrl}).`));
    }, { once: true });
  });
}

function killChildTree(child, signal) {
  if (!child || !child.pid) return;
  if (process.platform !== 'win32') {
    try {
      process.kill(-child.pid, signal);
      return;
    } catch (error) {
      if (error?.code === 'ESRCH') return;
    }
  }
  try {
    child.kill(signal);
  } catch {
    // ignore already-exited child
  }
}

async function stopChildProcess(child, timeoutMs = 4000) {
  if (!child) return;
  const isExited = () => child.exitCode !== null || child.signalCode !== null;
  const closed = new Promise((resolve) => {
    if (isExited()) {
      resolve();
      return;
    }
    let done = false;
    const finish = () => {
      if (!done) {
        done = true;
        resolve();
      }
    };
    child.once('close', finish);
    child.once('exit', finish);
  });

  if (!isExited()) {
    killChildTree(child, 'SIGTERM');
    let timer;
    const exited = await Promise.race([
      closed.then(() => true),
      new Promise((resolve) => {
        timer = setTimeout(() => resolve(false), timeoutMs);
      }),
    ]);
    clearTimeout(timer);
    if (!exited && !isExited()) {
      killChildTree(child, 'SIGKILL');
      let killTimer;
      await Promise.race([
        closed,
        new Promise((resolve) => {
          killTimer = setTimeout(resolve, 2000);
        }),
      ]);
      clearTimeout(killTimer);
    }
  } else {
    // Ensure any lingering Chromium helper sub-processes in the same process group are stopped.
    killChildTree(child, 'SIGKILL');
  }
}

async function removeProfileDir(profileDir) {
  const retryable = new Set(['ENOTEMPTY', 'EBUSY', 'EPERM', 'EACCES']);
  for (let attempt = 0; attempt < 8; attempt += 1) {
    try {
      await rm(profileDir, {
        recursive: true,
        force: true,
        maxRetries: 8,
        retryDelay: 150,
      });
      return;
    } catch (error) {
      if (!retryable.has(error?.code) || attempt === 7) {
        process.stderr.write(
          `[threejs-sculpt-dna-mcp] warning: failed to remove temporary Chrome profile ${profileDir}: ${error?.message ?? error}\n`,
        );
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 150 * (attempt + 1)));
    }
  }
}

function buildReadyProbeExpression(readyGlobal) {
  if (readyGlobal) {
    return `(() => {
      if (window.__SCULPT_PREVIEW_ERROR__) {
        return { ready: false, error: String(window.__SCULPT_PREVIEW_ERROR__) };
      }
      if (window[${JSON.stringify(readyGlobal)}] === true) {
        return new Promise((resolve) => requestAnimationFrame(() => resolve({
          ready: true,
          matched: ${JSON.stringify(readyGlobal)},
        })));
      }
      return { ready: false };
    })()`;
  }

  return `(() => {
    if (window.__SCULPT_PREVIEW_ERROR__) {
      return { ready: false, error: String(window.__SCULPT_PREVIEW_ERROR__) };
    }
    const globals = ${JSON.stringify(KNOWN_READY_GLOBALS)};
    let waitingOnExplicitFlag = false;
    for (const key of globals) {
      if (window[key] === true) {
        return new Promise((resolve) => requestAnimationFrame(() => resolve({
          ready: true,
          matched: key,
        })));
      }
      if (window[key] === false) {
        waitingOnExplicitFlag = true;
      }
    }
    if (waitingOnExplicitFlag) {
      return { ready: false };
    }
    if (document.readyState === 'complete') {
      return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve({
        ready: true,
        matched: 'document.readyState',
      }))));
    }
    return { ready: false };
  })()`;
}

async function captureWithChromeCdp({
  chromeBin,
  url,
  viewport,
  readyGlobal,
  timeoutMs,
  profileParentDir,
  noSandbox,
}) {
  const profileDir = path.join(profileParentDir, `.chrome-cdp-profile-${randomUUID()}`);
  await mkdir(profileDir, { recursive: true });

  const chromeArgs = [
    '--headless=new',
    '--remote-debugging-port=0',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-background-networking',
    `--window-size=${viewport.width},${viewport.height}`,
    '--use-gl=angle',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--hide-scrollbars',
    '--mute-audio',
    `--user-data-dir=${profileDir}`,
  ];

  const needNoSandbox = noSandbox ?? (
    process.platform === 'linux'
    && (Boolean(process.env.CI) || process.getuid?.() === 0)
  );
  if (needNoSandbox) {
    chromeArgs.push('--no-sandbox', '--disable-dev-shm-usage');
  }

  let child = null;
  let cdp = null;
  let targetId = null;

  try {
    child = spawn(chromeBin, chromeArgs, {
      stdio: ['ignore', 'ignore', 'pipe'],
      detached: process.platform !== 'win32',
    });

    const wsUrl = await new Promise((resolve, reject) => {
      let stderrTail = '';
      let settled = false;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          reject(new Error(`Timed out waiting for Chrome DevTools URL. stderr: ${stderrTail}`));
        }
      }, Math.min(timeoutMs, 20_000));

      child.stderr.on('data', (chunk) => {
        stderrTail = `${stderrTail}${chunk.toString('utf8')}`.slice(-4096);
        const match = stderrTail.match(/DevTools listening on (ws:\/\/[^\s]+)/);
        if (match && !settled) {
          settled = true;
          clearTimeout(timer);
          resolve(match[1]);
        }
      });

      child.once('error', (error) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(error);
        }
      });

      child.once('exit', (code, signal) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          reject(new Error(`Chrome exited before DevTools ready (code=${code}, signal=${signal}): ${stderrTail}`));
        }
      });
    });

    const ws = await openWebSocket(wsUrl, Math.min(timeoutMs, 10_000));
    cdp = new MinimalCdpClient(ws);

    const created = await cdp.send('Target.createTarget', {
      url: 'about:blank',
    });
    targetId = created.targetId;

    const attached = await cdp.send('Target.attachToTarget', {
      targetId,
      flatten: true,
    });
    const sessionId = attached.sessionId;

    await cdp.send('Page.enable', {}, sessionId);
    await cdp.send('Runtime.enable', {}, sessionId);
    await cdp.send(
      'Emulation.setDeviceMetricsOverride',
      {
        width: viewport.width,
        height: viewport.height,
        deviceScaleFactor: viewport.deviceScaleFactor,
        mobile: false,
      },
      sessionId,
    );

    await cdp.send('Page.navigate', { url }, sessionId);

    const probeExpression = buildReadyProbeExpression(readyGlobal);
    const deadline = Date.now() + timeoutMs;
    let readyMatched = null;
    while (Date.now() < deadline) {
      const evaluated = await cdp.send(
        'Runtime.evaluate',
        {
          expression: probeExpression,
          returnByValue: true,
          awaitPromise: true,
        },
        sessionId,
        Math.min(10_000, Math.max(1000, deadline - Date.now())),
      );
      const value = evaluated?.result?.value;
      if (value?.error) {
        throw new Error(`Preview page error: ${value.error}`);
      }
      if (value?.ready === true) {
        readyMatched = value.matched ?? null;
        break;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }

    if (!readyMatched) {
      throw new Error(
        `Timed out after ${timeoutMs}ms waiting for preview readiness${readyGlobal ? ` (${readyGlobal})` : ''}.`,
      );
    }

    const statsEval = await cdp.send(
      'Runtime.evaluate',
      {
        expression: `(() => (
          window.__SCULPT_PREVIEW_STATS__
          ?? window.__REPOLIS_HERO__?.stats
          ?? window.__BRICK_HERO__?.stats
          ?? window.__SEOUL_HERO__?.stats
          ?? null
        ))()`,
        returnByValue: true,
      },
      sessionId,
    );

    const screenshot = await cdp.send(
      'Page.captureScreenshot',
      { format: 'png', fromSurface: true },
      sessionId,
      Math.min(timeoutMs, 20_000),
    );
    if (!screenshot?.data) {
      throw new Error('CDP Page.captureScreenshot returned empty data.');
    }

    return {
      pngBuffer: Buffer.from(screenshot.data, 'base64'),
      stats: statsEval?.result?.value ?? null,
      readyGlobalMatched: readyMatched,
    };
  } finally {
    if (cdp) {
      try {
        if (targetId) {
          await cdp.send('Target.closeTarget', { targetId }, undefined, 1500);
        }
      } catch {
        // best effort
      }
      try {
        await cdp.send('Browser.close', {}, undefined, 1500);
      } catch {
        // best effort
      }
      cdp.close();
    }
    await stopChildProcess(child);
    await removeProfileDir(profileDir);
  }
}

export async function renderPreview({
  targetPath,
  targetType = 'html-dir',
  outPath,
  viewport = {},
  queryParams = {},
  readyGlobal,
  camera = {},
  seed,
  variant,
  stage,
  exportName,
  timeoutMs = 30_000,
  repoRoot = DEFAULT_REPO_ROOT,
  chromeBin,
  chromeCandidates,
  threeDir,
  noSandbox,
  browserDriver,
} = {}) {
  if (typeof targetPath !== 'string' || targetPath.trim().length === 0 || targetPath.includes('\0')) {
    return {
      ok: false,
      code: 'invalid-target-path',
      message: 'targetPath must be a non-empty string without NUL bytes.',
    };
  }
  if (typeof outPath !== 'string' || outPath.trim().length === 0 || outPath.includes('\0')) {
    return {
      ok: false,
      code: 'invalid-out-path',
      message: 'outPath must be a non-empty string without NUL bytes.',
    };
  }
  if (targetType !== 'html-dir' && targetType !== 'factory-module') {
    return {
      ok: false,
      code: 'invalid-target-type',
      message: `targetType must be "html-dir" or "factory-module", got "${targetType}".`,
    };
  }
  if (readyGlobal !== undefined && readyGlobal !== null) {
    if (typeof readyGlobal !== 'string' || !SAFE_IDENTIFIER_RE.test(readyGlobal)) {
      return {
        ok: false,
        code: 'invalid-ready-global',
        message: 'readyGlobal must be a valid JavaScript identifier.',
      };
    }
  }

  const resolvedViewport = {
    width: Math.max(64, Math.min(4096, Math.round(Number(viewport?.width) || 1200))),
    height: Math.max(64, Math.min(4096, Math.round(Number(viewport?.height) || 720))),
    deviceScaleFactor: Math.max(1, Math.min(3, Number(viewport?.deviceScaleFactor) || 1)),
  };
  const resolvedTimeoutMs = Math.max(1000, Math.min(300_000, Math.round(Number(timeoutMs) || 30_000)));
  const resolvedTargetPath = path.isAbsolute(targetPath)
    ? path.resolve(targetPath)
    : path.resolve(repoRoot, targetPath);
  const resolvedOutPath = path.isAbsolute(outPath)
    ? path.resolve(outPath)
    : path.resolve(repoRoot, outPath);

  if (!(await pathExists(resolvedTargetPath))) {
    return {
      ok: false,
      code: 'target-not-found',
      message: `Target path does not exist: ${resolvedTargetPath}`,
    };
  }

  let resolvedChromeBin = null;
  if (typeof browserDriver !== 'function') {
    resolvedChromeBin = await findChrome({
      chromeBin,
      candidates: chromeCandidates,
    });
    if (!resolvedChromeBin) {
      return {
        ok: false,
        code: 'chrome-not-found',
        message: 'Set CHROME_BIN or install Chrome/Chromium to enable headless WebGL rendering.',
      };
    }
  }

  let servedRoot;
  let entryPathname = '/';
  let resolvedReadyGlobal = readyGlobal ?? null;
  let localThreeDir = null;
  const virtualRoutes = new Map();

  try {
    if (targetType === 'html-dir') {
      const target = await resolveHtmlTarget(resolvedTargetPath);
      servedRoot = target.servedRoot;
      entryPathname = target.entryPathname;
    } else {
      const target = await resolveFactoryTarget(resolvedTargetPath);
      servedRoot = target.servedRoot;
      localThreeDir = threeDir
        ? path.resolve(threeDir)
        : await findLocalThreeDir(servedRoot, repoRoot);

      if (!localThreeDir && typeof browserDriver !== 'function') {
        return {
          ok: false,
          code: 'three-not-found',
          message: 'Could not locate a local node_modules/three package for offline factory-module rendering.',
        };
      }

      const harnessHtml = generateFactoryHarnessHtml({
        moduleRelativePath: target.moduleRelativePath,
        exportName,
        seed,
        variant,
        stage,
        camera,
        hasLocalThree: Boolean(localThreeDir),
      });
      virtualRoutes.set('/__sculpt_harness__.html', {
        contentType: 'text/html; charset=utf-8',
        body: harnessHtml,
      });
      entryPathname = '/__sculpt_harness__.html';
      if (!resolvedReadyGlobal) {
        resolvedReadyGlobal = '__SCULPT_PREVIEW_READY__';
      }
    }
  } catch (error) {
    return {
      ok: false,
      code: 'target-setup-failed',
      message: error instanceof Error ? error.message : String(error),
    };
  }

  const httpServer = await startEphemeralStaticServer({
    servedRoot,
    virtualRoutes,
    threeDir: localThreeDir,
  });

  try {
    const urlObj = new URL(entryPathname, httpServer.baseUrl);
    if (queryParams && typeof queryParams === 'object') {
      for (const [key, value] of Object.entries(queryParams)) {
        if (value !== undefined && value !== null) {
          urlObj.searchParams.set(String(key), String(value));
        }
      }
    }

    await mkdir(path.dirname(resolvedOutPath), { recursive: true });

    const captureResult = typeof browserDriver === 'function'
      ? await browserDriver({
        url: urlObj.href,
        viewport: resolvedViewport,
        readyGlobal: resolvedReadyGlobal,
        timeoutMs: resolvedTimeoutMs,
        servedRoot,
        targetType,
      })
      : await captureWithChromeCdp({
        chromeBin: resolvedChromeBin,
        url: urlObj.href,
        viewport: resolvedViewport,
        readyGlobal: resolvedReadyGlobal,
        timeoutMs: resolvedTimeoutMs,
        profileParentDir: os.tmpdir(),
        noSandbox,
      });

    const pngBuffer = Buffer.isBuffer(captureResult?.pngBuffer)
      ? captureResult.pngBuffer
      : Buffer.from(captureResult?.pngBuffer ?? []);
    if (pngBuffer.length === 0) {
      return {
        ok: false,
        code: 'empty-screenshot',
        message: 'Headless renderer produced an empty screenshot buffer.',
      };
    }

    await writeFile(resolvedOutPath, pngBuffer);
    const sha256 = createHash('sha256').update(pngBuffer).digest('hex');

    return {
      ok: true,
      outPath: resolvedOutPath,
      sha256,
      bytes: pngBuffer.length,
      viewport: resolvedViewport,
      targetType,
      targetPath: resolvedTargetPath,
      readyGlobalMatched: captureResult?.readyGlobalMatched ?? resolvedReadyGlobal,
      stats: captureResult?.stats ?? null,
      chromeBin: resolvedChromeBin ?? 'custom-driver',
    };
  } catch (error) {
    return {
      ok: false,
      code: error?.code || 'render-failed',
      message: error instanceof Error ? error.message : String(error),
    };
  } finally {
    await httpServer.close();
  }
}
