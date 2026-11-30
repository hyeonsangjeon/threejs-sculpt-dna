import { spawn } from 'node:child_process';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_REPO_ROOT = path.resolve(THIS_DIR, '..', '..', '..');
export const DEFAULT_PRESETS_RELATIVE_PATH = path.join(
  'presets',
  'vlm',
  'local-vlm-presets.json',
);
export const DEFAULT_VLM_SCRIPT_RELATIVE_PATH = path.join(
  'scripts',
  'local_vlm_preset.py',
);

export const LOOPBACK_HOSTNAMES = Object.freeze(
  new Set(['127.0.0.1', 'localhost', '::1', '[::1]']),
);

function makeVlmError(code, message, extra = {}) {
  const error = new Error(message);
  error.code = code;
  Object.assign(error, extra);
  return error;
}

/**
 * Strictly validates that a VLM endpoint URL targets HTTP on loopback only.
 * Rejects remote hosts, cloud APIs, metadata endpoints, HTTPS, and credentials.
 */
export function parseLoopbackUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || rawUrl.trim().length === 0) {
    throw makeVlmError(
      'non-loopback-url',
      'Local VLM URL must be a non-empty string.',
    );
  }
  if (/[\0\r\n]/.test(rawUrl)) {
    throw makeVlmError(
      'non-loopback-url',
      'Local VLM URL must not contain control or NUL characters.',
    );
  }

  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw makeVlmError(
      'non-loopback-url',
      `Invalid local VLM URL: ${rawUrl}`,
    );
  }

  if (parsed.protocol !== 'http:') {
    throw makeVlmError(
      'non-loopback-url',
      `Rejected non-http local VLM protocol "${parsed.protocol}". Only http:// loopback endpoints are permitted.`,
    );
  }

  if (parsed.username || parsed.password) {
    throw makeVlmError(
      'non-loopback-url',
      'Rejected local VLM URL containing embedded credentials.',
    );
  }

  const normalizedHost = parsed.hostname.toLowerCase();
  if (!LOOPBACK_HOSTNAMES.has(normalizedHost)) {
    throw makeVlmError(
      'non-loopback-url',
      `Rejected non-loopback host "${parsed.hostname}". Only 127.0.0.1, localhost, and ::1 are allowed.`,
    );
  }

  return parsed;
}

async function fileExists(targetPath) {
  try {
    await access(targetPath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Dynamically reads presets/vlm/local-vlm-presets.json at call time.
 * Never required at module import time so optional presets stay decoupled.
 */
export async function loadLocalVlmPresets({
  repoRoot = DEFAULT_REPO_ROOT,
  presetsPath,
} = {}) {
  const resolvedPath = presetsPath
    ? path.resolve(presetsPath)
    : path.join(repoRoot, DEFAULT_PRESETS_RELATIVE_PATH);

  if (!(await fileExists(resolvedPath))) {
    return {
      ok: false,
      code: 'vlm-presets-not-found',
      path: resolvedPath,
      message: `Local VLM presets file not found at ${resolvedPath}.`,
    };
  }

  try {
    const raw = await readFile(resolvedPath, 'utf8');
    const parsed = JSON.parse(raw);
    return {
      ok: true,
      path: resolvedPath,
      presets: parsed,
    };
  } catch (error) {
    return {
      ok: false,
      code: 'vlm-presets-invalid',
      path: resolvedPath,
      message: error instanceof Error ? error.message : String(error),
    };
  }
}

export function findPresetInCatalog(catalog, presetId) {
  if (!catalog || !presetId) return null;
  if (Array.isArray(catalog.presets)) {
    return catalog.presets.find((item) => item?.id === presetId) ?? null;
  }
  if (catalog.presets && typeof catalog.presets === 'object') {
    return catalog.presets[presetId] ?? null;
  }
  if (Array.isArray(catalog)) {
    return catalog.find((item) => item?.id === presetId) ?? null;
  }
  return null;
}

export function buildOllamaChatRequest({
  endpoint = 'http://127.0.0.1:11434/api/chat',
  model,
  systemPrompt,
  userPrompt,
  imageBase64,
  options = { temperature: 0 },
}) {
  const url = parseLoopbackUrl(endpoint);
  const messages = [];
  if (systemPrompt) {
    messages.push({ role: 'system', content: systemPrompt });
  }
  const userMessage = { role: 'user', content: userPrompt };
  if (imageBase64) {
    userMessage.images = [imageBase64];
  }
  messages.push(userMessage);
  return {
    backend: 'ollama',
    url: url.href,
    headers: { 'content-type': 'application/json' },
    body: {
      model,
      stream: false,
      format: 'json',
      messages,
      options,
    },
  };
}

export function buildMlxChatRequest({
  endpoint = 'http://127.0.0.1:8080/v1/chat/completions',
  model,
  systemPrompt,
  userPrompt,
  imageBase64,
  imageMimeType = 'image/png',
  temperature = 0,
  maxTokens = 1024,
}) {
  const url = parseLoopbackUrl(endpoint);
  const messages = [];
  if (systemPrompt) {
    messages.push({ role: 'system', content: systemPrompt });
  }
  const content = [{ type: 'text', text: userPrompt }];
  if (imageBase64) {
    content.push({
      type: 'image_url',
      image_url: {
        url: `data:${imageMimeType};base64,${imageBase64}`,
      },
    });
  }
  messages.push({ role: 'user', content });
  return {
    backend: 'mlx',
    url: url.href,
    headers: { 'content-type': 'application/json' },
    body: {
      model,
      temperature,
      max_tokens: maxTokens,
      messages,
    },
  };
}

export function extractVerdictFromVlmResponse(rawResponse, { backend } = {}) {
  const envelope = typeof rawResponse === 'string'
    ? JSON.parse(rawResponse)
    : rawResponse;

  let textContent = null;
  if (backend === 'ollama' || envelope?.message?.content !== undefined) {
    textContent = envelope?.message?.content;
  } else if (
    backend === 'mlx'
    || Array.isArray(envelope?.choices)
  ) {
    const first = envelope?.choices?.[0]?.message?.content;
    if (typeof first === 'string') {
      textContent = first;
    } else if (Array.isArray(first)) {
      textContent = first
        .filter((part) => part?.type === 'text' && typeof part.text === 'string')
        .map((part) => part.text)
        .join('\n');
    }
  } else if (typeof envelope?.response === 'string') {
    textContent = envelope.response;
  }

  if (typeof textContent !== 'string' || textContent.trim().length === 0) {
    throw makeVlmError(
      'vlm-empty-response',
      'Local VLM response did not contain textual verdict content.',
    );
  }

  const trimmed = textContent.trim();
  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch ? fencedMatch[1].trim() : trimmed;
  return JSON.parse(candidate);
}

function normalizeReviewType(reviewType) {
  if (!reviewType) return 'module';
  const lowered = String(reviewType).trim().toLowerCase();
  if (lowered === 'pass' || lowered === 'pass-review') return 'pass';
  if (lowered === 'module' || lowered === 'module-review') return 'module';
  return lowered;
}

function extractJsonErrorDetail(stdout) {
  if (typeof stdout !== 'string' || stdout.trim().length === 0) {
    return null;
  }
  try {
    const parsed = JSON.parse(stdout);
    if (typeof parsed?.error === 'string' && parsed.error.trim().length > 0) {
      return parsed.error.trim();
    }
  } catch {
    // Ignore non-JSON stdout.
  }
  return null;
}

async function execPythonWithStdin(
  pythonBin,
  scriptArgs,
  { cwd, timeoutMs, stdinText },
) {
  return new Promise((resolve, reject) => {
    const child = spawn(pythonBin, scriptArgs, {
      cwd,
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    });
    let stdout = '';
    let stderr = '';
    let settled = false;

    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        try {
          child.kill('SIGTERM');
        } catch {
          // ignore
        }
        reject(makeVlmError('local-vlm-script-timeout', `scripts/local_vlm_preset.py timed out after ${timeoutMs}ms.`));
      }
    }, timeoutMs);

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8');
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8');
    });

    child.once('error', (error) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        reject(error);
      }
    });

    child.once('close', (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        if (code !== 0) {
          const jsonError = extractJsonErrorDetail(stdout);
          reject(
            makeVlmError(
              'local-vlm-script-failed',
              jsonError
                || stderr.trim()
                || `scripts/local_vlm_preset.py exited with code ${code}.`,
              { exitCode: code, stdout, stderr },
            ),
          );
          return;
        }
        resolve({ stdout, stderr });
      }
    });

    child.stdin.on('error', () => {});
    if (typeof stdinText === 'string') {
      child.stdin.end(stdinText, 'utf8');
    } else {
      child.stdin.end();
    }
  });
}

async function runPythonLocalVlmScript(
  args,
  {
    repoRoot = DEFAULT_REPO_ROOT,
    pythonBin = 'python3',
    timeoutMs = 60_000,
    stdinText,
    execFileImpl,
  } = {},
) {
  const scriptPath = path.join(repoRoot, DEFAULT_VLM_SCRIPT_RELATIVE_PATH);
  if (!(await fileExists(scriptPath))) {
    throw makeVlmError(
      'local-vlm-script-missing',
      `Local VLM helper script not found at ${scriptPath}.`,
    );
  }
  let stdout;
  let stderr;
  if (typeof execFileImpl === 'function' && stdinText === undefined) {
    try {
      const result = await execFileImpl(
        pythonBin,
        [scriptPath, ...args],
        {
          cwd: repoRoot,
          timeout: timeoutMs,
          maxBuffer: 16 * 1024 * 1024,
          encoding: 'utf8',
        },
      );
      stdout = result?.stdout ?? '';
      stderr = result?.stderr ?? '';
    } catch (error) {
      const errStdout = typeof error?.stdout === 'string' ? error.stdout : '';
      const errStderr = typeof error?.stderr === 'string' ? error.stderr : '';
      const exitCode = typeof error?.code === 'number' ? error.code : null;
      const jsonError = extractJsonErrorDetail(errStdout);
      const fallback = error instanceof Error ? error.message : String(error);
      throw makeVlmError(
        error?.killed ? 'local-vlm-script-timeout' : 'local-vlm-script-failed',
        jsonError
          || errStderr.trim()
          || (exitCode !== null
            ? `scripts/local_vlm_preset.py exited with code ${exitCode}.`
            : fallback),
        { exitCode, stdout: errStdout, stderr: errStderr },
      );
    }
  } else {
    ({ stdout, stderr } = await execPythonWithStdin(
      pythonBin,
      [scriptPath, ...args],
      { cwd: repoRoot, timeoutMs, stdinText },
    ));
  }

  try {
    return JSON.parse(stdout);
  } catch (error) {
    throw makeVlmError(
      'local-vlm-script-invalid-json',
      `scripts/local_vlm_preset.py returned invalid JSON: ${error instanceof Error ? error.message : String(error)}`,
      { stderr },
    );
  }
}

function resolveRequestEndpoint(builtRequest, presetCatalog, presetId, endpointOverride) {
  if (endpointOverride) {
    return endpointOverride;
  }
  if (typeof builtRequest?.url === 'string' && builtRequest.url) {
    return builtRequest.url;
  }
  if (typeof builtRequest?.endpoint === 'string' && builtRequest.endpoint) {
    return builtRequest.endpoint;
  }
  if (builtRequest?.baseUrl && builtRequest?.path) {
    return new URL(builtRequest.path, builtRequest.baseUrl).href;
  }
  const preset = findPresetInCatalog(presetCatalog, presetId);
  if (typeof preset?.endpoint === 'string' && preset.endpoint) {
    return preset.endpoint;
  }
  if (preset?.baseUrl && preset?.path) {
    return new URL(preset.path, preset.baseUrl).href;
  }
  const backend = builtRequest?.backend ?? preset?.backend;
  if (backend === 'ollama') {
    return 'http://127.0.0.1:11434/api/chat';
  }
  if (backend === 'mlx') {
    return 'http://127.0.0.1:8080/v1/chat/completions';
  }
  return null;
}

/**
 * Executes a loopback-only local VLM visual review:
 * 1. Builds the Ollama (/api/chat) or MLX (/v1/chat/completions) request payload
 *    via scripts/local_vlm_preset.py build-request (or injected buildRequestImpl).
 * 2. Validates the endpoint strictly via parseLoopbackUrl (SSRF guard).
 * 3. Sends HTTP POST via built-in fetch with AbortSignal.timeout and redirect:'error'.
 * 4. Parses & validates the verdict via scripts/local_vlm_preset.py parse-verdict
 *    (or injected parseVerdictImpl).
 */
export async function runLocalVlmReview({
  presetId,
  backend,
  comparisonSheetPath,
  comparisonSha256,
  reviewType = 'module',
  passId,
  specHash,
  reviewId,
  features,
  endpointOverride,
  timeoutMs = 120_000,
  repoRoot = DEFAULT_REPO_ROOT,
  presetsPath,
  pythonBin = 'python3',
  fetchImpl = globalThis.fetch,
  execFileImpl,
  buildRequestImpl,
  parseVerdictImpl,
} = {}) {
  try {
    if (endpointOverride) {
      parseLoopbackUrl(endpointOverride);
    }

    const normalizedReviewType = normalizeReviewType(reviewType);
    const catalogResult = await loadLocalVlmPresets({ repoRoot, presetsPath });
    const catalog = catalogResult.ok ? catalogResult.presets : null;

    let builtRequest;
    if (typeof buildRequestImpl === 'function') {
      builtRequest = await buildRequestImpl({
        presetId,
        backend,
        comparisonSheetPath,
        comparisonSha256,
        reviewType: normalizedReviewType,
        passId,
        specHash,
        reviewId,
        features,
        catalog,
      });
    } else {
      if (!presetId) {
        throw makeVlmError('invalid-argument', 'presetId is required for local VLM review.');
      }
      if (!comparisonSheetPath) {
        throw makeVlmError('invalid-argument', 'comparisonSheetPath is required for local VLM review.');
      }
      const buildArgs = [
        'build-request',
        String(presetId),
        '--sheet',
        path.isAbsolute(comparisonSheetPath)
          ? path.resolve(comparisonSheetPath)
          : path.resolve(repoRoot, comparisonSheetPath),
      ];
      if (comparisonSha256) buildArgs.push('--comparison-sha256', String(comparisonSha256));
      if (normalizedReviewType) buildArgs.push('--review-type', normalizedReviewType);
      if (passId) buildArgs.push('--pass-id', String(passId));
      if (specHash) buildArgs.push('--spec-hash', String(specHash));
      if (reviewId) buildArgs.push('--review-id', String(reviewId));
      if (Array.isArray(features) && features.length > 0) {
        buildArgs.push('--features', features.map((item) => String(item)).join(','));
      } else if (typeof features === 'string' && features.trim().length > 0) {
        buildArgs.push('--features', features.trim());
      }
      if (endpointOverride) buildArgs.push('--endpoint', String(endpointOverride));
      if (presetsPath) buildArgs.push('--registry', path.resolve(presetsPath));
      buildArgs.push('--json');
      builtRequest = await runPythonLocalVlmScript(buildArgs, {
        repoRoot,
        pythonBin,
        timeoutMs: Math.min(timeoutMs, 60_000),
        execFileImpl,
      });
    }

    const rawEndpoint = resolveRequestEndpoint(
      builtRequest,
      catalog,
      presetId,
      endpointOverride,
    );
    const validatedUrl = parseLoopbackUrl(rawEndpoint);
    const resolvedBackend = builtRequest?.backend
      ?? backend
      ?? (validatedUrl.pathname.includes('/api/chat') ? 'ollama' : 'mlx');
    const resolvedSha256 = builtRequest?.comparisonSha256 ?? comparisonSha256;
    const requestBody = builtRequest?.body
      ?? builtRequest?.payload
      ?? builtRequest?.request
      ?? builtRequest;
    const headerMap = new Headers();
    if (builtRequest?.headers && typeof builtRequest.headers === 'object') {
      const entries = builtRequest.headers instanceof Headers
        ? builtRequest.headers.entries()
        : Object.entries(builtRequest.headers);
      for (const [key, value] of entries) {
        if (value !== undefined && value !== null) {
          headerMap.set(key, String(value));
        }
      }
    }
    if (!headerMap.has('content-type')) {
      headerMap.set('content-type', 'application/json');
    }
    const headers = Object.fromEntries(headerMap.entries());

    const response = await fetchImpl(validatedUrl.href, {
      method: 'POST',
      headers,
      body: JSON.stringify(requestBody),
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    });

    const rawResponseText = await response.text();
    if (!response.ok) {
      return {
        ok: false,
        code: 'vlm-http-error',
        status: response.status,
        endpoint: validatedUrl.href,
        backend: resolvedBackend,
        presetId: presetId ?? null,
        message: `Local VLM endpoint returned HTTP ${response.status}.`,
        responsePreview: rawResponseText.slice(0, 1024),
      };
    }

    let parsedVerdict;
    if (typeof parseVerdictImpl === 'function') {
      parsedVerdict = await parseVerdictImpl({
        rawResponse: rawResponseText,
        backend: resolvedBackend,
        presetId,
        comparisonSha256: resolvedSha256,
        reviewType: normalizedReviewType,
        passId,
        specHash,
        reviewId,
      });
    } else {
      const parseArgs = [
        'parse-verdict',
        String(presetId),
        '--response',
        '-',
        '--comparison-sha256',
        String(resolvedSha256),
      ];
      if (normalizedReviewType) parseArgs.push('--review-type', normalizedReviewType);
      if (passId) parseArgs.push('--pass-id', String(passId));
      if (specHash) parseArgs.push('--spec-hash', String(specHash));
      if (reviewId) parseArgs.push('--review-id', String(reviewId));
      if (presetsPath) parseArgs.push('--registry', path.resolve(presetsPath));
      parseArgs.push('--json');
      parsedVerdict = await runPythonLocalVlmScript(parseArgs, {
        repoRoot,
        pythonBin,
        timeoutMs: Math.min(timeoutMs, 60_000),
        stdinText: rawResponseText,
      });
    }

    return {
      ok: parsedVerdict?.ok !== false,
      endpoint: validatedUrl.href,
      backend: resolvedBackend,
      presetId: presetId ?? null,
      comparisonSha256: resolvedSha256 ?? null,
      verdict: parsedVerdict,
    };
  } catch (error) {
    return {
      ok: false,
      code: error?.code || 'local-vlm-error',
      presetId: presetId ?? null,
      message: error instanceof Error ? error.message : String(error),
    };
  }
}
