import assert from 'node:assert/strict';
import { execFile as execFileCallback, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { access, mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { PassThrough } from 'node:stream';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import {
  DEFAULT_PROTOCOL_VERSION,
  JSON_RPC_ERRORS,
  createMcpServer,
} from '../src/protocol.mjs';
import {
  findChrome,
  generateFactoryHarnessHtml,
  renderPreview,
  resolveSafeStaticPath,
  startEphemeralStaticServer,
} from '../src/headless-renderer.mjs';
import {
  DEFAULT_REPO_ROOT,
  TOOL_NAMES,
  createTools,
} from '../src/tools.mjs';
import {
  buildMlxChatRequest,
  buildOllamaChatRequest,
  extractVerdictFromVlmResponse,
  parseLoopbackUrl,
  runLocalVlmReview,
} from '../src/vlm-client.mjs';

const TEST_DIR = path.dirname(fileURLToPath(import.meta.url));
const ADAPTER_DIR = path.resolve(TEST_DIR, '..');
const REPO_ROOT = DEFAULT_REPO_ROOT;
const BIN_PATH = path.join(ADAPTER_DIR, 'bin', 'server.mjs');

// Minimal valid 1x1 PNG bytes for deterministic mock driver assertions.
const MINIMAL_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const MINIMAL_PNG_BUFFER = Buffer.from(MINIMAL_PNG_BASE64, 'base64');

let scratchDir;

before(async () => {
  scratchDir = path.join(ADAPTER_DIR, `.tmp-test-${randomUUID()}`);
  await mkdir(scratchDir, { recursive: true });
});

after(async () => {
  if (scratchDir) {
    await rm(scratchDir, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 150,
    });
  }
});

async function pathExists(targetPath) {
  try {
    await access(targetPath);
    return true;
  } catch {
    return false;
  }
}

describe('MCP JSON-RPC 2.0 stdio protocol', () => {
  it('negotiates protocol versions, handles ping, ignores notifications, and lists exact 6 tools', async () => {
    const tools = createTools({ repoRoot: REPO_ROOT });
    const server = createMcpServer({ tools });

    const initModern = await server.handleMessage({
      jsonrpc: '2.0',
      id: 1,
      method: 'initialize',
      params: { protocolVersion: '2025-11-25' },
    });
    assert.equal(initModern.jsonrpc, '2.0');
    assert.equal(initModern.id, 1);
    assert.equal(initModern.result.protocolVersion, '2025-11-25');
    assert.deepEqual(initModern.result.capabilities, { tools: {} });
    assert.equal(initModern.result.serverInfo.name, 'threejs-sculpt-dna-visual-regression');
    assert.equal(initModern.result.serverInfo.version, '0.7.0');

    const initFallback = await server.handleMessage({
      jsonrpc: '2.0',
      id: 2,
      method: 'initialize',
      params: { protocolVersion: '2099-01-01' },
    });
    assert.equal(initFallback.result.protocolVersion, DEFAULT_PROTOCOL_VERSION);

    const notif = await server.handleMessage({
      jsonrpc: '2.0',
      method: 'notifications/initialized',
    });
    assert.equal(notif, null);

    const ping = await server.handleMessage({
      jsonrpc: '2.0',
      id: 3,
      method: 'ping',
    });
    assert.deepEqual(ping.result, {});

    const list = await server.handleMessage({
      jsonrpc: '2.0',
      id: 4,
      method: 'tools/list',
    });
    const names = list.result.tools.map((tool) => tool.name);
    assert.deepEqual(names, [...TOOL_NAMES]);
    assert.equal(names.length, 6);
  });

  it('returns standard JSON-RPC errors for unknown methods, parse errors, and invalid params', async () => {
    const server = createMcpServer({ tools: createTools({ repoRoot: REPO_ROOT }) });

    const unknownMethod = await server.handleMessage({
      jsonrpc: '2.0',
      id: 10,
      method: 'resources/list',
    });
    assert.equal(unknownMethod.error.code, JSON_RPC_ERRORS.METHOD_NOT_FOUND);

    const parseError = await server.handleLine('{not valid json');
    assert.equal(parseError.error.code, JSON_RPC_ERRORS.PARSE_ERROR);
    assert.equal(parseError.id, null);

    const emptyLine = await server.handleLine('   ');
    assert.equal(emptyLine, null);

    const unknownTool = await server.handleMessage({
      jsonrpc: '2.0',
      id: 11,
      method: 'tools/call',
      params: { name: 'sculpt_does_not_exist', arguments: {} },
    });
    assert.equal(unknownTool.error.code, JSON_RPC_ERRORS.INVALID_PARAMS);

    const badArgs = await server.handleMessage({
      jsonrpc: '2.0',
      id: 12,
      method: 'tools/call',
      params: { name: 'sculpt_probe_reference', arguments: 'not-an-object' },
    });
    assert.equal(badArgs.error.code, JSON_RPC_ERRORS.INVALID_PARAMS);
  });

  it('streams newline-delimited JSON-RPC over PassThrough streams cleanly', async () => {
    const input = new PassThrough();
    const output = new PassThrough();
    const chunks = [];
    output.on('data', (chunk) => chunks.push(chunk.toString('utf8')));

    const server = createMcpServer({
      tools: createTools({ repoRoot: REPO_ROOT }),
      input,
      output,
    });
    const controller = server.start();

    input.write('\n');
    input.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26' } })}\n`);
    input.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
    input.write(`${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'ping' })}\n`);
    input.write(`${JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'tools/list' })}\n`);
    input.end();

    await controller.done;
    const lines = chunks.join('').trim().split('\n').map((line) => JSON.parse(line));
    assert.equal(lines.length, 3);
    assert.equal(lines[0].id, 1);
    assert.equal(lines[1].id, 2);
    assert.deepEqual(lines[1].result, {});
    assert.equal(lines[2].id, 3);
    assert.equal(lines[2].result.tools.length, 6);
  });

  it('runs bin/server.mjs end-to-end over stdio without stdout noise', async () => {
    const child = spawn(process.execPath, [BIN_PATH], {
      cwd: REPO_ROOT,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let stdout = '';
    let stderr = '';
    child.stdout.on('data', (chunk) => { stdout += chunk.toString('utf8'); });
    child.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8'); });

    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } })}\n`);
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })}\n`);
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'tools/list' })}\n`);
    child.stdin.end();

    const exitCode = await new Promise((resolve, reject) => {
      child.once('error', reject);
      child.once('exit', resolve);
    });

    assert.equal(exitCode, 0, `stderr was: ${stderr}`);
    const messages = stdout.trim().split('\n').map((line) => JSON.parse(line));
    assert.equal(messages.length, 2);
    assert.equal(messages[0].result.protocolVersion, '2025-06-18');
    assert.deepEqual(messages[1].result.tools.map((t) => t.name), [...TOOL_NAMES]);
  });
});

describe('Live MCP tool calls against committed repository fixtures', () => {
  it('sculpt_probe_reference probes assets/brick-offroad-reference.jpeg', async () => {
    const server = createMcpServer({ tools: createTools({ repoRoot: REPO_ROOT }) });
    const res = await server.handleMessage({
      jsonrpc: '2.0',
      id: 20,
      method: 'tools/call',
      params: {
        name: 'sculpt_probe_reference',
        arguments: { imagePath: 'assets/brick-offroad-reference.jpeg' },
      },
    });
    assert.equal(res.result.isError, false);
    assert.equal(res.result.structuredContent.ok, true);
    assert.equal(res.result.structuredContent.probe.type, 'jpeg');
    assert.equal(res.result.structuredContent.probe.width, 1600);
    assert.equal(res.result.structuredContent.probe.height, 1394);
    assert.equal(res.result.structuredContent.probe.technicalSuitability, 'pass');
  });

  it('sculpt_compare_visual builds a hash-bound comparison sheet with diagnostics', async () => {
    const outSheetPath = path.join(scratchDir, 'brick-compare.png');
    const server = createMcpServer({ tools: createTools({ repoRoot: REPO_ROOT }) });
    const res = await server.handleMessage({
      jsonrpc: '2.0',
      id: 21,
      method: 'tools/call',
      params: {
        name: 'sculpt_compare_visual',
        arguments: {
          referencePath: 'assets/brick-offroad-sculpt-dna-result.png',
          renderPath: 'assets/brick-offroad-hero.png',
          outSheetPath,
          includeDiagnostics: true,
        },
      },
    });
    assert.equal(res.result.isError, false, JSON.stringify(res.result.structuredContent));
    const data = res.result.structuredContent;
    assert.equal(data.ok, true);
    assert.match(data.comparisonSha256, /^[0-9a-f]{64}$/);
    assert.match(data.referenceSha256, /^[0-9a-f]{64}$/);
    assert.match(data.renderSha256, /^[0-9a-f]{64}$/);
    assert.ok(data.fitDiagnostics && typeof data.fitDiagnostics === 'object');
    assert.equal(await pathExists(outSheetPath), true);
    const diskHash = createHash('sha256').update(await readFile(outSheetPath)).digest('hex');
    assert.equal(data.comparisonSha256, diskHash);
  });

  it('sculpt_check_regression_matrix verifies committed Brick spec + manifest (stdout and --out)', async () => {
    const server = createMcpServer({ tools: createTools({ repoRoot: REPO_ROOT }) });
    const resStdout = await server.handleMessage({
      jsonrpc: '2.0',
      id: 22,
      method: 'tools/call',
      params: {
        name: 'sculpt_check_regression_matrix',
        arguments: {
          baseSpecPath: 'examples/brick-offroad/object-sculpt-spec.json',
          manifestPath: 'examples/showcase/variants/brick/sculpt-dna-manifest.json',
        },
      },
    });
    assert.equal(resStdout.result.isError, false);
    assert.equal(resStdout.result.structuredContent.ok, true);
    assert.equal(resStdout.result.structuredContent.report.ok, true);
    assert.ok(resStdout.result.structuredContent.report.summary.passing >= 1);

    const outReportPath = path.join(scratchDir, 'brick-matrix-report.json');
    const resFile = await server.handleMessage({
      jsonrpc: '2.0',
      id: 23,
      method: 'tools/call',
      params: {
        name: 'sculpt_check_regression_matrix',
        arguments: {
          baseSpecPath: 'examples/brick-offroad/object-sculpt-spec.json',
          manifestPath: 'examples/showcase/variants/brick/sculpt-dna-manifest.json',
          outReportPath,
        },
      },
    });
    assert.equal(resFile.result.isError, false);
    assert.equal(resFile.result.structuredContent.ok, true);
    assert.equal(await pathExists(outReportPath), true);
    const written = JSON.parse(await readFile(outReportPath, 'utf8'));
    assert.equal(written.ok, true);
  });

  it('sculpt_run_proof validates a committed spec in validate-spec mode', async () => {
    const server = createMcpServer({ tools: createTools({ repoRoot: REPO_ROOT }) });
    const res = await server.handleMessage({
      jsonrpc: '2.0',
      id: 24,
      method: 'tools/call',
      params: {
        name: 'sculpt_run_proof',
        arguments: {
          mode: 'validate-spec',
          specPath: 'examples/brick-offroad/object-sculpt-spec.json',
          strictQuality: true,
        },
      },
    });
    assert.equal(res.result.isError, false);
    assert.equal(res.result.structuredContent.ok, true);
    assert.equal(res.result.structuredContent.result.ok, true);
    assert.deepEqual(res.result.structuredContent.result.errors, []);
  });

  it('rejects NUL bytes cleanly and handles sculpt_vlm_preset safely', async () => {
    const server = createMcpServer({ tools: createTools({ repoRoot: REPO_ROOT }) });
    const nulRes = await server.handleMessage({
      jsonrpc: '2.0',
      id: 25,
      method: 'tools/call',
      params: {
        name: 'sculpt_probe_reference',
        arguments: { imagePath: 'assets/brick\0bad.jpeg' },
      },
    });
    assert.equal(nulRes.result.isError, true);
    assert.equal(nulRes.result.structuredContent.code, 'unsafe-path');

    const vlmRes = await server.handleMessage({
      jsonrpc: '2.0',
      id: 26,
      method: 'tools/call',
      params: {
        name: 'sculpt_vlm_preset',
        arguments: { action: 'list' },
      },
    });
    const scriptExists = await pathExists(path.join(REPO_ROOT, 'scripts', 'local_vlm_preset.py'));
    if (scriptExists) {
      assert.equal(vlmRes.result.isError, false);
      assert.equal(vlmRes.result.structuredContent.ok, true);
      assert.ok(vlmRes.result.structuredContent.result.presetCount >= 2);

      const showRes = await server.handleMessage({
        jsonrpc: '2.0',
        id: 27,
        method: 'tools/call',
        params: {
          name: 'sculpt_vlm_preset',
          arguments: { action: 'show', presetId: 'mlx-qwen2.5vl-7b-4bit' },
        },
      });
      assert.equal(showRes.result.isError, false);
      assert.equal(showRes.result.structuredContent.result.backend, 'mlx');

      const validateRes = await server.handleMessage({
        jsonrpc: '2.0',
        id: 28,
        method: 'tools/call',
        params: {
          name: 'sculpt_vlm_preset',
          arguments: { action: 'validate' },
        },
      });
      assert.equal(validateRes.result.isError, false);
      assert.equal(validateRes.result.structuredContent.result.ok, true);
    } else {
      assert.equal(vlmRes.result.isError, true);
      assert.equal(vlmRes.result.structuredContent.code, 'local-vlm-script-missing');
    }
  });
});

describe('Headless renderer security, mock CDP driver, and optional Chrome smoke test', () => {
  it('blocks path traversal, encoded traversal, dotfiles (.git), and NUL bytes', async () => {
    const htmlFixtureDir = path.join(scratchDir, 'traversal-site');
    await mkdir(htmlFixtureDir, { recursive: true });
    await writeFile(path.join(htmlFixtureDir, 'index.html'), '<h1>ok</h1>', 'utf8');

    const blockedPaths = [
      '/../package.json',
      '/%2e%2e/package.json',
      '/sub/../../etc/passwd',
      '/.git/HEAD',
      '/.env',
      '/foo%00bar.html',
      '/bad\\..\\path',
    ];
    for (const candidate of blockedPaths) {
      const resolved = resolveSafeStaticPath(htmlFixtureDir, candidate);
      assert.equal(resolved.ok, false, `Expected "${candidate}" to be blocked`);
    }

    const rawHttpStatus = (port, rawPath) => new Promise((resolve, reject) => {
      const req = http.request(
        { host: '127.0.0.1', port, path: rawPath, method: 'GET' },
        (res) => {
          res.resume();
          resolve(res.statusCode);
        },
      );
      req.once('error', reject);
      req.end();
    });

    const staticServer = await startEphemeralStaticServer({ servedRoot: htmlFixtureDir });
    try {
      const okResp = await fetch(`${staticServer.baseUrl}/index.html`);
      assert.equal(okResp.status, 200);
      assert.equal(okResp.headers.get('cache-control'), 'no-store');

      assert.equal(await rawHttpStatus(staticServer.port, '/../package.json'), 403);
      assert.equal(await rawHttpStatus(staticServer.port, '/%2e%2e/package.json'), 403);
      assert.equal(await rawHttpStatus(staticServer.port, '/.git/HEAD'), 403);
    } finally {
      await staticServer.close();
    }
  });

  it('fails closed with chrome-not-found when no Chrome binary exists', async () => {
    const htmlFixtureDir = path.join(scratchDir, 'no-chrome-site');
    await mkdir(htmlFixtureDir, { recursive: true });
    await writeFile(path.join(htmlFixtureDir, 'index.html'), '<h1>ok</h1>', 'utf8');

    const result = await renderPreview({
      targetPath: htmlFixtureDir,
      targetType: 'html-dir',
      outPath: path.join(scratchDir, 'missing-chrome.png'),
      chromeCandidates: [],
    });
    assert.equal(result.ok, false);
    assert.equal(result.code, 'chrome-not-found');
    assert.match(result.message, /CHROME_BIN/);
  });

  it('renders via mock browserDriver in html-dir and factory-module modes with SHA-256 verification', async () => {
    const htmlFixtureDir = path.join(scratchDir, 'mock-html-dir');
    await mkdir(htmlFixtureDir, { recursive: true });
    await writeFile(path.join(htmlFixtureDir, 'index.html'), '<canvas id="c"></canvas>', 'utf8');

    const outHtmlPng = path.join(scratchDir, 'mock-html-out.png');
    let observedHtmlUrl = null;
    const htmlResult = await renderPreview({
      targetPath: htmlFixtureDir,
      targetType: 'html-dir',
      outPath: outHtmlPng,
      queryParams: { stage: 'full', capture: 1 },
      readyGlobal: '__SCULPT_PREVIEW_READY__',
      browserDriver: async ({ url }) => {
        observedHtmlUrl = url;
        const resp = await fetch(url);
        assert.equal(resp.status, 200);
        assert.match(await resp.text(), /canvas/);
        return {
          pngBuffer: MINIMAL_PNG_BUFFER,
          stats: { meshCount: 4, triangleCount: 120 },
          readyGlobalMatched: '__SCULPT_PREVIEW_READY__',
        };
      },
    });
    assert.equal(htmlResult.ok, true);
    assert.match(observedHtmlUrl, /^http:\/\/127\.0\.0\.1:\d+\/\?stage=full&capture=1$/);
    const expectedHash = createHash('sha256').update(MINIMAL_PNG_BUFFER).digest('hex');
    assert.equal(htmlResult.sha256, expectedHash);
    assert.equal(htmlResult.stats.triangleCount, 120);

    // Factory-module mode with mock local node_modules/three
    const factoryDir = path.join(scratchDir, 'mock-factory');
    const mockThreeBuild = path.join(factoryDir, 'node_modules', 'three', 'build');
    await mkdir(mockThreeBuild, { recursive: true });
    await writeFile(path.join(mockThreeBuild, 'three.module.js'), 'export const REVISION = "mock";', 'utf8');
    await writeFile(
      path.join(factoryDir, 'createMockAsset.mjs'),
      'export function createMockAsset() { return {}; }\n',
      'utf8',
    );

    const outFactoryPng = path.join(scratchDir, 'mock-factory-out.png');
    const factoryResult = await renderPreview({
      targetPath: path.join(factoryDir, 'createMockAsset.mjs'),
      targetType: 'factory-module',
      outPath: outFactoryPng,
      seed: 42,
      variant: 'v001',
      camera: { azimuthDeg: 45, elevationDeg: 20, distance: 6 },
      browserDriver: async ({ url }) => {
        const harnessResp = await fetch(url);
        assert.equal(harnessResp.status, 200);
        const html = await harnessResp.text();
        assert.match(html, /"three":\s*"\/__three__\/build\/three\.module\.js"/);
        assert.match(html, /createMockAsset\.mjs/);
        const threeResp = await fetch(new URL('/__three__/build/three.module.js', url));
        assert.equal(threeResp.status, 200);
        return {
          pngBuffer: MINIMAL_PNG_BUFFER,
          stats: { meshCount: 1, triangleCount: 12 },
          readyGlobalMatched: '__SCULPT_PREVIEW_READY__',
        };
      },
    });
    assert.equal(factoryResult.ok, true);
    assert.equal(factoryResult.sha256, expectedHash);
    assert.equal(factoryResult.targetType, 'factory-module');
  });

  it('captures a real PNG with headless Chrome when Chrome is available', async (t) => {
    const chromePath = await findChrome();
    if (!chromePath) {
      t.skip('Chrome/Chromium binary not installed on this machine');
      return;
    }

    const liveDir = path.join(scratchDir, 'live-chrome-fixture');
    await mkdir(liveDir, { recursive: true });
    await writeFile(
      path.join(liveDir, 'index.html'),
      `<!doctype html>
      <html>
        <body style="margin:0;background:#1a1d22">
          <canvas id="c" width="320" height="240"></canvas>
          <script>
            const c = document.getElementById('c');
            const ctx = c.getContext('2d');
            ctx.fillStyle = '#4e7a52';
            ctx.fillRect(40, 40, 240, 160);
            window.__SCULPT_PREVIEW_STATS__ = { meshCount: 1, triangleCount: 12 };
            window.__SCULPT_PREVIEW_READY__ = true;
          </script>
        </body>
      </html>`,
      'utf8',
    );

    const outPng = path.join(scratchDir, 'live-chrome.png');
    const result = await renderPreview({
      targetPath: liveDir,
      targetType: 'html-dir',
      outPath: outPng,
      viewport: { width: 320, height: 240 },
      readyGlobal: '__SCULPT_PREVIEW_READY__',
      timeoutMs: 25_000,
    });

    assert.equal(result.ok, true, result.message);
    const bytes = await readFile(outPng);
    assert.deepEqual(bytes.subarray(0, 8), Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    assert.equal(result.sha256, createHash('sha256').update(bytes).digest('hex'));
    assert.deepEqual(result.stats, { meshCount: 1, triangleCount: 12 });
  });
});

describe('Loopback-only local VLM client (Ollama & Apple Silicon MLX)', () => {
  it('blocks remote hosts, cloud metadata IPs, HTTPS, credentials, and non-http protocols (SSRF guard)', () => {
    const forbidden = [
      'https://api.openai.com/v1/chat/completions',
      'http://169.254.169.254/latest/meta-data/',
      'https://127.0.0.1:11434/api/chat',
      'http://user:pass@127.0.0.1:11434/api/chat',
      'http://example.com/api/chat',
      'file:///etc/passwd',
    ];
    for (const url of forbidden) {
      assert.throws(
        () => parseLoopbackUrl(url),
        (error) => error?.code === 'non-loopback-url',
        `Expected SSRF guard to reject ${url}`,
      );
    }

    assert.equal(parseLoopbackUrl('http://127.0.0.1:11434/api/chat').hostname, '127.0.0.1');
    assert.equal(parseLoopbackUrl('http://localhost:8080/v1/chat/completions').hostname, 'localhost');
    assert.equal(parseLoopbackUrl('http://[::1]:11434/api/chat').hostname, '[::1]');
  });

  it('rejects non-loopback endpointOverride before issuing any fetch call', async () => {
    let fetchCalled = false;
    const result = await runLocalVlmReview({
      presetId: 'ollama-qwen2.5vl',
      endpointOverride: 'https://api.openai.com/v1/chat/completions',
      fetchImpl: async () => {
        fetchCalled = true;
        throw new Error('fetch should never be called for non-loopback URLs');
      },
    });
    assert.equal(result.ok, false);
    assert.equal(result.code, 'non-loopback-url');
    assert.equal(fetchCalled, false);
  });

  it('completes loopback mock fetch roundtrip for Ollama (/api/chat) and MLX (/v1/chat/completions)', async () => {
    const sampleVerdict = {
      ok: true,
      action: 'continue',
      aiVisionScore: 0.91,
      summary: 'Silhouette and proportions align closely with reference.',
    };

    // 1. Ollama /api/chat roundtrip
    let ollamaCall = null;
    const ollamaResult = await runLocalVlmReview({
      presetId: 'ollama-qwen2.5vl-7b',
      backend: 'ollama',
      comparisonSha256: 'a'.repeat(64),
      buildRequestImpl: async () => buildOllamaChatRequest({
        endpoint: 'http://127.0.0.1:11434/api/chat',
        model: 'qwen2.5vl:7b',
        systemPrompt: 'Inspect the side-by-side comparison sheet.',
        userPrompt: 'Return JSON verdict.',
        imageBase64: MINIMAL_PNG_BASE64,
      }),
      fetchImpl: async (url, init) => {
        ollamaCall = { url, init, body: JSON.parse(init.body) };
        return new Response(
          JSON.stringify({
            model: 'qwen2.5vl:7b',
            done: true,
            message: { role: 'assistant', content: JSON.stringify(sampleVerdict) },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      },
      parseVerdictImpl: async ({ rawResponse, backend }) => (
        extractVerdictFromVlmResponse(rawResponse, { backend })
      ),
    });

    assert.equal(ollamaResult.ok, true);
    assert.equal(ollamaResult.backend, 'ollama');
    assert.equal(ollamaCall.url, 'http://127.0.0.1:11434/api/chat');
    assert.equal(ollamaCall.init.redirect, 'error');
    assert.equal(ollamaCall.body.stream, false);
    assert.equal(ollamaCall.body.messages[1].images[0], MINIMAL_PNG_BASE64);
    assert.deepEqual(ollamaResult.verdict, sampleVerdict);

    // 2. Apple Silicon MLX /v1/chat/completions roundtrip
    let mlxCall = null;
    const mlxResult = await runLocalVlmReview({
      presetId: 'mlx-qwen2.5vl-7b-4bit',
      backend: 'mlx',
      comparisonSha256: 'b'.repeat(64),
      buildRequestImpl: async () => buildMlxChatRequest({
        endpoint: 'http://localhost:8080/v1/chat/completions',
        model: 'mlx-community/Qwen2.5-VL-7B-Instruct-4bit',
        systemPrompt: 'Inspect the side-by-side comparison sheet.',
        userPrompt: 'Return JSON verdict.',
        imageBase64: MINIMAL_PNG_BASE64,
      }),
      fetchImpl: async (url, init) => {
        mlxCall = { url, init, body: JSON.parse(init.body) };
        return new Response(
          JSON.stringify({
            id: 'chatcmpl-local-1',
            choices: [
              {
                index: 0,
                message: {
                  role: 'assistant',
                  content: `\`\`\`json\n${JSON.stringify(sampleVerdict)}\n\`\`\``,
                },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      },
      parseVerdictImpl: async ({ rawResponse, backend }) => (
        extractVerdictFromVlmResponse(rawResponse, { backend })
      ),
    });

    assert.equal(mlxResult.ok, true);
    assert.equal(mlxResult.backend, 'mlx');
    assert.equal(mlxCall.url, 'http://localhost:8080/v1/chat/completions');
    assert.equal(mlxCall.init.redirect, 'error');
    assert.match(
      mlxCall.body.messages[1].content[1].image_url.url,
      /^data:image\/png;base64,/,
    );
    assert.deepEqual(mlxResult.verdict, sampleVerdict);
  });

  it('wires runLocalVlm inside sculpt_compare_visual tool call', async () => {
    const outSheetPath = path.join(scratchDir, 'brick-compare-vlm.png');
    const tools = createTools({
      repoRoot: REPO_ROOT,
      vlmReviewImpl: async ({ presetId, comparisonSha256 }) => ({
        ok: true,
        backend: 'ollama',
        endpoint: 'http://127.0.0.1:11434/api/chat',
        presetId,
        verdict: {
          ok: true,
          action: 'continue',
          comparisonSha256,
        },
      }),
    });
    const server = createMcpServer({ tools });
    const res = await server.handleMessage({
      jsonrpc: '2.0',
      id: 30,
      method: 'tools/call',
      params: {
        name: 'sculpt_compare_visual',
        arguments: {
          referencePath: 'assets/brick-offroad-sculpt-dna-result.png',
          renderPath: 'assets/brick-offroad-hero.png',
          outSheetPath,
          vlmPreset: 'ollama-qwen2.5vl-7b',
          runLocalVlm: true,
          reviewId: 'test-review-1',
          reviewType: 'pass-review',
          passId: 'form-refinement',
        },
      },
    });
    assert.equal(res.result.isError, false, JSON.stringify(res.result.structuredContent));
    const data = res.result.structuredContent;
    assert.equal(data.ok, true);
    assert.equal(data.localVlm.ok, true);
    assert.equal(data.localVlm.verdict.comparisonSha256, data.comparisonSha256);
  });

  it('integrates end-to-end with scripts/local_vlm_preset.py build-request and parse-verdict for Ollama and MLX', async (t) => {
    const scriptPath = path.join(REPO_ROOT, 'scripts', 'local_vlm_preset.py');
    if (!(await pathExists(scriptPath))) {
      t.skip('scripts/local_vlm_preset.py not present yet');
      return;
    }

    const sheetPath = path.join(scratchDir, 'local-vlm-sheet.png');
    await writeFile(sheetPath, MINIMAL_PNG_BUFFER);
    const sheetSha = createHash('sha256').update(MINIMAL_PNG_BUFFER).digest('hex');

    const canonicalVerdict = {
      artifactType: 'threejs-sculpt-module-review',
      version: 1,
      reviewId: 'local-vlm-e2e-1',
      comparisonSha256: sheetSha,
      action: 'continue',
      overallScore: 0.92,
      layerScores: {
        silhouetteProportion: 0.93,
        componentStructure: 0.91,
        formDetail: 0.9,
        materialSurface: 0.92,
        lightingCamera: 0.94,
      },
      summary: 'Loopback local VLM review matched silhouette and material cues.',
    };

    // Real build-request + mock loopback fetch + real parse-verdict (Ollama)
    let ollamaUrl = null;
    const ollama = await runLocalVlmReview({
      presetId: 'ollama-qwen2.5vl-7b',
      comparisonSheetPath: sheetPath,
      comparisonSha256: sheetSha,
      reviewType: 'module',
      reviewId: 'local-vlm-e2e-1',
      repoRoot: REPO_ROOT,
      fetchImpl: async (url, init) => {
        ollamaUrl = url;
        const body = JSON.parse(init.body);
        assert.equal(body.stream, false);
        assert.equal(body.messages[1].images[0], MINIMAL_PNG_BASE64);
        return new Response(
          JSON.stringify({
            message: { role: 'assistant', content: JSON.stringify(canonicalVerdict) },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      },
    });
    assert.equal(ollama.ok, true, ollama.message);
    assert.equal(ollamaUrl, 'http://127.0.0.1:11434/api/chat');
    assert.equal(ollama.verdict.comparisonSha256, sheetSha);
    assert.equal(ollama.verdict.reviewer.backend, 'ollama');

    // Real build-request + mock loopback fetch + real parse-verdict (MLX)
    let mlxUrl = null;
    const mlx = await runLocalVlmReview({
      presetId: 'mlx-qwen2.5vl-7b-4bit',
      comparisonSheetPath: sheetPath,
      comparisonSha256: sheetSha,
      reviewType: 'module',
      reviewId: 'local-vlm-e2e-1',
      repoRoot: REPO_ROOT,
      fetchImpl: async (url, init) => {
        mlxUrl = url;
        const body = JSON.parse(init.body);
        assert.match(body.messages[1].content[1].image_url.url, /^data:image\/png;base64,/);
        return new Response(
          JSON.stringify({
            choices: [
              {
                index: 0,
                message: { role: 'assistant', content: JSON.stringify(canonicalVerdict) },
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      },
    });
    assert.equal(mlx.ok, true, mlx.message);
    assert.equal(mlxUrl, 'http://127.0.0.1:8080/v1/chat/completions');
    assert.equal(mlx.verdict.comparisonSha256, sheetSha);
    assert.equal(mlx.verdict.reviewer.backend, 'mlx');
  });
});

describe('Security and runtime regression fixes', () => {
  it('sends a single content-type: application/json header over real loopback HTTP to local VLM server', async (t) => {
    const scriptPath = path.join(REPO_ROOT, 'scripts', 'local_vlm_preset.py');
    if (!(await pathExists(scriptPath))) {
      t.skip('scripts/local_vlm_preset.py not present');
      return;
    }

    const sheetPath = path.join(scratchDir, 'real-http-vlm-sheet.png');
    await writeFile(sheetPath, MINIMAL_PNG_BUFFER);
    const sheetSha = createHash('sha256').update(MINIMAL_PNG_BUFFER).digest('hex');

    const canonicalVerdict = {
      artifactType: 'threejs-sculpt-module-review',
      version: 1,
      reviewId: 'loopback-header-check',
      comparisonSha256: sheetSha,
      action: 'continue',
      overallScore: 0.91,
      layerScores: {
        silhouetteProportion: 0.92,
        componentStructure: 0.9,
        formDetail: 0.91,
        materialSurface: 0.9,
        lightingCamera: 0.92,
      },
      summary: 'Verified single content-type header on loopback HTTP server.',
    };

    let observedContentType = null;
    let contentTypeHeaderCount = 0;

    const vlmServer = http.createServer((req, res) => {
      observedContentType = req.headers['content-type'] ?? null;
      contentTypeHeaderCount = 0;
      for (let i = 0; i < req.rawHeaders.length; i += 2) {
        if (req.rawHeaders[i].toLowerCase() === 'content-type') {
          contentTypeHeaderCount += 1;
        }
      }
      const chunks = [];
      req.on('data', (chunk) => chunks.push(chunk));
      req.on('end', () => {
        const parsedBody = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        assert.equal(parsedBody.stream, false);
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(
          JSON.stringify({
            message: { role: 'assistant', content: JSON.stringify(canonicalVerdict) },
          }),
        );
      });
    });

    await new Promise((resolve, reject) => {
      vlmServer.once('error', reject);
      vlmServer.listen(0, '127.0.0.1', resolve);
    });

    try {
      const { port } = vlmServer.address();
      const result = await runLocalVlmReview({
        presetId: 'ollama-qwen2.5vl-7b',
        comparisonSheetPath: sheetPath,
        comparisonSha256: sheetSha,
        reviewType: 'module',
        reviewId: 'loopback-header-check',
        endpointOverride: `http://127.0.0.1:${port}/api/chat`,
        repoRoot: REPO_ROOT,
      });

      assert.equal(result.ok, true, result.message);
      assert.equal(observedContentType, 'application/json');
      assert.equal(contentTypeHeaderCount, 1);
      assert.equal(result.verdict.comparisonSha256, sheetSha);
    } finally {
      vlmServer.closeAllConnections?.();
      await new Promise((resolve) => vlmServer.close(() => resolve()));
    }
  });

  it('handles >128KB rawResponse with invalid presetId without EPIPE crash in sculpt_vlm_preset and runLocalVlmReview', async (t) => {
    const scriptPath = path.join(REPO_ROOT, 'scripts', 'local_vlm_preset.py');
    if (!(await pathExists(scriptPath))) {
      t.skip('scripts/local_vlm_preset.py not present');
      return;
    }

    const largeRawResponse = JSON.stringify({
      padding: 'x'.repeat(256 * 1024),
    });
    const fakeSha = 'a'.repeat(64);
    const server = createMcpServer({ tools: createTools({ repoRoot: REPO_ROOT }) });

    // Leading-dash presetId forces immediate argparse exit before stdin is drained (real EPIPE path).
    const flagRes = await server.handleMessage({
      jsonrpc: '2.0',
      id: 40,
      method: 'tools/call',
      params: {
        name: 'sculpt_vlm_preset',
        arguments: {
          action: 'parse-verdict',
          presetId: '--invalid-preset',
          comparisonSha256: fakeSha,
          rawResponse: largeRawResponse,
        },
      },
    });
    assert.equal(flagRes.result.isError, true);
    assert.equal(flagRes.result.structuredContent.ok, false);
    assert.equal(flagRes.result.structuredContent.code, 'vlm-preset-failed');

    // Unknown presetId with >128KB rawResponse also returns structured error cleanly.
    const unknownRes = await server.handleMessage({
      jsonrpc: '2.0',
      id: 41,
      method: 'tools/call',
      params: {
        name: 'sculpt_vlm_preset',
        arguments: {
          action: 'parse-verdict',
          presetId: 'nonexistent-local-preset',
          comparisonSha256: fakeSha,
          rawResponse: largeRawResponse,
        },
      },
    });
    assert.equal(unknownRes.result.isError, true);
    assert.equal(unknownRes.result.structuredContent.ok, false);
    assert.match(unknownRes.result.structuredContent.result.error, /nonexistent-local-preset/);

    // Also exercise execPythonWithStdin EPIPE guard inside vlm-client.mjs.
    const vlmRes = await runLocalVlmReview({
      presetId: '--invalid-preset',
      backend: 'ollama',
      comparisonSha256: fakeSha,
      repoRoot: REPO_ROOT,
      buildRequestImpl: async () => buildOllamaChatRequest({
        endpoint: 'http://127.0.0.1:11434/api/chat',
        model: 'qwen2.5vl:7b',
        userPrompt: 'Review',
      }),
      fetchImpl: async () => new Response(largeRawResponse, {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
    });
    assert.equal(vlmRes.ok, false);
    assert.equal(vlmRes.code, 'local-vlm-script-failed');
  });

  it('refuses stale pre-existing passing outReportPath when sculpt_check_regression_matrix fails with invalid viewpoints', async () => {
    const outReportPath = path.join(scratchDir, 'stale-matrix-report.json');
    const stalePayload = {
      ok: true,
      staleSentinel: 'pre-existing-passing-report',
      summary: { total: 1, passing: 1 },
    };
    await writeFile(outReportPath, JSON.stringify(stalePayload), 'utf8');

    const server = createMcpServer({ tools: createTools({ repoRoot: REPO_ROOT }) });

    // Case 1: argparse failure (exit 2) leaves pre-existing passing file untouched on disk.
    const argErrRes = await server.handleMessage({
      jsonrpc: '2.0',
      id: 42,
      method: 'tools/call',
      params: {
        name: 'sculpt_check_regression_matrix',
        arguments: {
          baseSpecPath: 'examples/brick-offroad/object-sculpt-spec.json',
          manifestPath: 'examples/showcase/variants/brick/sculpt-dna-manifest.json',
          outReportPath,
          viewpoints: ['--invalid-viewpoint-flag'],
        },
      },
    });
    assert.equal(argErrRes.result.isError, true);
    assert.equal(argErrRes.result.structuredContent.ok, false);
    assert.equal(argErrRes.result.structuredContent.exitCode, 2);
    assert.equal(argErrRes.result.structuredContent.report, undefined);
    // Confirm the stale file on disk was untouched and never trusted.
    const stillOnDisk = JSON.parse(await readFile(outReportPath, 'utf8'));
    assert.equal(stillOnDisk.staleSentinel, 'pre-existing-passing-report');

    // Case 2: MatrixInputError (exit 2) with malformed viewpoint syntax also returns ok: false.
    await writeFile(outReportPath, JSON.stringify(stalePayload), 'utf8');
    const badFormatRes = await server.handleMessage({
      jsonrpc: '2.0',
      id: 43,
      method: 'tools/call',
      params: {
        name: 'sculpt_check_regression_matrix',
        arguments: {
          baseSpecPath: 'examples/brick-offroad/object-sculpt-spec.json',
          manifestPath: 'examples/showcase/variants/brick/sculpt-dna-manifest.json',
          outReportPath,
          viewpoints: ['bad-viewpoint-without-equals'],
        },
      },
    });
    assert.equal(badFormatRes.result.isError, true);
    assert.equal(badFormatRes.result.structuredContent.ok, false);
    assert.equal(badFormatRes.result.structuredContent.exitCode, 2);
    assert.equal(badFormatRes.result.structuredContent.report, undefined);
  });

  it('surfaces exact JSON error details from scripts/local_vlm_preset.py in runLocalVlmReview', async (t) => {
    const scriptPath = path.join(REPO_ROOT, 'scripts', 'local_vlm_preset.py');
    if (!(await pathExists(scriptPath))) {
      t.skip('scripts/local_vlm_preset.py not present');
      return;
    }

    const sheetPath = path.join(scratchDir, 'vlm-error-detail-sheet.png');
    await writeFile(sheetPath, MINIMAL_PNG_BUFFER);
    const actualSha = createHash('sha256').update(MINIMAL_PNG_BUFFER).digest('hex');
    const wrongSha = '0'.repeat(64);

    // 1. execPythonWithStdin path: build-request comparison_sha256 mismatch
    const hashMismatchRes = await runLocalVlmReview({
      presetId: 'ollama-qwen2.5vl-7b',
      comparisonSheetPath: sheetPath,
      comparisonSha256: wrongSha,
      reviewType: 'module',
      repoRoot: REPO_ROOT,
    });
    assert.equal(hashMismatchRes.ok, false);
    assert.equal(hashMismatchRes.code, 'local-vlm-script-failed');
    assert.match(hashMismatchRes.message, /comparison_sha256 mismatch/i);

    // 2. execFileImpl path: build-request pass review missing spec_hash
    const execFileAsync = promisify(execFileCallback);
    const missingSpecHashRes = await runLocalVlmReview({
      presetId: 'ollama-qwen2.5vl-7b',
      comparisonSheetPath: sheetPath,
      comparisonSha256: actualSha,
      reviewType: 'pass',
      passId: 'form-refinement',
      repoRoot: REPO_ROOT,
      execFileImpl: execFileAsync,
    });
    assert.equal(missingSpecHashRes.ok, false);
    assert.equal(missingSpecHashRes.code, 'local-vlm-script-failed');
    assert.match(missingSpecHashRes.message, /spec_hash/i);

    // 3. execPythonWithStdin path: parse-verdict comparisonSha256 mismatch from model response
    const parseMismatchRes = await runLocalVlmReview({
      presetId: 'ollama-qwen2.5vl-7b',
      comparisonSheetPath: sheetPath,
      comparisonSha256: actualSha,
      reviewType: 'module',
      repoRoot: REPO_ROOT,
      fetchImpl: async () => new Response(
        JSON.stringify({
          message: {
            role: 'assistant',
            content: JSON.stringify({
              artifactType: 'threejs-sculpt-module-review',
              version: 1,
              comparisonSha256: wrongSha,
              action: 'continue',
              overallScore: 0.9,
              layerScores: { silhouetteProportion: 0.9 },
            }),
          },
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      ),
    });
    assert.equal(parseMismatchRes.ok, false);
    assert.equal(parseMismatchRes.code, 'local-vlm-script-failed');
    assert.match(parseMismatchRes.message, /comparisonSha256 mismatch/i);
  });

  it('blocks in-root symlinks pointing to dotfiles (.env, .git) with HTTP 403', async () => {
    const symlinkSiteDir = path.join(scratchDir, 'symlink-dotfile-site');
    await mkdir(path.join(symlinkSiteDir, '.git'), { recursive: true });
    await writeFile(path.join(symlinkSiteDir, 'index.html'), '<h1>safe</h1>', 'utf8');
    await writeFile(path.join(symlinkSiteDir, '.env'), 'SECRET_TOKEN=do-not-leak\n', 'utf8');
    await writeFile(path.join(symlinkSiteDir, '.git', 'HEAD'), 'ref: refs/heads/main\n', 'utf8');
    await symlink('.env', path.join(symlinkSiteDir, 'sneaky-dot.txt'));
    await symlink(path.join('.git', 'HEAD'), path.join(symlinkSiteDir, 'sneaky-git.txt'));

    const staticServer = await startEphemeralStaticServer({ servedRoot: symlinkSiteDir });
    try {
      const safeResp = await fetch(`${staticServer.baseUrl}/index.html`);
      assert.equal(safeResp.status, 200);

      const dotResp = await fetch(`${staticServer.baseUrl}/sneaky-dot.txt`);
      assert.equal(dotResp.status, 403);
      assert.doesNotMatch(await dotResp.text(), /do-not-leak/);

      const gitResp = await fetch(`${staticServer.baseUrl}/sneaky-git.txt`);
      assert.equal(gitResp.status, 403);
    } finally {
      await staticServer.close();
    }
  });

  it('escapes </script> sequences in generateFactoryHarnessHtml JSON interpolations', () => {
    const payload = '</script><script>alert(1)</script>';
    const html = generateFactoryHarnessHtml({
      moduleRelativePath: 'createAsset.mjs',
      variant: payload,
      stage: '</script>',
      hasLocalThree: true,
    });

    assert.equal(html.includes('\\u003c/script>'), true);
    assert.equal(html.includes(payload), false);
    assert.equal((html.match(/<\/script>/gi) ?? []).length, 2);

    const configMatch = html.match(/const CONFIG = (.*);/);
    assert.ok(configMatch, 'Expected CONFIG assignment in generated harness HTML');
    const parsedConfig = JSON.parse(configMatch[1]);
    assert.equal(parsedConfig.options.variant, payload);
    assert.equal(parsedConfig.options.stage, '</script>');
  });
});
