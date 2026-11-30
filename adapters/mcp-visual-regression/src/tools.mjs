import { execFile as execFileCallback, spawn } from 'node:child_process';
import { access, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

import { renderPreview } from './headless-renderer.mjs';
import { runLocalVlmReview } from './vlm-client.mjs';

const execFileAsync = promisify(execFileCallback);

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
export const DEFAULT_REPO_ROOT = path.resolve(THIS_DIR, '..', '..', '..');

export const TOOL_NAMES = Object.freeze([
  'sculpt_probe_reference',
  'sculpt_render_preview',
  'sculpt_compare_visual',
  'sculpt_check_regression_matrix',
  'sculpt_run_proof',
  'sculpt_vlm_preset',
]);

const ALLOWED_VLM_ACTIONS = Object.freeze([
  'list',
  'show',
  'validate',
  'build-request',
  'parse-verdict',
]);

function makeToolError(tool, code, message, extra = {}) {
  return {
    ok: false,
    tool,
    code,
    message,
    ...extra,
  };
}

function assertSafeString(value, fieldName, { required = false } = {}) {
  if (value === undefined || value === null) {
    if (required) {
      throw Object.assign(new Error(`Missing required parameter "${fieldName}".`), {
        code: 'invalid-argument',
      });
    }
    return undefined;
  }
  if (typeof value !== 'string') {
    throw Object.assign(new Error(`Parameter "${fieldName}" must be a string.`), {
      code: 'invalid-argument',
    });
  }
  if (value.includes('\0')) {
    throw Object.assign(
      new Error(`Parameter "${fieldName}" contains an invalid NUL byte.`),
      { code: 'unsafe-path' },
    );
  }
  const trimmed = value.trim();
  if (required && trimmed.length === 0) {
    throw Object.assign(new Error(`Parameter "${fieldName}" must not be empty.`), {
      code: 'invalid-argument',
    });
  }
  return value;
}

function resolveSafePath(rawPath, fieldName, { repoRoot, required = false } = {}) {
  const checked = assertSafeString(rawPath, fieldName, { required });
  if (checked === undefined) return undefined;
  return path.isAbsolute(checked)
    ? path.resolve(checked)
    : path.resolve(repoRoot, checked);
}

async function fileExists(targetPath) {
  try {
    await access(targetPath);
    return true;
  } catch {
    return false;
  }
}

async function runPythonScript(
  scriptRelativePath,
  args,
  {
    repoRoot = DEFAULT_REPO_ROOT,
    pythonBin = 'python3',
    timeoutMs = 120_000,
    stdinText,
    execFileImpl = execFileAsync,
  } = {},
) {
  const scriptPath = path.join(repoRoot, scriptRelativePath);
  if (!(await fileExists(scriptPath))) {
    return {
      ok: false,
      missingScript: true,
      exitCode: null,
      stdout: '',
      stderr: `Script not found: ${scriptPath}`,
      scriptPath,
    };
  }

  if (typeof stdinText === 'string') {
    return new Promise((resolve) => {
      const child = spawn(pythonBin, [scriptPath, ...args], {
        cwd: repoRoot,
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
          resolve({
            ok: false,
            exitCode: null,
            killed: true,
            stdout,
            stderr: stderr || `Script timed out after ${timeoutMs}ms.`,
            scriptPath,
          });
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
          resolve({
            ok: false,
            exitCode: null,
            stdout,
            stderr: error instanceof Error ? error.message : String(error),
            scriptPath,
          });
        }
      });
      child.once('close', (code, signal) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve({
            ok: code === 0,
            exitCode: typeof code === 'number' ? code : null,
            signal: signal ?? null,
            stdout,
            stderr,
            scriptPath,
          });
        }
      });
      child.stdin.on('error', () => {});
      child.stdin.end(stdinText, 'utf8');
    });
  }

  try {
    const { stdout, stderr } = await execFileImpl(
      pythonBin,
      [scriptPath, ...args],
      {
        cwd: repoRoot,
        timeout: timeoutMs,
        maxBuffer: 16 * 1024 * 1024,
        encoding: 'utf8',
      },
    );
    return {
      ok: true,
      exitCode: 0,
      stdout: stdout ?? '',
      stderr: stderr ?? '',
      scriptPath,
    };
  } catch (error) {
    return {
      ok: false,
      exitCode: typeof error?.code === 'number' ? error.code : null,
      signal: error?.signal ?? null,
      killed: Boolean(error?.killed),
      stdout: typeof error?.stdout === 'string' ? error.stdout : '',
      stderr: typeof error?.stderr === 'string'
        ? error.stderr
        : (error instanceof Error ? error.message : String(error)),
      scriptPath,
    };
  }
}

function tryParseJson(text) {
  if (typeof text !== 'string' || text.trim().length === 0) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export function createTools({
  repoRoot = DEFAULT_REPO_ROOT,
  pythonBin = 'python3',
  execFileImpl = execFileAsync,
  browserDriver,
  chromeBin,
  chromeCandidates,
  threeDir,
  fetchImpl,
  buildRequestImpl,
  parseVerdictImpl,
  vlmReviewImpl = runLocalVlmReview,
} = {}) {
  const tools = [
    {
      name: 'sculpt_probe_reference',
      description:
        'Probe technical metadata (format, dimensions, aspect ratio, suitability warnings) of a reference image using scripts/probe_reference_image.py.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['imagePath'],
        properties: {
          imagePath: {
            type: 'string',
            description: 'Absolute or repository-relative path to the reference image.',
          },
        },
      },
      handler: async (args = {}) => {
        try {
          const imagePath = resolveSafePath(args.imagePath, 'imagePath', {
            repoRoot,
            required: true,
          });
          const run = await runPythonScript(
            path.join('scripts', 'probe_reference_image.py'),
            [imagePath],
            { repoRoot, pythonBin, execFileImpl, timeoutMs: 30_000 },
          );
          const parsed = tryParseJson(run.stdout);
          if (!run.ok || !parsed) {
            return makeToolError(
              'sculpt_probe_reference',
              'probe-failed',
              run.stderr.trim() || 'Failed to probe reference image.',
              { exitCode: run.exitCode },
            );
          }
          return {
            ok: true,
            tool: 'sculpt_probe_reference',
            probe: parsed,
          };
        } catch (error) {
          return makeToolError(
            'sculpt_probe_reference',
            error?.code || 'invalid-argument',
            error instanceof Error ? error.message : String(error),
          );
        }
      },
    },
    {
      name: 'sculpt_render_preview',
      description:
        'Render a deterministic headless Chrome WebGL screenshot from either a static HTML directory (html-dir) or a procedural Three.js factory ES module (factory-module) over an isolated loopback HTTP server.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['targetPath', 'outPath'],
        properties: {
          targetPath: {
            type: 'string',
            description: 'Directory/HTML file (html-dir) or procedural factory ES module/dir (factory-module).',
          },
          targetType: {
            type: 'string',
            enum: ['html-dir', 'factory-module'],
            default: 'html-dir',
            description: 'Render an existing HTML directory or wrap a procedural Three.js factory ES module.',
          },
          outPath: {
            type: 'string',
            description: 'Destination path for the captured PNG screenshot.',
          },
          viewport: {
            type: 'object',
            properties: {
              width: { type: 'integer', minimum: 64, maximum: 4096 },
              height: { type: 'integer', minimum: 64, maximum: 4096 },
              deviceScaleFactor: { type: 'number', minimum: 1, maximum: 3 },
            },
          },
          queryParams: {
            type: 'object',
            description: 'Optional URL query parameters appended when navigating in html-dir mode.',
          },
          readyGlobal: {
            type: 'string',
            description: 'Optional window global readiness boolean (e.g. __BRICK_READY__, __REPOLIS_READY__).',
          },
          camera: {
            type: 'object',
            properties: {
              azimuthDeg: { type: 'number' },
              elevationDeg: { type: 'number' },
              distance: { type: 'number' },
              fov: { type: 'number' },
            },
          },
          seed: {
            type: 'number',
            description: 'Deterministic seed passed to a factory-module export.',
          },
          variant: {
            oneOf: [{ type: 'string' }, { type: 'integer' }],
            description: 'Variant ID or index passed to a factory-module export.',
          },
          stage: {
            type: 'string',
            description: 'Optional pass stage (blockout, form-refinement, full, etc.) for factory-module.',
          },
          timeoutMs: {
            type: 'integer',
            minimum: 1000,
            maximum: 300000,
            default: 30000,
          },
        },
      },
      handler: async (args = {}) => {
        try {
          const targetPath = assertSafeString(args.targetPath, 'targetPath', { required: true });
          const outPath = assertSafeString(args.outPath, 'outPath', { required: true });
          const targetType = assertSafeString(args.targetType ?? 'html-dir', 'targetType', { required: true });
          const readyGlobal = assertSafeString(args.readyGlobal, 'readyGlobal');
          const stage = assertSafeString(args.stage, 'stage');

          const result = await renderPreview({
            targetPath,
            targetType,
            outPath,
            viewport: args.viewport,
            queryParams: args.queryParams,
            readyGlobal,
            camera: args.camera,
            seed: args.seed,
            variant: args.variant,
            stage,
            timeoutMs: args.timeoutMs,
            repoRoot,
            browserDriver,
            chromeBin,
            chromeCandidates,
            threeDir,
          });
          return {
            tool: 'sculpt_render_preview',
            ...result,
          };
        } catch (error) {
          return makeToolError(
            'sculpt_render_preview',
            error?.code || 'render-failed',
            error instanceof Error ? error.message : String(error),
          );
        }
      },
    },
    {
      name: 'sculpt_compare_visual',
      description:
        'Build a hash-bound side-by-side reference vs render comparison sheet with silhouette and appearance diagnostics using scripts/make_visual_comparison_sheet.py, and optionally evaluate it with a loopback-only local VLM preset.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['referencePath', 'renderPath', 'outSheetPath'],
        properties: {
          referencePath: {
            type: 'string',
            description: 'Path to the reference image.',
          },
          renderPath: {
            type: 'string',
            description: 'Path to the rendered screenshot.',
          },
          outSheetPath: {
            type: 'string',
            description: 'Destination path for the generated side-by-side comparison PNG sheet.',
          },
          includeDiagnostics: {
            type: 'boolean',
            default: true,
            description: 'Include silhouette and foreground appearance veto-only diagnostics.',
          },
          diagnosticsDir: {
            type: 'string',
            description: 'Optional directory to write red/cyan silhouette overlay PNGs.',
          },
          panelWidth: { type: 'integer', minimum: 128, maximum: 2048 },
          panelHeight: { type: 'integer', minimum: 128, maximum: 2048 },
          gutter: { type: 'integer', minimum: 6, maximum: 256 },
          vlmPreset: {
            type: 'string',
            description: 'Optional local VLM preset ID (Ollama or Apple Silicon MLX).',
          },
          runLocalVlm: {
            type: 'boolean',
            default: false,
            description: 'When true alongside vlmPreset, invokes the loopback-only local VLM client.',
          },
          reviewId: { type: 'string' },
          reviewType: { type: 'string' },
          passId: { type: 'string' },
          specHash: { type: 'string' },
          features: {
            type: 'array',
            items: { type: 'string' },
          },
        },
      },
      handler: async (args = {}) => {
        try {
          const referencePath = resolveSafePath(args.referencePath, 'referencePath', {
            repoRoot,
            required: true,
          });
          const renderPath = resolveSafePath(args.renderPath, 'renderPath', {
            repoRoot,
            required: true,
          });
          const outSheetPath = resolveSafePath(args.outSheetPath, 'outSheetPath', {
            repoRoot,
            required: true,
          });
          const diagnosticsDir = resolveSafePath(args.diagnosticsDir, 'diagnosticsDir', {
            repoRoot,
          });
          const includeDiagnostics = args.includeDiagnostics !== false;
          const vlmPreset = assertSafeString(args.vlmPreset, 'vlmPreset');
          const reviewId = assertSafeString(args.reviewId, 'reviewId');
          const reviewType = assertSafeString(args.reviewType, 'reviewType');
          const passId = assertSafeString(args.passId, 'passId');
          const specHash = assertSafeString(args.specHash, 'specHash');

          const cliArgs = [
            '--reference',
            referencePath,
            '--render',
            renderPath,
            '--out',
            outSheetPath,
          ];
          if (diagnosticsDir) {
            cliArgs.push('--diagnostics-dir', diagnosticsDir);
          }
          if (Number.isInteger(args.panelWidth)) {
            cliArgs.push('--panel-width', String(args.panelWidth));
          }
          if (Number.isInteger(args.panelHeight)) {
            cliArgs.push('--panel-height', String(args.panelHeight));
          }
          if (Number.isInteger(args.gutter)) {
            cliArgs.push('--gutter', String(args.gutter));
          }
          cliArgs.push('--json');

          const run = await runPythonScript(
            path.join('scripts', 'make_visual_comparison_sheet.py'),
            cliArgs,
            { repoRoot, pythonBin, execFileImpl, timeoutMs: 120_000 },
          );
          const parsed = tryParseJson(run.stdout);
          if (!run.ok || !parsed) {
            return makeToolError(
              'sculpt_compare_visual',
              'comparison-sheet-failed',
              run.stderr.trim() || 'Failed to generate visual comparison sheet.',
              { exitCode: run.exitCode },
            );
          }

          const primaryView = Array.isArray(parsed.views) ? parsed.views[0] : null;
          const response = {
            ok: true,
            tool: 'sculpt_compare_visual',
            comparisonImage: parsed.comparisonImage,
            comparisonSha256: parsed.comparisonSha256,
            manifestSha256: parsed.manifestSha256,
            referenceSha256: primaryView?.referenceSha256 ?? null,
            renderSha256: primaryView?.renderSha256 ?? null,
            comparisonDimensions: parsed.comparisonDimensions ?? null,
            diagnosticOverlay: primaryView?.diagnosticOverlay ?? null,
            note: parsed.note ?? null,
          };
          if (includeDiagnostics) {
            response.fitDiagnostics = primaryView?.fitDiagnostics ?? null;
          }

          if (args.runLocalVlm === true && vlmPreset) {
            const vlmResult = await vlmReviewImpl({
              presetId: vlmPreset,
              comparisonSheetPath: parsed.comparisonImage,
              comparisonSha256: parsed.comparisonSha256,
              reviewId,
              reviewType,
              passId,
              specHash,
              features: Array.isArray(args.features) ? args.features : undefined,
              repoRoot,
              pythonBin,
              execFileImpl,
              ...(fetchImpl ? { fetchImpl } : {}),
              ...(buildRequestImpl ? { buildRequestImpl } : {}),
              ...(parseVerdictImpl ? { parseVerdictImpl } : {}),
            });
            response.localVlm = vlmResult;
            if (!vlmResult.ok) {
              response.ok = false;
              response.code = vlmResult.code || 'local-vlm-failed';
              response.message = vlmResult.message || 'Local VLM review failed.';
            }
          }

          return response;
        } catch (error) {
          return makeToolError(
            'sculpt_compare_visual',
            error?.code || 'invalid-argument',
            error instanceof Error ? error.message : String(error),
          );
        }
      },
    },
    {
      name: 'sculpt_check_regression_matrix',
      description:
        'Verify a Sculpt DNA variant family visual regression matrix across base + curated variants using scripts/visual_regression_matrix.py.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['baseSpecPath', 'manifestPath'],
        properties: {
          baseSpecPath: {
            type: 'string',
            description: 'Path to the base ObjectSculptSpec JSON.',
          },
          manifestPath: {
            type: 'string',
            description: 'Path to the curated Sculpt DNA manifest JSON.',
          },
          outReportPath: {
            type: 'string',
            description: 'Optional destination path to write the deterministic JSON report (--out).',
          },
          viewpoints: {
            type: 'array',
            items: { type: 'string' },
            description: 'Optional CLI-defined viewpoints in VIEWPOINT_ID=PASS_ID form.',
          },
          renderTemplate: { type: 'string' },
          comparisonTemplate: { type: 'string' },
          featureIds: {
            type: 'array',
            items: { type: 'string' },
          },
        },
      },
      handler: async (args = {}) => {
        try {
          const baseSpecPath = resolveSafePath(args.baseSpecPath, 'baseSpecPath', {
            repoRoot,
            required: true,
          });
          const manifestPath = resolveSafePath(args.manifestPath, 'manifestPath', {
            repoRoot,
            required: true,
          });
          const outReportPath = resolveSafePath(args.outReportPath, 'outReportPath', {
            repoRoot,
          });
          const renderTemplate = assertSafeString(args.renderTemplate, 'renderTemplate');
          const comparisonTemplate = assertSafeString(args.comparisonTemplate, 'comparisonTemplate');

          const cliArgs = [baseSpecPath, manifestPath];
          if (Array.isArray(args.viewpoints)) {
            for (const entry of args.viewpoints) {
              const checked = assertSafeString(entry, 'viewpoints[]', { required: true });
              cliArgs.push('--viewpoint', checked);
            }
          }
          if (renderTemplate) {
            cliArgs.push('--render-template', renderTemplate);
          }
          if (comparisonTemplate) {
            cliArgs.push('--comparison-template', comparisonTemplate);
          }
          if (Array.isArray(args.featureIds)) {
            for (const featureId of args.featureIds) {
              const checked = assertSafeString(featureId, 'featureIds[]', { required: true });
              cliArgs.push('--feature-id', checked);
            }
          }
          if (outReportPath) {
            cliArgs.push('--out', outReportPath);
          }

          const run = await runPythonScript(
            path.join('scripts', 'visual_regression_matrix.py'),
            cliArgs,
            { repoRoot, pythonBin, execFileImpl, timeoutMs: 120_000 },
          );

          if (outReportPath && (run.killed || (run.exitCode !== 0 && run.exitCode !== 1))) {
            return makeToolError(
              'sculpt_check_regression_matrix',
              'matrix-check-failed',
              run.stderr.trim()
                || `visual_regression_matrix.py failed with exit code ${run.exitCode}.`,
              { exitCode: run.exitCode, outReportPath },
            );
          }

          let report = null;
          if (outReportPath) {
            if (await fileExists(outReportPath)) {
              report = tryParseJson(await readFile(outReportPath, 'utf8'));
            }
          } else if (!run.killed) {
            report = tryParseJson(run.stdout);
          }

          if (!report) {
            return makeToolError(
              'sculpt_check_regression_matrix',
              'matrix-check-failed',
              run.stderr.trim() || 'visual_regression_matrix.py did not emit a JSON report.',
              { exitCode: run.exitCode, ...(outReportPath ? { outReportPath } : {}) },
            );
          }

          return {
            ok: run.ok && Boolean(report.ok),
            tool: 'sculpt_check_regression_matrix',
            exitCode: run.exitCode,
            outReportPath: outReportPath ?? null,
            report,
          };
        } catch (error) {
          return makeToolError(
            'sculpt_check_regression_matrix',
            error?.code || 'invalid-argument',
            error instanceof Error ? error.message : String(error),
          );
        }
      },
    },
    {
      name: 'sculpt_run_proof',
      description:
        'Run either the full offline repository proof suite (scripts/prove.py --json) or single-spec validation (scripts/validate_sculpt_spec.py <specPath> [--strict-quality] --json).',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          mode: {
            type: 'string',
            enum: ['full-proof', 'validate-spec'],
            description: 'Proof mode: "full-proof" runs scripts/prove.py; "validate-spec" validates one ObjectSculptSpec.',
          },
          specPath: {
            type: 'string',
            description: 'Path to ObjectSculptSpec JSON (required when mode is "validate-spec").',
          },
          strictQuality: {
            type: 'boolean',
            default: false,
            description: 'Treat quality warnings as errors in validate-spec mode.',
          },
          forPass: {
            type: 'string',
            description: 'Optional --for-pass target pass in validate-spec mode.',
          },
        },
      },
      handler: async (args = {}) => {
        try {
          const mode = assertSafeString(
            args.mode ?? (args.specPath ? 'validate-spec' : 'full-proof'),
            'mode',
            { required: true },
          );

          if (mode !== 'full-proof' && mode !== 'validate-spec') {
            return makeToolError(
              'sculpt_run_proof',
              'invalid-mode',
              `Unsupported mode "${mode}". Expected "full-proof" or "validate-spec".`,
            );
          }

          if (mode === 'full-proof') {
            const run = await runPythonScript(
              path.join('scripts', 'prove.py'),
              ['--json'],
              { repoRoot, pythonBin, execFileImpl, timeoutMs: 300_000 },
            );
            const parsed = tryParseJson(run.stdout);
            if (!parsed) {
              return makeToolError(
                'sculpt_run_proof',
                'proof-failed',
                run.stderr.trim() || 'scripts/prove.py did not return valid JSON.',
                { mode, exitCode: run.exitCode },
              );
            }
            return {
              ok: Boolean(parsed.ok),
              tool: 'sculpt_run_proof',
              mode,
              exitCode: run.exitCode,
              result: parsed,
            };
          }

          const specPath = resolveSafePath(args.specPath, 'specPath', {
            repoRoot,
            required: true,
          });
          const forPass = assertSafeString(args.forPass, 'forPass');
          const cliArgs = [specPath];
          if (args.strictQuality === true) {
            cliArgs.push('--strict-quality');
          }
          if (forPass) {
            cliArgs.push('--for-pass', forPass);
          }
          cliArgs.push('--json');

          const run = await runPythonScript(
            path.join('scripts', 'validate_sculpt_spec.py'),
            cliArgs,
            { repoRoot, pythonBin, execFileImpl, timeoutMs: 60_000 },
          );
          const parsed = tryParseJson(run.stdout);
          if (!parsed) {
            return makeToolError(
              'sculpt_run_proof',
              'validation-failed',
              run.stderr.trim() || 'scripts/validate_sculpt_spec.py did not return valid JSON.',
              { mode, exitCode: run.exitCode },
            );
          }
          return {
            ok: Boolean(parsed.ok),
            tool: 'sculpt_run_proof',
            mode,
            exitCode: run.exitCode,
            result: parsed,
          };
        } catch (error) {
          return makeToolError(
            'sculpt_run_proof',
            error?.code || 'invalid-argument',
            error instanceof Error ? error.message : String(error),
          );
        }
      },
    },
    {
      name: 'sculpt_vlm_preset',
      description:
        'List, inspect, or validate local Ollama / Apple Silicon MLX VLM presets, build structured visual review requests, or parse raw local VLM verdicts via scripts/local_vlm_preset.py.',
      inputSchema: {
        type: 'object',
        additionalProperties: false,
        required: ['action'],
        properties: {
          action: {
            type: 'string',
            enum: ['list', 'show', 'validate', 'build-request', 'parse-verdict'],
            description: 'Subcommand forwarded to scripts/local_vlm_preset.py.',
          },
          presetId: { type: 'string' },
          backend: { type: 'string', enum: ['ollama', 'mlx'] },
          comparisonSheetPath: { type: 'string' },
          comparisonSha256: { type: 'string' },
          rawResponse: { type: 'string' },
          reviewType: { type: 'string' },
          passId: { type: 'string' },
          specHash: { type: 'string' },
          reviewId: { type: 'string' },
          features: {
            oneOf: [
              { type: 'string' },
              { type: 'array', items: { type: 'string' } },
            ],
          },
        },
      },
      handler: async (args = {}) => {
        try {
          const action = assertSafeString(args.action, 'action', { required: true });
          if (!ALLOWED_VLM_ACTIONS.includes(action)) {
            return makeToolError(
              'sculpt_vlm_preset',
              'invalid-action',
              `Unsupported action "${action}". Expected one of: ${ALLOWED_VLM_ACTIONS.join(', ')}.`,
            );
          }

          const presetId = assertSafeString(args.presetId, 'presetId');
          const backend = assertSafeString(args.backend, 'backend');
          const comparisonSheetPath = resolveSafePath(
            args.comparisonSheetPath,
            'comparisonSheetPath',
            { repoRoot },
          );
          const comparisonSha256 = assertSafeString(args.comparisonSha256, 'comparisonSha256');
          const rawResponse = assertSafeString(args.rawResponse, 'rawResponse');
          const rawReviewType = assertSafeString(args.reviewType, 'reviewType');
          const reviewType = rawReviewType === 'pass-review'
            ? 'pass'
            : rawReviewType === 'module-review'
              ? 'module'
              : rawReviewType;
          const passId = assertSafeString(args.passId, 'passId');
          const specHash = assertSafeString(args.specHash, 'specHash');
          const reviewId = assertSafeString(args.reviewId, 'reviewId');

          const cliArgs = [action];
          let stdinText;

          if (action === 'list') {
            if (backend) cliArgs.push('--backend', backend);
          } else if (action === 'show') {
            if (!presetId) {
              return makeToolError(
                'sculpt_vlm_preset',
                'invalid-argument',
                'presetId is required for action "show".',
              );
            }
            cliArgs.push(presetId);
          } else if (action === 'build-request') {
            if (!presetId) {
              return makeToolError(
                'sculpt_vlm_preset',
                'invalid-argument',
                'presetId is required for action "build-request".',
              );
            }
            if (!comparisonSheetPath) {
              return makeToolError(
                'sculpt_vlm_preset',
                'invalid-argument',
                'comparisonSheetPath is required for action "build-request".',
              );
            }
            cliArgs.push(presetId, '--sheet', comparisonSheetPath);
            if (comparisonSha256) cliArgs.push('--comparison-sha256', comparisonSha256);
            if (reviewType) cliArgs.push('--review-type', reviewType);
            if (passId) cliArgs.push('--pass-id', passId);
            if (specHash) cliArgs.push('--spec-hash', specHash);
            if (reviewId) cliArgs.push('--review-id', reviewId);
            if (Array.isArray(args.features) && args.features.length > 0) {
              const items = args.features.map((f) => assertSafeString(f, 'features[]', { required: true }));
              cliArgs.push('--features', items.join(','));
            } else if (typeof args.features === 'string' && args.features.trim().length > 0) {
              cliArgs.push('--features', assertSafeString(args.features, 'features', { required: true }));
            }
          } else if (action === 'parse-verdict') {
            if (!presetId) {
              return makeToolError(
                'sculpt_vlm_preset',
                'invalid-argument',
                'presetId is required for action "parse-verdict".',
              );
            }
            if (!rawResponse) {
              return makeToolError(
                'sculpt_vlm_preset',
                'invalid-argument',
                'rawResponse is required for action "parse-verdict".',
              );
            }
            if (!comparisonSha256) {
              return makeToolError(
                'sculpt_vlm_preset',
                'invalid-argument',
                'comparisonSha256 is required for action "parse-verdict".',
              );
            }
            cliArgs.push(presetId, '--response', '-', '--comparison-sha256', comparisonSha256);
            if (reviewType) cliArgs.push('--review-type', reviewType);
            if (passId) cliArgs.push('--pass-id', passId);
            if (specHash) cliArgs.push('--spec-hash', specHash);
            if (reviewId) cliArgs.push('--review-id', reviewId);
            stdinText = rawResponse;
          }

          cliArgs.push('--json');

          const run = await runPythonScript(
            path.join('scripts', 'local_vlm_preset.py'),
            cliArgs,
            { repoRoot, pythonBin, execFileImpl, stdinText, timeoutMs: 60_000 },
          );

          if (run.missingScript) {
            return makeToolError(
              'sculpt_vlm_preset',
              'local-vlm-script-missing',
              'scripts/local_vlm_preset.py is not installed in this checkout.',
              { action },
            );
          }

          const parsed = tryParseJson(run.stdout);
          if (!parsed) {
            return makeToolError(
              'sculpt_vlm_preset',
              'vlm-preset-failed',
              run.stderr.trim() || 'scripts/local_vlm_preset.py did not return valid JSON.',
              { action, exitCode: run.exitCode },
            );
          }

          return {
            ok: run.ok && parsed.ok !== false,
            tool: 'sculpt_vlm_preset',
            action,
            exitCode: run.exitCode,
            result: parsed,
          };
        } catch (error) {
          return makeToolError(
            'sculpt_vlm_preset',
            error?.code || 'invalid-argument',
            error instanceof Error ? error.message : String(error),
          );
        }
      },
    },
  ];

  return tools;
}

export function getToolMap(options = {}) {
  return new Map(createTools(options).map((tool) => [tool.name, tool]));
}
