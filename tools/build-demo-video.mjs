#!/usr/bin/env node
/**
 * Build the 20.0-second 1280x720 split-screen demo video (H.264/yuv420p/+faststart)
 * and the 1200x675 metadata-free 4-panel workflow storyboard poster PNG for
 * threejs-sculpt-dna.
 *
 * Runtime requirements: Node.js 22+ (ESM, zero npm dependencies) + local ffmpeg & ffprobe.
 *
 * Usage:
 *   node tools/build-demo-video.mjs
 *   node tools/build-demo-video.mjs --video-only --out dist/demo.mp4
 *   node tools/build-demo-video.mjs --poster-only --poster-out assets/sculpt-dna-workflow-preview.png
 *   node tools/build-demo-video.mjs --json
 */

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

const DEFAULT_VIDEO_OUT = path.join(REPO_ROOT, 'dist', 'threejs-sculpt-dna-demo-20s.mp4');
const DEFAULT_POSTER_OUT = path.join(REPO_ROOT, 'assets', 'sculpt-dna-workflow-preview.png');

const VIDEO_W = 1280;
const VIDEO_H = 720;
const VIDEO_FPS = 30;
const MAX_VIDEO_BYTES = 4 * 1024 * 1024; // 4 MiB ceiling

const POSTER_W = 1200;
const POSTER_H = 675;
const MAX_POSTER_BYTES = 400_000; // < 400 KB README budget

const ASSETS = {
  repolisRef: path.join(REPO_ROOT, 'assets', 'repolis-tree-reference.jpeg'),
  repolisDna: path.join(REPO_ROOT, 'assets', 'repolis-tree-sculpt-dna-result.png'),
  repolisGif: path.join(REPO_ROOT, 'assets', 'repolis-tree-hero.gif'),
  repolisPng: path.join(REPO_ROOT, 'assets', 'repolis-tree-hero.png'),
  brickGif: path.join(REPO_ROOT, 'assets', 'brick-offroad-hero.gif'),
  brickPng: path.join(REPO_ROOT, 'assets', 'brick-offroad-hero.png'),
  seoulGif: path.join(REPO_ROOT, 'assets', 'seoul-palace-hero.gif'),
  seoulPng: path.join(REPO_ROOT, 'assets', 'seoul-palace-hero.png'),
};

function printHelp() {
  console.log(`Usage: node tools/build-demo-video.mjs [options]

Options:
  --video-only          Build only the 20s 1280x720 MP4 demo video
  --poster-only         Build only the 1200x675 4-panel workflow poster PNG
  --out <path>          Output path for MP4 (default: dist/threejs-sculpt-dna-demo-20s.mp4)
  --poster-out <path>   Output path for PNG (default: assets/sculpt-dna-workflow-preview.png)
  --json                Print machine-readable JSON build report to stdout
  -h, --help            Show this help message
`);
}

function parseArgs(argv) {
  const options = {
    videoOnly: false,
    posterOnly: false,
    videoOut: DEFAULT_VIDEO_OUT,
    posterOut: DEFAULT_POSTER_OUT,
    json: false,
    help: false,
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--video-only') {
      options.videoOnly = true;
    } else if (arg === '--poster-only') {
      options.posterOnly = true;
    } else if (arg === '--json') {
      options.json = true;
    } else if (arg === '-h' || arg === '--help') {
      options.help = true;
    } else if (arg === '--out') {
      const value = argv[++i];
      if (!value) throw new Error('--out requires a file path');
      options.videoOut = path.resolve(process.cwd(), value);
    } else if (arg === '--poster-out') {
      const value = argv[++i];
      if (!value) throw new Error('--poster-out requires a file path');
      options.posterOut = path.resolve(process.cwd(), value);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }

  if (options.videoOnly && options.posterOnly) {
    throw new Error('Cannot pass both --video-only and --poster-only');
  }
  return options;
}

function resolveBinary(name, fallbacks) {
  const probe = spawnSync(name, ['-version'], { encoding: 'utf8' });
  if (probe.status === 0) return name;
  for (const candidate of fallbacks) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(`Required binary "${name}" not found in PATH or standard locations.`);
}

function resolveFont(candidates, label) {
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error(`Could not locate a readable ${label} font on this system.`);
}

function resolveFonts() {
  const menloPath = '/System/Library/Fonts/Menlo.ttc';
  const hasMenlo = fs.existsSync(menloPath);
  return {
    sansBold: {
      file: resolveFont(
        [
          '/System/Library/Fonts/Supplemental/Arial Bold.ttf',
          '/System/Library/Fonts/Supplemental/Trebuchet MS Bold.ttf',
          '/System/Library/Fonts/Helvetica.ttc',
          '/System/Library/Fonts/SFNS.ttf',
          '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
          '/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf',
          'C:/Windows/Fonts/arialbd.ttf',
        ],
        'sans-serif bold',
      ),
    },
    sansRegular: {
      file: resolveFont(
        [
          '/System/Library/Fonts/Supplemental/Arial.ttf',
          '/System/Library/Fonts/Helvetica.ttc',
          '/System/Library/Fonts/SFNS.ttf',
          '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
          '/usr/share/fonts/truetype/liberation/LiberationSans-Regular.ttf',
          'C:/Windows/Fonts/arial.ttf',
        ],
        'sans-serif regular',
      ),
    },
    mono: {
      file: resolveFont(
        [
          menloPath,
          '/System/Library/Fonts/SFNSMono.ttf',
          '/System/Library/Fonts/Supplemental/Courier New.ttf',
          '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf',
          '/usr/share/fonts/truetype/liberation/LiberationMono-Regular.ttf',
          'C:/Windows/Fonts/consola.ttf',
        ],
        'monospace regular',
      ),
    },
    monoBold: hasMenlo
      ? { family: 'Menlo Bold', file: menloPath }
      : {
          file: resolveFont(
            [
              '/System/Library/Fonts/SFNSMono.ttf',
              '/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf',
              '/usr/share/fonts/truetype/liberation/LiberationMono-Bold.ttf',
              '/System/Library/Fonts/Supplemental/Courier New Bold.ttf',
              'C:/Windows/Fonts/consolab.ttf',
            ],
            'monospace bold',
          ),
        },
  };
}

function escapeFilterValue(value) {
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'");
}

function runCommand(bin, args, contextLabel) {
  const result = spawnSync(bin, args, { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024 });
  if (result.error) {
    throw new Error(`${contextLabel} failed to start (${bin}): ${result.error.message}`);
  }
  if (result.status !== 0) {
    const tail = (result.stderr || result.stdout || '').trim().split('\n').slice(-20).join('\n');
    throw new Error(`${contextLabel} exited with code ${result.status}:\n${tail}`);
  }
  return result;
}

function ffprobeJson(ffprobeBin, targetPath) {
  const res = runCommand(
    ffprobeBin,
    ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', targetPath],
    `ffprobe ${path.basename(targetPath)}`,
  );
  return JSON.parse(res.stdout);
}

/**
 * Strip ancillary metadata chunks (tEXt, zTXt, iTXt, eXIf, tIME, pHYs, etc.)
 * from a PNG file while keeping critical rendering chunks intact.
 */
function stripPngMetadata(pngPath) {
  const input = fs.readFileSync(pngPath);
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  if (input.length < 8 || !input.subarray(0, 8).equals(sig)) {
    throw new Error(`Not a valid PNG signature: ${pngPath}`);
  }
  const keepTypes = new Set(['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND']);
  const chunks = [sig];
  let offset = 8;
  while (offset + 12 <= input.length) {
    const length = input.readUInt32BE(offset);
    const type = input.subarray(offset + 4, offset + 8).toString('ascii');
    const chunkEnd = offset + 12 + length;
    if (chunkEnd > input.length) {
      throw new Error(`Truncated PNG chunk "${type}" in ${pngPath}`);
    }
    if (keepTypes.has(type)) {
      chunks.push(input.subarray(offset, chunkEnd));
    }
    offset = chunkEnd;
    if (type === 'IEND') break;
  }
  fs.writeFileSync(pngPath, Buffer.concat(chunks));
}

function createTextWriter(workDir) {
  let seq = 0;
  return {
    drawText({
      text,
      font,
      size,
      color,
      x,
      y,
      lineSpacing = 6,
      enable = null,
      alpha = null,
    }) {
      seq += 1;
      const txtFile = path.join(workDir, `txt_${String(seq).padStart(3, '0')}.txt`);
      fs.writeFileSync(txtFile, text, 'utf8');
      const fontSpec = font.family
        ? `font='${escapeFilterValue(font.family)}'`
        : `fontfile='${escapeFilterValue(font.file)}'`;
      const parts = [
        fontSpec,
        `textfile='${escapeFilterValue(txtFile)}'`,
        'expansion=none',
        `fontsize=${size}`,
        `fontcolor=${color}`,
        `x=${x}`,
        `y=${y}`,
        `line_spacing=${lineSpacing}`,
      ];
      if (enable) parts.push(`enable='${enable}'`);
      if (alpha) parts.push(`alpha='${alpha}'`);
      return `drawtext=${parts.join(':')}`;
    },
  };
}

function rectFill(x, y, w, h, color) {
  return `drawbox=x=${x}:y=${y}:w=${w}:h=${h}:color=${color}:t=fill`;
}

function rectBorder(x, y, w, h, color, thickness = 1) {
  return `drawbox=x=${x}:y=${y}:w=${w}:h=${h}:color=${color}:t=${thickness}`;
}

function pill({ tw, font, text, x, y, w, h, bg, border, fg, size = 12, textOffsetX = 12, textOffsetY = null }) {
  const ty = textOffsetY ?? Math.round(y + (h - size) / 2);
  return [
    rectFill(x, y, w, h, bg),
    rectBorder(x, y, w, h, border, 1),
    tw.drawText({ text, font, size, color: fg, x: x + textOffsetX, y: ty }),
  ];
}

/**
 * Generate a smooth dark-navy studio gradient backdrop matching docs/manual/social-preview.html
 * with subtle cyan (upper-right) and amber (lower-left) ambient glows.
 */
function buildStudioBackdrop(ffmpegBin, outPath, width, height) {
  const geqExpr = [
    `r='clip(7 + 5*(1-X/W) + 18*exp(-((X-0.30*W)*(X-0.30*W)+(Y-0.78*H)*(Y-0.78*H))/(0.14*W*W)) + 4*exp(-((X-0.76*W)*(X-0.76*W)+(Y-0.22*H)*(Y-0.22*H))/(0.18*W*W)), 0, 255)'`,
    `g='clip(18 + 8*(1-Y/H) + 12*exp(-((X-0.30*W)*(X-0.30*W)+(Y-0.78*H)*(Y-0.78*H))/(0.14*W*W)) + 24*exp(-((X-0.76*W)*(X-0.76*W)+(Y-0.22*H)*(Y-0.22*H))/(0.18*W*W)), 0, 255)'`,
    `b='clip(30 + 10*(1-Y/H) + 4*exp(-((X-0.30*W)*(X-0.30*W)+(Y-0.78*H)*(Y-0.78*H))/(0.14*W*W)) + 30*exp(-((X-0.76*W)*(X-0.76*W)+(Y-0.22*H)*(Y-0.22*H))/(0.18*W*W)), 0, 255)'`,
  ].join(':');

  runCommand(
    ffmpegBin,
    [
      '-y',
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      `color=c=0x06121d:s=${width}x${height}:d=0.04,format=rgb24,geq=${geqExpr}`,
      '-frames:v',
      '1',
      outPath,
    ],
    `generate studio backdrop ${width}x${height}`,
  );
}

/**
 * Shared top bar, split-panel studio shells, and bottom 4-act timeline footer
 * for each 1280x720 act clip.
 */
function buildVideoChromeFilters({
  tw,
  fonts,
  actIndex, // 1..4
  actPillLabel,
  leftTitle,
  leftTag,
  leftDotColor,
  leftCaption,
  rightTitle,
}) {
  const filters = [
    // Top bar
    rectFill(0, 0, VIDEO_W, 56, '0x07131e@0.96'),
    rectFill(0, 55, VIDEO_W, 1, '0x1d3b4f'),
    // Brand mark
    rectFill(28, 13, 30, 30, '0x49dce7'),
    rectFill(34, 19, 18, 18, '0xffd06b'),
    rectFill(39, 24, 8, 8, '0x07131e'),
    tw.drawText({
      text: 'threejs-sculpt-dna',
      font: fonts.sansBold,
      size: 21,
      color: '0xf5f7f8',
      x: 70,
      y: 17,
    }),
    ...pill({
      tw,
      font: fonts.monoBold,
      text: 'v0.7.0',
      x: 274,
      y: 15,
      w: 72,
      h: 26,
      bg: '0x0c2836',
      border: '0x49dce7@0.75',
      fg: '0x70e4e9',
      size: 13,
      textOffsetX: 12,
    }),
    tw.drawText({
      text: 'Editable Procedural Three.js + R3F  |  0 Imported Meshes',
      font: fonts.sansRegular,
      size: 14,
      color: '0x8ea9b5',
      x: 364,
      y: 21,
    }),
    ...pill({
      tw,
      font: fonts.monoBold,
      text: actPillLabel,
      x: 1004,
      y: 14,
      w: 248,
      h: 28,
      bg: '0x0d2332',
      border: actIndex === 3 || actIndex === 4 ? '0xffd06b@0.80' : '0x49dce7@0.80',
      fg: actIndex === 3 || actIndex === 4 ? '0xffd06b' : '0x70e4e9',
      size: 12,
      textOffsetX: 14,
    }),

    // Left visual card shell (x=28, y=70, w=628, h=572)
    rectFill(28, 70, 628, 572, '0x081521@0.96'),
    rectBorder(28, 70, 628, 572, '0x214157', 1),
    rectFill(29, 71, 626, 34, '0x0d1f2f'),
    rectFill(29, 105, 626, 1, '0x1b374b'),
    rectFill(44, 83, 10, 10, leftDotColor),
    tw.drawText({
      text: leftTitle,
      font: fonts.mono,
      size: 13,
      color: '0xd2e5ec',
      x: 62,
      y: 81,
    }),
    tw.drawText({
      text: leftTag,
      font: fonts.mono,
      size: 12,
      color: '0x7a9aa8',
      x: 470,
      y: 82,
    }),
    // Inner dark viewport matte (x=40, y=116, w=604, h=484)
    rectFill(40, 116, 604, 484, '0x03080e'),
    rectBorder(40, 116, 604, 484, '0x152c3d', 1),
    // Left footer caption bar
    rectFill(29, 606, 626, 35, '0x0b1a27'),
    rectFill(29, 606, 626, 1, '0x173142'),
    tw.drawText({
      text: leftCaption,
      font: fonts.mono,
      size: 13,
      color: '0x9fc0cc',
      x: 44,
      y: 617,
    }),

    // Right terminal/code card shell (x=676, y=70, w=576, h=572)
    rectFill(676, 70, 576, 572, '0x07131d@0.97'),
    rectBorder(676, 70, 576, 572, '0x23445b', 1),
    rectFill(677, 71, 574, 34, '0x0d1f2e'),
    rectFill(677, 105, 574, 1, '0x1b374b'),
    rectFill(694, 84, 9, 9, '0xf26d6d@0.85'),
    rectFill(711, 84, 9, 9, '0xffd06b@0.85'),
    rectFill(728, 84, 9, 9, '0x49dce7@0.85'),
    tw.drawText({
      text: rightTitle,
      font: fonts.mono,
      size: 13,
      color: '0x99b9c7',
      x: 750,
      y: 81,
    }),
  ];

  // Bottom 4-act timeline bar (x=28, y=658..704)
  // Proportional segment widths matching 4s / 5s / 6s / 5s => 240 / 300 / 360 / 300 (+ 3*8px gaps = 1224px)
  const segments = [
    { idx: 1, x: 28, w: 240, label: '01  Reference In   0-4s' },
    { idx: 2, x: 276, w: 300, label: '02  Visual MCP + VLM   4-9s' },
    { idx: 3, x: 584, w: 360, label: '03  Rotating 3D + Code Diff   9-15s' },
    { idx: 4, x: 952, w: 300, label: '04  Repolis + Proof Lab   15-20s' },
  ];

  // Subtle progress rail background (animated bar overlaid in final master pass)
  filters.push(rectFill(28, 656, 1224, 5, '0x142a3a'));

  for (const seg of segments) {
    const active = seg.idx === actIndex;
    const completed = seg.idx < actIndex;
    filters.push(
      rectFill(seg.x, 667, seg.w, 36, active ? '0x0f2a3c' : completed ? '0x0a1c29' : '0x07131d'),
      rectBorder(
        seg.x,
        667,
        seg.w,
        36,
        active ? '0x49dce7' : completed ? '0x255166' : '0x172d3d',
        active ? 2 : 1,
      ),
      tw.drawText({
        text: seg.label,
        font: active ? fonts.monoBold : fonts.mono,
        size: 12,
        color: active ? '0xf5f7f8' : completed ? '0x7fb4c4' : '0x5c7b8a',
        x: seg.x + 14,
        y: 679,
      }),
    );
  }

  return filters;
}

function buildAct1Clip(ffmpegBin, workDir, backdropPath, fonts, outPath) {
  const duration = 4.3;
  const tw = createTextWriter(workDir);

  const chrome = buildVideoChromeFilters({
    tw,
    fonts,
    actIndex: 1,
    actPillLabel: 'ACT 01 / 04 · REFERENCE IN',
    leftTitle: 'repolis-tree-reference.jpeg',
    leftTag: '1024x559 · INPUT',
    leftDotColor: '0x49dce7',
    leftCaption: 'Single reference image -> editable Three.js + R3F factory',
    rightTitle: 'terminal · cross-agent install',
  });

  const rightContent = [
    tw.drawText({
      text: 'STEP 01  ·  REFERENCE IN',
      font: fonts.monoBold,
      size: 13,
      color: '0x49dce7',
      x: 702,
      y: 126,
    }),
    tw.drawText({
      text: 'One Image. Any Coding Agent.',
      font: fonts.sansBold,
      size: 29,
      color: '0xf5f7f8',
      x: 702,
      y: 150,
    }),
    tw.drawText({
      text: 'Same SKILL.md + stdio MCP workflow across agent CLIs.',
      font: fonts.sansRegular,
      size: 15,
      color: '0x9ab5c1',
      x: 702,
      y: 190,
    }),

    // Terminal install card
    rectFill(702, 224, 524, 152, '0x040b12'),
    rectBorder(702, 224, 524, 152, '0x1d3b4e', 1),
    tw.drawText({
      text: '# Cross-agent install (Copilot / Claude / Codex)',
      font: fonts.mono,
      size: 13,
      color: '0x628596',
      x: 718,
      y: 242,
    }),
    tw.drawText({
      text: '$ copilot plugin install hyeonsangjeon/threejs-sculpt-dna',
      font: fonts.mono,
      size: 12,
      color: '0x70e4e9',
      x: 718,
      y: 270,
    }),
    tw.drawText({
      text: '$ claude plugin marketplace add hyeonsangjeon/threejs-sculpt-dna',
      font: fonts.mono,
      size: 12,
      color: '0xf0f6f8',
      x: 718,
      y: 300,
    }),
    tw.drawText({
      text: '$ codex   # .codex-plugin + .mcp.json auto-wired',
      font: fonts.mono,
      size: 12,
      color: '0xffd06b',
      x: 718,
      y: 330,
    }),

    // 1-line prompt callout box
    rectFill(702, 396, 524, 146, '0x0b1c2a'),
    rectBorder(702, 396, 524, 146, '0x32758a', 1),
    rectFill(702, 396, 5, 146, '0x49dce7'),
    tw.drawText({
      text: '1-LINE PROMPT',
      font: fonts.monoBold,
      size: 12,
      color: '0x49dce7',
      x: 722,
      y: 412,
    }),
    tw.drawText({
      text: '"Rebuild this reference as editable\n procedural Three.js + R3F code.\n 0 imported meshes."',
      font: fonts.monoBold,
      size: 18,
      color: '0xffffff',
      x: 722,
      y: 440,
      lineSpacing: 11,
      enable: 'gte(t,0.35)',
    }),

    // Bottom agent badges
    ...pill({
      tw,
      font: fonts.monoBold,
      text: 'Claude Code',
      x: 702,
      y: 564,
      w: 118,
      h: 34,
      bg: '0x0d2433',
      border: '0x2d5b73',
      fg: '0xd8edf2',
      size: 12,
      textOffsetX: 16,
    }),
    ...pill({
      tw,
      font: fonts.monoBold,
      text: 'Codex',
      x: 830,
      y: 564,
      w: 84,
      h: 34,
      bg: '0x0d2433',
      border: '0x2d5b73',
      fg: '0xd8edf2',
      size: 12,
      textOffsetX: 20,
    }),
    ...pill({
      tw,
      font: fonts.monoBold,
      text: 'Copilot CLI',
      x: 924,
      y: 564,
      w: 118,
      h: 34,
      bg: '0x0d2433',
      border: '0x2d5b73',
      fg: '0xd8edf2',
      size: 12,
      textOffsetX: 16,
    }),
    ...pill({
      tw,
      font: fonts.monoBold,
      text: 'SKILL + MCP',
      x: 1052,
      y: 564,
      w: 118,
      h: 34,
      bg: '0x142b24',
      border: '0x3ca37c',
      fg: '0x69f0b8',
      size: 12,
      textOffsetX: 16,
    }),
  ];

  // Left media lower info strip inside the 604x484 matte (below 604x330 reference image)
  const leftMediaInfo = [
    rectFill(56, 502, 572, 80, '0x091622'),
    rectBorder(56, 502, 572, 80, '0x1c3a4f', 1),
    rectFill(56, 502, 4, 80, '0xffd06b'),
    tw.drawText({
      text: 'IDENTITY CONTRACT EXTRACTED FROM 1 IMAGE',
      font: fonts.monoBold,
      size: 12,
      color: '0xffd06b',
      x: 74,
      y: 516,
    }),
    tw.drawText({
      text: 'Monumental Y-trunk · gold energy veins · amber/cyan foliage\nAction-ready pivots, sockets & colliders · 0 downloaded GLBs',
      font: fonts.sansRegular,
      size: 13,
      color: '0xc5d8e0',
      x: 74,
      y: 538,
      lineSpacing: 6,
    }),
  ];

  const filterGraph = [
    `[0:v]loop=loop=-1:size=1:start=0,trim=duration=${duration},setpts=PTS-STARTPTS,fps=${VIDEO_FPS},format=rgba[bg]`,
    // Subtle crisp zoom-in on the reference image inside 580x352 frame
    `[1:v]scale=1208:660:flags=lanczos,zoompan=z='min(1.06,1+0.00045*on)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${Math.round(duration * VIDEO_FPS)}:s=580x352:fps=${VIDEO_FPS},format=rgba[ref]`,
    `[bg]${chrome.join(',')}[chrome]`,
    `[chrome][ref]overlay=x=52:y=132:shortest=1[with_ref]`,
    `[with_ref]${rectBorder(52, 132, 580, 352, '0x2d5870', 1)},${leftMediaInfo.join(',')},${rightContent.join(',')},scale=out_range=tv:out_color_matrix=bt709,format=yuv420p[outv]`,
  ].join(';\n');

  runCommand(
    ffmpegBin,
    [
      '-y',
      '-v',
      'error',
      '-i',
      backdropPath,
      '-i',
      ASSETS.repolisRef,
      '-filter_complex',
      filterGraph,
      '-map',
      '[outv]',
      '-t',
      String(duration),
      '-r',
      String(VIDEO_FPS),
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '18',
      '-pix_fmt',
      'yuv420p',
      '-color_range',
      'tv',
      '-colorspace',
      'bt709',
      '-color_primaries',
      'bt709',
      '-color_trc',
      'bt709',
      outPath,
    ],
    'render Act 1 clip',
  );
}

function buildAct2Clip(ffmpegBin, workDir, backdropPath, fonts, outPath) {
  const duration = 5.3;
  const tw = createTextWriter(workDir);

  const chrome = buildVideoChromeFilters({
    tw,
    fonts,
    actIndex: 2,
    actPillLabel: 'ACT 02 / 04 · VISUAL MCP',
    leftTitle: 'repolis-tree-sculpt-dna-result.png',
    leftTag: 'COVERAGE CURATOR',
    leftDotColor: '0x4ee89e',
    leftCaption: '24 constraint-safe candidates -> 3 curated Sculpt DNA variants',
    rightTitle: 'mcp · headless visual regression',
  });

  // 3 mini telemetry cards under the 16:9 variant sheet in left matte
  const leftCards = [
    rectFill(52, 502, 184, 80, '0x091724'),
    rectBorder(52, 502, 184, 80, '0x1e3f54', 1),
    tw.drawText({ text: 'CANDIDATE POOL', font: fonts.mono, size: 11, color: '0x7ca2b2', x: 66, y: 516 }),
    tw.drawText({ text: '24 -> 3 DNA', font: fonts.sansBold, size: 20, color: '0x70e4e9', x: 66, y: 538 }),
    tw.drawText({ text: 'greedy max-min', font: fonts.mono, size: 11, color: '0x99b6c2', x: 66, y: 564 }),

    rectFill(250, 502, 184, 80, '0x091724'),
    rectBorder(250, 502, 184, 80, '0x1e3f54', 1),
    tw.drawText({ text: 'LOCAL VLM GATE', font: fonts.mono, size: 11, color: '0x7ca2b2', x: 264, y: 516 }),
    tw.drawText({ text: 'Ollama / MLX', font: fonts.sansBold, size: 20, color: '0xffd06b', x: 264, y: 538 }),
    tw.drawText({ text: 'zero cloud lock-in', font: fonts.mono, size: 11, color: '0x99b6c2', x: 264, y: 564 }),

    rectFill(448, 502, 184, 80, '0x0a1e1c'),
    rectBorder(448, 502, 184, 80, '0x2d7863', 1),
    tw.drawText({ text: 'OFFLINE PROOF', font: fonts.mono, size: 11, color: '0x7fc9ad', x: 462, y: 516 }),
    tw.drawText({ text: '6 / 6 PASS', font: fonts.sansBold, size: 20, color: '0x4ee89e', x: 462, y: 538 }),
    tw.drawText({ text: 'SHA-256 bound', font: fonts.mono, size: 11, color: '0x9dd8c0', x: 462, y: 564 }),
  ];

  const rightContent = [
    tw.drawText({
      text: 'STEP 02  ·  STDIO MCP + LOCAL VLM',
      font: fonts.monoBold,
      size: 13,
      color: '0x49dce7',
      x: 702,
      y: 126,
    }),
    tw.drawText({
      text: 'Self-Checking Visual Loop',
      font: fonts.sansBold,
      size: 29,
      color: '0xf5f7f8',
      x: 702,
      y: 150,
    }),
    tw.drawText({
      text: 'Zero-dep stdio MCP renders, compares, and gates passes.',
      font: fonts.sansRegular,
      size: 15,
      color: '0x9ab5c1',
      x: 702,
      y: 190,
    }),

    // Live terminal window
    rectFill(702, 224, 524, 318, '0x040b12'),
    rectBorder(702, 224, 524, 318, '0x1d3b4e', 1),

    // Step lines revealed progressively for natural live-terminal motion
    tw.drawText({
      text: '$ node adapters/mcp-visual-regression/bin/server.mjs',
      font: fonts.mono,
      size: 13,
      color: '0x7193a3',
      x: 718,
      y: 242,
    }),
    tw.drawText({
      text: '> sculpt_render_preview --views front,3q,side',
      font: fonts.monoBold,
      size: 14,
      color: '0x70e4e9',
      x: 718,
      y: 274,
      enable: 'gte(t,0.35)',
    }),
    tw.drawText({
      text: '  captured 3 headless WebGL views  (310ms)',
      font: fonts.mono,
      size: 13,
      color: '0xcbe0e8',
      x: 718,
      y: 298,
      enable: 'gte(t,0.65)',
    }),
    tw.drawText({
      text: '> sculpt_compare_visual --vlm ollama/mlx-local',
      font: fonts.monoBold,
      size: 14,
      color: '0xffd06b',
      x: 718,
      y: 334,
      enable: 'gte(t,1.25)',
    }),
    tw.drawText({
      text: '  silhouette 0.94 · PBR bark ok · joints locked',
      font: fonts.mono,
      size: 13,
      color: '0xcbe0e8',
      x: 718,
      y: 358,
      enable: 'gte(t,1.60)',
    }),
    tw.drawText({
      text: '> sculpt_check_regression_matrix',
      font: fonts.monoBold,
      size: 14,
      color: '0x70e4e9',
      x: 718,
      y: 394,
      enable: 'gte(t,2.20)',
    }),
    tw.drawText({
      text: '  golden-canopy · solar-archive · aurora-index',
      font: fonts.mono,
      size: 13,
      color: '0xcbe0e8',
      x: 718,
      y: 418,
      enable: 'gte(t,2.55)',
    }),
    // Highlighted green Proof PASS row
    rectFill(714, 456, 500, 68, '0x0a251d'),
    rectBorder(714, 456, 500, 68, '0x2d8a67', 1),
    tw.drawText({
      text: '$ python3 scripts/prove.py',
      font: fonts.mono,
      size: 13,
      color: '0x99d9be',
      x: 728,
      y: 470,
      enable: 'gte(t,3.15)',
    }),
    tw.drawText({
      text: 'PROOF PASS: 6/6 offline gates passed',
      font: fonts.monoBold,
      size: 16,
      color: '0x4ee89e',
      x: 728,
      y: 494,
      enable: 'gte(t,3.45)',
    }),

    // Bottom badges
    ...pill({
      tw,
      font: fonts.monoBold,
      text: 'Zero-Dep MCP',
      x: 702,
      y: 564,
      w: 132,
      h: 34,
      bg: '0x0d2433',
      border: '0x3b7b94',
      fg: '0x70e4e9',
      size: 12,
      textOffsetX: 18,
    }),
    ...pill({
      tw,
      font: fonts.monoBold,
      text: 'Ollama + MLX VLM',
      x: 846,
      y: 564,
      w: 158,
      h: 34,
      bg: '0x241f0d',
      border: '0x8f7432',
      fg: '0xffd06b',
      size: 12,
      textOffsetX: 16,
    }),
    ...pill({
      tw,
      font: fonts.monoBold,
      text: '6/6 Proof PASS',
      x: 1016,
      y: 564,
      w: 146,
      h: 34,
      bg: '0x0c2920',
      border: '0x3ca37c',
      fg: '0x4ee89e',
      size: 12,
      textOffsetX: 18,
    }),
  ];

  const filterGraph = [
    `[0:v]loop=loop=-1:size=1:start=0,trim=duration=${duration},setpts=PTS-STARTPTS,fps=${VIDEO_FPS},format=rgba[bg]`,
    `[1:v]loop=loop=-1:size=1:start=0,trim=duration=${duration},setpts=PTS-STARTPTS,fps=${VIDEO_FPS},scale=580:326:flags=lanczos,format=rgba[dna]`,
    `[bg]${chrome.join(',')}[chrome]`,
    `[chrome][dna]overlay=x=52:y=148:shortest=1[with_dna]`,
    `[with_dna]${rectBorder(52, 148, 580, 326, '0x295066', 1)},${leftCards.join(',')},${rightContent.join(',')},scale=out_range=tv:out_color_matrix=bt709,format=yuv420p[outv]`,
  ].join(';\n');

  runCommand(
    ffmpegBin,
    [
      '-y',
      '-v',
      'error',
      '-i',
      backdropPath,
      '-i',
      ASSETS.repolisDna,
      '-filter_complex',
      filterGraph,
      '-map',
      '[outv]',
      '-t',
      String(duration),
      '-r',
      String(VIDEO_FPS),
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '18',
      '-pix_fmt',
      'yuv420p',
      '-color_range',
      'tv',
      '-colorspace',
      'bt709',
      '-color_primaries',
      'bt709',
      '-color_trc',
      'bt709',
      outPath,
    ],
    'render Act 2 clip',
  );
}

function buildAct3Clip(ffmpegBin, workDir, backdropPath, fonts, outPath) {
  const duration = 6.3;
  const repolisSeg = 3.85;
  const xfadeDur = 0.25;
  const brickSeg = Number((duration - repolisSeg + xfadeDur).toFixed(2)); // 2.70s
  const xfadeOffset = Number((repolisSeg - xfadeDur).toFixed(2)); // 3.60s

  const tw = createTextWriter(workDir);

  const chrome = buildVideoChromeFilters({
    tw,
    fonts,
    actIndex: 3,
    actPillLabel: 'ACT 03 / 04 · 3D + DIFF',
    leftTitle: 'rotating-3d-flagship · live loop',
    leftTag: 'WEBGL · 0 MESHES',
    leftDotColor: '0xffd06b',
    leftCaption: 'Repolis Tree -> Brick Offroad · plain Three.js + R3F runtime',
    rightTitle: 'createRepolisHero.js · Sculpt DNA diff',
  });

  // Dynamic sub-label badge overlaid on top-left of the rotating 3D viewport
  const viewportBadges = [
    rectFill(66, 152, 232, 26, '0x07131e@0.88'),
    `drawbox=x=66:y=152:w=232:h=26:color=0xffd06b@0.85:t=1:enable='lt(t,${xfadeOffset})'`,
    `drawbox=x=66:y=152:w=232:h=26:color=0x49dce7@0.85:t=1:enable='gte(t,${xfadeOffset})'`,
    tw.drawText({
      text: 'REPOLIS TREE · 360° ORBIT',
      font: fonts.monoBold,
      size: 12,
      color: '0xffd06b',
      x: 78,
      y: 159,
      enable: `lt(t,${xfadeOffset})`,
    }),
    tw.drawText({
      text: 'BRICK OFFROAD · R3F LIVE',
      font: fonts.monoBold,
      size: 12,
      color: '0x70e4e9',
      x: 78,
      y: 159,
      enable: `gte(t,${xfadeOffset})`,
    }),
  ];

  // Bottom 3 spec cards in left viewport (3rd card dynamically switches with active flagship)
  const leftCards = [
    rectFill(52, 502, 184, 80, '0x091724'),
    rectBorder(52, 502, 184, 80, '0x2d687d', 1),
    tw.drawText({ text: 'IMPORTED MESHES', font: fonts.mono, size: 11, color: '0x7ca2b2', x: 66, y: 516 }),
    tw.drawText({ text: '0 GLB / OBJ', font: fonts.sansBold, size: 20, color: '0x70e4e9', x: 66, y: 538 }),
    tw.drawText({ text: '100% pure code', font: fonts.mono, size: 11, color: '0x99b6c2', x: 66, y: 564 }),

    rectFill(250, 502, 184, 80, '0x091724'),
    rectBorder(250, 502, 184, 80, '0x6e5a28', 1),
    tw.drawText({ text: 'GENERATION TIME', font: fonts.mono, size: 11, color: '0xb5a67f', x: 264, y: 516 }),
    tw.drawText({ text: '~100 ms', font: fonts.sansBold, size: 20, color: '0xffd06b', x: 264, y: 538 }),
    tw.drawText({ text: 'deterministic seed', font: fonts.mono, size: 11, color: '0x99b6c2', x: 264, y: 564 }),

    rectFill(448, 502, 184, 80, '0x091724'),
    rectBorder(448, 502, 184, 80, '0x1e3f54', 1),
    tw.drawText({ text: 'COMPLEXITY', font: fonts.mono, size: 11, color: '0x7ca2b2', x: 462, y: 516, enable: `lt(t,${xfadeOffset})` }),
    tw.drawText({ text: '2,600 Leaves', font: fonts.sansBold, size: 20, color: '0xf5f7f8', x: 462, y: 538, enable: `lt(t,${xfadeOffset})` }),
    tw.drawText({ text: '17,761 branch verts', font: fonts.mono, size: 11, color: '0x99b6c2', x: 462, y: 564, enable: `lt(t,${xfadeOffset})` }),
    tw.drawText({ text: 'ACTION-READY', font: fonts.mono, size: 11, color: '0x7ca2b2', x: 462, y: 516, enable: `gte(t,${xfadeOffset})` }),
    tw.drawText({ text: '4 / 4 Matrix', font: fonts.sansBold, size: 20, color: '0x4ee89e', x: 462, y: 538, enable: `gte(t,${xfadeOffset})` }),
    tw.drawText({ text: 'articulated pivots', font: fonts.mono, size: 11, color: '0x99b6c2', x: 462, y: 564, enable: `gte(t,${xfadeOffset})` }),
  ];

  const rightContent = [
    tw.drawText({
      text: 'STEP 03  ·  EDITABLE PROCEDURAL CODE',
      font: fonts.monoBold,
      size: 13,
      color: '0xffd06b',
      x: 702,
      y: 126,
    }),
    tw.drawText({
      text: 'Readable, Diffable 3D DNA',
      font: fonts.sansBold,
      size: 29,
      color: '0xf5f7f8',
      x: 702,
      y: 150,
    }),
    tw.drawText({
      text: 'Edit semantic parameters in code — never opaque meshes.',
      font: fonts.sansRegular,
      size: 15,
      color: '0x9ab5c1',
      x: 702,
      y: 190,
    }),

    // Syntax-tinted code diff editor card
    rectFill(702, 224, 524, 318, '0x040b12'),
    rectBorder(702, 224, 524, 318, '0x1d3b4e', 1),

    // Diff highlight strips
    rectFill(703, 286, 522, 24, '0x33141c'),
    rectFill(703, 312, 522, 24, '0x0d2e24'),
    rectFill(703, 338, 522, 24, '0x0d2e24'),

    tw.drawText({
      text: '// examples/repolis-hero/.../createRepolisHero.js',
      font: fonts.mono,
      size: 13,
      color: '0x628596',
      x: 718,
      y: 238,
    }),
    tw.drawText({
      text: 'export const REPOLIS_DNA = {',
      font: fonts.monoBold,
      size: 14,
      color: '0x70e4e9',
      x: 718,
      y: 264,
    }),
    tw.drawText({
      text: '-  foliageDensity: 1.00,  cyanRatio: 0.16,',
      font: fonts.mono,
      size: 14,
      color: '0xff92a5',
      x: 718,
      y: 291,
    }),
    tw.drawText({
      text: '+  foliageDensity: 1.16,  cyanRatio: 0.34,',
      font: fonts.monoBold,
      size: 14,
      color: '0x66f2b4',
      x: 718,
      y: 317,
    }),
    tw.drawText({
      text: "+  amber: '#F5BD54',      cyan: '#35E8FF',",
      font: fonts.monoBold,
      size: 14,
      color: '0x66f2b4',
      x: 718,
      y: 343,
    }),
    tw.drawText({
      text: '   importedMeshes: 0,     // Catmull-Rom sweeps',
      font: fonts.mono,
      size: 14,
      color: '0xd8e8ee',
      x: 718,
      y: 369,
    }),
    tw.drawText({
      text: '};',
      font: fonts.monoBold,
      size: 14,
      color: '0x70e4e9',
      x: 718,
      y: 393,
    }),
    // Separator
    rectFill(718, 418, 492, 1, '0x183142'),
    tw.drawText({
      text: '// Optional React Three Fiber runtime adapter',
      font: fonts.mono,
      size: 13,
      color: '0x628596',
      x: 718,
      y: 428,
    }),
    tw.drawText({
      text: '<SculptDNAAsset\n  factory={createRepolisHero}\n  variant="aurora-index"  seed={20260711}\n/>',
      font: fonts.mono,
      size: 14,
      color: '0xffd98a',
      x: 718,
      y: 452,
      lineSpacing: 7,
    }),

    // Bottom badges
    ...pill({
      tw,
      font: fonts.monoBold,
      text: '0 Imported Meshes',
      x: 702,
      y: 564,
      w: 162,
      h: 34,
      bg: '0x0d2433',
      border: '0x3b7b94',
      fg: '0x70e4e9',
      size: 12,
      textOffsetX: 16,
    }),
    ...pill({
      tw,
      font: fonts.monoBold,
      text: '~100ms Build',
      x: 874,
      y: 564,
      w: 124,
      h: 34,
      bg: '0x241f0d',
      border: '0x8f7432',
      fg: '0xffd06b',
      size: 12,
      textOffsetX: 16,
    }),
    ...pill({
      tw,
      font: fonts.monoBold,
      text: 'Three.js + R3F',
      x: 1008,
      y: 564,
      w: 138,
      h: 34,
      bg: '0x0c2920',
      border: '0x3ca37c',
      fg: '0x4ee89e',
      size: 12,
      textOffsetX: 16,
    }),
  ];

  const filterGraph = [
    `[0:v]loop=loop=-1:size=1:start=0,trim=duration=${duration},setpts=PTS-STARTPTS,fps=${VIDEO_FPS},format=rgba[bg]`,
    `[1:v]setpts=PTS/1.15,fps=${VIDEO_FPS},scale=580:326:flags=lanczos,trim=duration=${repolisSeg},setpts=PTS-STARTPTS,format=rgba[g1]`,
    `[2:v]setpts=PTS/1.35,fps=${VIDEO_FPS},scale=580:326:flags=lanczos,trim=duration=${brickSeg},setpts=PTS-STARTPTS,format=rgba[g2]`,
    `[g1][g2]xfade=transition=fade:duration=${xfadeDur}:offset=${xfadeOffset},format=rgba[rot]`,
    `[bg]${chrome.join(',')}[chrome]`,
    `[chrome][rot]overlay=x=52:y=142:shortest=1[with_rot]`,
    `[with_rot]${rectBorder(52, 142, 580, 326, '0x2d5870', 1)},${viewportBadges.join(',')},${leftCards.join(',')},${rightContent.join(',')},scale=out_range=tv:out_color_matrix=bt709,format=yuv420p[outv]`,
  ].join(';\n');

  runCommand(
    ffmpegBin,
    [
      '-y',
      '-v',
      'error',
      '-i',
      backdropPath,
      '-stream_loop',
      '-1',
      '-i',
      ASSETS.repolisGif,
      '-stream_loop',
      '-1',
      '-i',
      ASSETS.brickGif,
      '-filter_complex',
      filterGraph,
      '-map',
      '[outv]',
      '-t',
      String(duration),
      '-r',
      String(VIDEO_FPS),
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '18',
      '-pix_fmt',
      'yuv420p',
      '-color_range',
      'tv',
      '-colorspace',
      'bt709',
      '-color_primaries',
      'bt709',
      '-color_trc',
      'bt709',
      outPath,
    ],
    'render Act 3 clip',
  );
}

function buildAct4Clip(ffmpegBin, workDir, backdropPath, fonts, outPath) {
  const duration = 5.0;
  const tw = createTextWriter(workDir);

  const chrome = buildVideoChromeFilters({
    tw,
    fonts,
    actIndex: 4,
    actPillLabel: 'ACT 04 / 04 · PRODUCTION',
    leftTitle: 'production-flagships · repolis + seoul',
    leftTag: '3 VERIFIED FAMILIES',
    leftDotColor: '0xffd06b',
    leftCaption: 'Live WebGL + R3F demos · hyeonsangjeon.github.io/threejs-sculpt-dna',
    rightTitle: 'ship-with-proof · v0.7.0',
  });

  const leftOverlays = [
    rectBorder(52, 128, 580, 224, '0x3b6378', 1),
    rectFill(392, 138, 228, 24, '0x07131e@0.88'),
    rectBorder(392, 138, 228, 24, '0xffd06b@0.85', 1),
    tw.drawText({
      text: 'REPOLIS LIVING ARCHIVE',
      font: fonts.monoBold,
      size: 11,
      color: '0xffd06b',
      x: 406,
      y: 145,
    }),

    rectBorder(52, 364, 580, 224, '0x2d5870', 1),
    rectFill(64, 374, 272, 24, '0x07131e@0.88'),
    rectBorder(64, 374, 272, 24, '0x49dce7@0.85', 1),
    tw.drawText({
      text: 'SEOUL PALACE · 4/4 PROOF MATRIX',
      font: fonts.monoBold,
      size: 11,
      color: '0x70e4e9',
      x: 74,
      y: 381,
    }),
  ];

  const proofRows = [
    {
      y: 236,
      stripe: '0x49dce7',
      title: '0 Imported Meshes',
      detail: 'Pure procedural curves, generated PBR, instanced foliage',
    },
    {
      y: 306,
      stripe: '0x4ee89e',
      title: '6/6 Offline Proof Lab',
      detail: '312+ automated contracts · SHA-256 visual pass gates',
    },
    {
      y: 376,
      stripe: '0xffd06b',
      title: 'Claude Code · Codex · Copilot CLI · MCP',
      detail: 'Cross-agent SKILL.md + zero-dep stdio visual regression',
    },
    {
      y: 446,
      stripe: '0x49dce7',
      title: 'Plain Three.js + React Three Fiber',
      detail: 'Action-ready pivots, sockets, colliders & clean disposal',
    },
  ];

  const rightContent = [
    tw.drawText({
      text: 'STEP 04  ·  PRODUCTION SHOWCASE',
      font: fonts.monoBold,
      size: 13,
      color: '0x49dce7',
      x: 702,
      y: 122,
    }),
    tw.drawText({
      text: 'Powering Repolis',
      font: fonts.sansBold,
      size: 33,
      color: '0xffd06b',
      x: 702,
      y: 146,
    }),
    tw.drawText({
      text: 'Living Archive',
      font: fonts.sansBold,
      size: 33,
      color: '0xf5f7f8',
      x: 702,
      y: 184,
    }),
    ...proofRows.flatMap((row) => [
      rectFill(702, row.y, 524, 58, '0x0a1926'),
      rectBorder(702, row.y, 524, 58, '0x1e3c52', 1),
      rectFill(702, row.y, 5, 58, row.stripe),
      tw.drawText({
        text: row.title,
        font: fonts.sansBold,
        size: 16,
        color: '0xf5f7f8',
        x: 720,
        y: row.y + 11,
      }),
      tw.drawText({
        text: row.detail,
        font: fonts.sansRegular,
        size: 13,
        color: '0x9ab6c2',
        x: 720,
        y: row.y + 34,
      }),
    ]),

    // Bottom CTA banner
    rectFill(702, 520, 524, 78, '0x0d2738'),
    rectBorder(702, 520, 524, 78, '0x49dce7', 2),
    rectFill(702, 520, 524, 3, '0xffd06b'),
    tw.drawText({
      text: 'MIT OPEN SOURCE  ·  TRY LIVE INTERACTIVE DEMOS',
      font: fonts.monoBold,
      size: 12,
      color: '0xffd06b',
      x: 720,
      y: 536,
    }),
    tw.drawText({
      text: 'github.com/hyeonsangjeon/threejs-sculpt-dna',
      font: fonts.monoBold,
      size: 16,
      color: '0xffffff',
      x: 720,
      y: 562,
    }),
  ];

  const filterGraph = [
    `[0:v]loop=loop=-1:size=1:start=0,trim=duration=${duration},setpts=PTS-STARTPTS,fps=${VIDEO_FPS},format=rgba[bg]`,
    `[1:v]loop=loop=-1:size=1:start=0,trim=duration=${duration},setpts=PTS-STARTPTS,fps=${VIDEO_FPS},scale=398:224:flags=lanczos,pad=580:224:91:0:color=0x030508,format=rgba[top]`,
    `[2:v]setpts=PTS/1.20,fps=${VIDEO_FPS},scale=580:326:flags=lanczos,crop=580:224:0:64,trim=duration=${duration},setpts=PTS-STARTPTS,format=rgba[bot]`,
    `[bg]${chrome.join(',')}[chrome]`,
    `[chrome][top]overlay=x=52:y=128:shortest=1[s1]`,
    `[s1][bot]overlay=x=52:y=364:shortest=1[s2]`,
    `[s2]${leftOverlays.join(',')},${rightContent.join(',')},scale=out_range=tv:out_color_matrix=bt709,format=yuv420p[outv]`,
  ].join(';\n');

  runCommand(
    ffmpegBin,
    [
      '-y',
      '-v',
      'error',
      '-i',
      backdropPath,
      '-i',
      ASSETS.repolisPng,
      '-stream_loop',
      '-1',
      '-i',
      ASSETS.seoulGif,
      '-filter_complex',
      filterGraph,
      '-map',
      '[outv]',
      '-t',
      String(duration),
      '-r',
      String(VIDEO_FPS),
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '18',
      '-pix_fmt',
      'yuv420p',
      '-color_range',
      'tv',
      '-colorspace',
      'bt709',
      '-color_primaries',
      'bt709',
      '-color_trc',
      'bt709',
      outPath,
    ],
    'render Act 4 clip',
  );
}

function stitchMasterVideo(ffmpegBin, workDir, actPaths, outPath) {
  const xfadeDur = 0.3;
  // Exact 20.00s timeline: 4.30 + 5.30 + 6.30 + 5.00 - 3*0.30 = 20.00s
  // Continuous cyan progress bar slides smoothly across x=28..1252 (w=1224) at y=656..661.
  const filterGraph = [
    `[0:v][1:v]xfade=transition=fade:duration=${xfadeDur}:offset=4.00[v01]`,
    `[v01][2:v]xfade=transition=fade:duration=${xfadeDur}:offset=9.00[v02]`,
    `[v02][3:v]xfade=transition=fade:duration=${xfadeDur}:offset=15.00[joined]`,
    `color=c=0x49dce7:s=1224x5:d=20:r=${VIDEO_FPS}[bar]`,
    `[joined][bar]overlay=x='28-1224+1224*min(1,t/20)':y=656:shortest=1[with_bar]`,
    // Mask any overhanging bar to the left of x=28 so the rail starts cleanly at x=28
    `[with_bar]drawbox=x=0:y=654:w=28:h=9:color=0x06121d:t=fill,scale=out_range=tv:out_color_matrix=bt709,format=yuv420p[outv]`,
  ].join(';\n');

  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  // Adaptive CRF pass to ensure crisp quality AND strict <= 4 MB deliverable budget
  const crfAttempts = [21, 23, 25, 27];
  let finalCrf = crfAttempts[0];
  for (const crf of crfAttempts) {
    finalCrf = crf;
    runCommand(
      ffmpegBin,
      [
        '-y',
        '-v',
        'error',
        '-i',
        actPaths[0],
        '-i',
        actPaths[1],
        '-i',
        actPaths[2],
        '-i',
        actPaths[3],
        '-filter_complex',
        filterGraph,
        '-map',
        '[outv]',
        '-t',
        '20.0',
        '-r',
        String(VIDEO_FPS),
        '-c:v',
        'libx264',
        '-preset',
        'slow',
        '-profile:v',
        'high',
        '-level',
        '4.1',
        '-crf',
        String(crf),
        '-pix_fmt',
        'yuv420p',
        '-color_range',
        'tv',
        '-colorspace',
        'bt709',
        '-color_primaries',
        'bt709',
        '-color_trc',
        'bt709',
        '-movflags',
        '+faststart',
        '-map_metadata',
        '-1',
        outPath,
      ],
      `encode master MP4 (crf=${crf})`,
    );

    const bytes = fs.statSync(outPath).size;
    if (bytes <= MAX_VIDEO_BYTES) {
      return { crf: finalCrf, bytes };
    }
  }

  const bytes = fs.statSync(outPath).size;
  throw new Error(
    `Encoded MP4 exceeded 4 MB budget (${bytes} bytes) even at CRF ${finalCrf}.`,
  );
}

/**
 * Render the 1200x675 4-panel workflow storyboard poster PNG (< 400 KB, metadata-free).
 */
function buildWorkflowPoster(ffmpegBin, workDir, fonts, outPath) {
  const backdropPath = path.join(workDir, 'poster_bg.png');
  buildStudioBackdrop(ffmpegBin, backdropPath, POSTER_W, POSTER_H);

  const tw = createTextWriter(workDir);

  // 2x2 grid geometry on 1200x675:
  // Header: y=0..76
  // Cards: w=568, h=256; Col1 x=24, Col2 x=608 (16px gap); Row1 y=88, Row2 y=360 (16px gap)
  // Footer: y=628..675
  const cards = [
    {
      x: 24,
      y: 88,
      step: '01 · REFERENCE IN',
      accent: '0x49dce7',
      tag: '0-4s',
      caption: 'Claude Code · Codex · Copilot CLI',
    },
    {
      x: 608,
      y: 88,
      step: '02 · VISUAL MCP + LOCAL VLM',
      accent: '0x4ee89e',
      tag: '4-9s',
      caption: 'Zero-dep stdio MCP · Ollama / MLX',
    },
    {
      x: 24,
      y: 360,
      step: '03 · ROTATING 3D + CODE DIFF',
      accent: '0xffd06b',
      tag: '9-15s',
      caption: 'Editable Three.js + R3F · ~100ms',
    },
    {
      x: 608,
      y: 360,
      step: '04 · PRODUCTION: REPOLIS + SEOUL',
      accent: '0xffd06b',
      tag: '15-20s',
      caption: '0 Meshes · 6/6 Offline Proof Lab',
    },
  ];

  const chrome = [
    // Header strip
    rectFill(0, 0, POSTER_W, 74, '0x07131e@0.96'),
    rectFill(0, 73, POSTER_W, 1, '0x1d3b4f'),
    rectFill(24, 15, 32, 32, '0x49dce7'),
    rectFill(30, 21, 20, 20, '0xffd06b'),
    rectFill(36, 27, 8, 8, '0x07131e'),
    tw.drawText({
      text: 'threejs-sculpt-dna',
      font: fonts.sansBold,
      size: 24,
      color: '0xf5f7f8',
      x: 68,
      y: 12,
    }),
    ...pill({
      tw,
      font: fonts.monoBold,
      text: 'v0.7.0 WORKFLOW',
      x: 300,
      y: 13,
      w: 142,
      h: 24,
      bg: '0x0d2838',
      border: '0x49dce7@0.8',
      fg: '0x70e4e9',
      size: 12,
      textOffsetX: 12,
    }),
    tw.drawText({
      text: 'Reference Image  ->  Headless Visual MCP  ->  Editable Three.js / R3F  ->  Production Flagships',
      font: fonts.sansRegular,
      size: 13,
      color: '0x95b2be',
      x: 68,
      y: 46,
    }),
    ...pill({
      tw,
      font: fonts.monoBold,
      text: '0 IMPORTED MESHES',
      x: 840,
      y: 22,
      w: 162,
      h: 28,
      bg: '0x0d2433',
      border: '0x3b7b94',
      fg: '0x70e4e9',
      size: 12,
      textOffsetX: 14,
    }),
    ...pill({
      tw,
      font: fonts.monoBold,
      text: '6/6 OFFLINE PROOF',
      x: 1014,
      y: 22,
      w: 162,
      h: 28,
      bg: '0x0c2920',
      border: '0x3ca37c',
      fg: '0x4ee89e',
      size: 12,
      textOffsetX: 14,
    }),

    // 4 card shells
    ...cards.flatMap((c) => [
      rectFill(c.x, c.y, 568, 256, '0x081521@0.97'),
      rectBorder(c.x, c.y, 568, 256, '0x214157', 1),
      rectFill(c.x + 1, c.y + 1, 566, 30, '0x0d1f2f'),
      rectFill(c.x + 1, c.y + 31, 566, 1, '0x1a3548'),
      rectFill(c.x + 12, c.y + 11, 8, 8, c.accent),
      tw.drawText({
        text: c.step,
        font: fonts.monoBold,
        size: 12,
        color: '0xf0f6f8',
        x: c.x + 28,
        y: c.y + 10,
      }),
      tw.drawText({
        text: c.tag,
        font: fonts.mono,
        size: 11,
        color: '0x7ea0ae',
        x: c.x + 516,
        y: c.y + 10,
      }),
      // Footer strip inside card
      rectFill(c.x + 1, c.y + 229, 566, 26, '0x0a1824'),
      rectFill(c.x + 1, c.y + 229, 566, 1, '0x162f40'),
      tw.drawText({
        text: c.caption,
        font: fonts.mono,
        size: 11,
        color: '0x8cb0be',
        x: c.x + 14,
        y: c.y + 237,
      }),
    ]),

    // Global footer
    rectFill(0, 628, POSTER_W, 47, '0x06111b@0.96'),
    rectFill(0, 628, POSTER_W, 1, '0x193446'),
    tw.drawText({
      text: 'github.com/hyeonsangjeon/threejs-sculpt-dna',
      font: fonts.monoBold,
      size: 13,
      color: '0x70e4e9',
      x: 24,
      y: 645,
    }),
    tw.drawText({
      text: 'Live Demos & Proof Lab:  hyeonsangjeon.github.io/threejs-sculpt-dna/',
      font: fonts.mono,
      size: 12,
      color: '0xa8c1cc',
      x: 684,
      y: 646,
    }),
  ];

  // Text blocks inside the right half of each of the 4 cards (each right box: x = card.x + 292, w = 264, y = card.y + 42, h = 178)
  const panelText = [
    // Panel 1 text box (x=316, y=130, w=264, h=178)
    rectFill(316, 130, 264, 178, '0x040b12'),
    rectBorder(316, 130, 264, 178, '0x1b374b', 1),
    tw.drawText({
      text: '$ copilot plugin install\n  hyeonsangjeon/\n  threejs-sculpt-dna',
      font: fonts.mono,
      size: 12,
      color: '0x70e4e9',
      x: 328,
      y: 142,
      lineSpacing: 5,
    }),
    rectFill(326, 204, 244, 92, '0x0b1c2a'),
    rectFill(326, 204, 4, 92, '0x49dce7'),
    tw.drawText({
      text: 'PROMPT >',
      font: fonts.monoBold,
      size: 10,
      color: '0x49dce7',
      x: 338,
      y: 214,
    }),
    tw.drawText({
      text: '"Rebuild as editable\n procedural Three.js +\n R3F. 0 imported meshes."',
      font: fonts.monoBold,
      size: 12,
      color: '0xffffff',
      x: 338,
      y: 232,
      lineSpacing: 6,
    }),

    // Panel 2 text box (x=900, y=130, w=264, h=178)
    rectFill(900, 130, 264, 178, '0x040b12'),
    rectBorder(900, 130, 264, 178, '0x1b374b', 1),
    tw.drawText({
      text: '> sculpt_render_preview\n  3 WebGL views (310ms)',
      font: fonts.mono,
      size: 12,
      color: '0x70e4e9',
      x: 912,
      y: 142,
      lineSpacing: 5,
    }),
    tw.drawText({
      text: '> sculpt_compare_visual\n  vlm: ollama/mlx-local',
      font: fonts.mono,
      size: 12,
      color: '0xffd06b',
      x: 912,
      y: 186,
      lineSpacing: 5,
    }),
    tw.drawText({
      text: '> Coverage Curator\n  24 safe -> 3 DNA',
      font: fonts.mono,
      size: 12,
      color: '0xd4e6ee',
      x: 912,
      y: 230,
      lineSpacing: 5,
    }),
    rectFill(910, 270, 244, 28, '0x0a251d'),
    rectBorder(910, 270, 244, 28, '0x2d8a67', 1),
    tw.drawText({
      text: 'PROOF LAB: 6/6 PASS',
      font: fonts.monoBold,
      size: 12,
      color: '0x4ee89e',
      x: 924,
      y: 278,
    }),

    // Panel 3 text box (x=316, y=402, w=264, h=178)
    rectFill(316, 402, 264, 178, '0x040b12'),
    rectBorder(316, 402, 264, 178, '0x1b374b', 1),
    rectFill(317, 434, 262, 20, '0x33141c'),
    rectFill(317, 456, 262, 20, '0x0d2e24'),
    tw.drawText({
      text: 'REPOLIS_DNA = {',
      font: fonts.monoBold,
      size: 12,
      color: '0x70e4e9',
      x: 326,
      y: 414,
    }),
    tw.drawText({
      text: '- foliageDensity: 1.00,',
      font: fonts.mono,
      size: 12,
      color: '0xff92a5',
      x: 326,
      y: 438,
    }),
    tw.drawText({
      text: '+ foliageDensity: 1.16,',
      font: fonts.monoBold,
      size: 12,
      color: '0x66f2b4',
      x: 326,
      y: 460,
    }),
    tw.drawText({
      text: '  importedMeshes: 0',
      font: fonts.mono,
      size: 12,
      color: '0xd8e8ee',
      x: 326,
      y: 484,
    }),
    tw.drawText({
      text: '};',
      font: fonts.monoBold,
      size: 12,
      color: '0x70e4e9',
      x: 326,
      y: 504,
    }),
    tw.drawText({
      text: '<SculptDNAAsset\n  variant="aurora-index"\n/>',
      font: fonts.mono,
      size: 12,
      color: '0xffd98a',
      x: 326,
      y: 526,
      lineSpacing: 4,
    }),

    // Panel 4 bottom-right stats box (under Seoul Palace thumbnail at x=900, y=506, w=264, h=74)
    rectFill(900, 506, 264, 74, '0x0b1c2a'),
    rectBorder(900, 506, 264, 74, '0x2c5c75', 1),
    rectFill(900, 506, 4, 74, '0xffd06b'),
    tw.drawText({
      text: 'Repolis Living Archive',
      font: fonts.sansBold,
      size: 14,
      color: '0xffd06b',
      x: 914,
      y: 516,
    }),
    tw.drawText({
      text: '17.7k verts · 2,600 leaves\n0 meshes · 6/6 Proof Lab',
      font: fonts.mono,
      size: 11,
      color: '0xd2e5ec',
      x: 914,
      y: 538,
      lineSpacing: 5,
    }),

    // Image borders for all 5 embedded thumbnails
    rectBorder(36, 130, 268, 178, '0x2a5168', 1),
    rectBorder(620, 130, 268, 178, '0x2a5168', 1),
    rectBorder(36, 402, 268, 178, '0x2a5168', 1),
    rectBorder(620, 402, 268, 178, '0x3b6378', 1),
    rectBorder(900, 402, 264, 96, '0x2a5168', 1),
  ];

  // Raw truecolor render first
  const rawPosterPath = path.join(workDir, 'poster_raw.png');
  const filterGraph = [
    `[0:v]${chrome.join(',')}[c0]`,
    // Panel 1 thumb (268x178): repolis reference (center-crop slightly to 3:2)
    `[1:v]scale=326:178:flags=lanczos,crop=268:178:29:0[t1]`,
    // Panel 2 thumb (268x178): repolis DNA 3-variant sheet (pad softly to preserve all 3 trees)
    `[2:v]scale=268:151:flags=lanczos,pad=268:178:0:13:color=0x03080e[t2]`,
    // Panel 3 thumb (268x178): brick offroad hero
    `[3:v]scale=316:178:flags=lanczos,crop=268:178:24:0[t3]`,
    // Panel 4 left thumb (268x178): repolis hero flagship (full 16:9 fit, zero cropped title)
    `[4:v]scale=268:151:flags=lanczos,pad=268:178:0:13:color=0x030508[t4a]`,
    // Panel 4 top-right mini thumb (264x96): seoul palace hero
    `[5:v]scale=264:148:flags=lanczos,crop=264:96:0:28[t4b]`,
    `[c0][t1]overlay=x=36:y=130[o1]`,
    `[o1][t2]overlay=x=620:y=130[o2]`,
    `[o2][t3]overlay=x=36:y=402[o3]`,
    `[o3][t4a]overlay=x=620:y=402[o4]`,
    `[o4][t4b]overlay=x=900:y=402[o5]`,
    `[o5]${panelText.join(',')}[outv]`,
  ].join(';\n');

  runCommand(
    ffmpegBin,
    [
      '-y',
      '-v',
      'error',
      '-i',
      backdropPath,
      '-i',
      ASSETS.repolisRef,
      '-i',
      ASSETS.repolisDna,
      '-i',
      ASSETS.brickPng,
      '-i',
      ASSETS.repolisPng,
      '-i',
      ASSETS.seoulPng,
      '-filter_complex',
      filterGraph,
      '-map',
      '[outv]',
      '-frames:v',
      '1',
      '-compression_level',
      '9',
      '-pred',
      'mixed',
      '-map_metadata',
      '-1',
      rawPosterPath,
    ],
    'render workflow poster PNG',
  );

  stripPngMetadata(rawPosterPath);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const rawBytes = fs.statSync(rawPosterPath).size;
  if (rawBytes < MAX_POSTER_BYTES) {
    fs.copyFileSync(rawPosterPath, outPath);
    return { bytes: rawBytes, mode: 'truecolor-rgb24' };
  }

  // Palette-quantized 256-color PNG keeps crisp typography & artwork well under 400 KB
  const palettePath = path.join(workDir, 'poster_palette.png');
  runCommand(
    ffmpegBin,
    [
      '-y',
      '-v',
      'error',
      '-i',
      rawPosterPath,
      '-vf',
      'palettegen=max_colors=256:reserve_transparent=0:stats_mode=full',
      '-frames:v',
      '1',
      palettePath,
    ],
    'generate poster palette',
  );

  runCommand(
    ffmpegBin,
    [
      '-y',
      '-v',
      'error',
      '-i',
      rawPosterPath,
      '-i',
      palettePath,
      '-lavfi',
      'paletteuse=dither=sierra2_4a',
      '-frames:v',
      '1',
      '-compression_level',
      '9',
      '-map_metadata',
      '-1',
      outPath,
    ],
    'encode quantized workflow poster PNG',
  );

  stripPngMetadata(outPath);
  const bytes = fs.statSync(outPath).size;
  if (bytes >= MAX_POSTER_BYTES) {
    throw new Error(`Workflow poster PNG exceeded 400 KB budget (${bytes} bytes).`);
  }
  return { bytes, mode: 'indexed-256' };
}

function verifyInputAssets() {
  for (const [key, assetPath] of Object.entries(ASSETS)) {
    if (!fs.existsSync(assetPath)) {
      throw new Error(`Missing required asset (${key}): ${assetPath}`);
    }
  }
}

function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    printHelp();
    return;
  }

  verifyInputAssets();
  const ffmpegBin = resolveBinary('ffmpeg', ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/usr/bin/ffmpeg']);
  const ffprobeBin = resolveBinary('ffprobe', ['/opt/homebrew/bin/ffprobe', '/usr/local/bin/ffprobe', '/usr/bin/ffprobe']);
  const fonts = resolveFonts();

  // Keep intermediate scratch files inside the gitignored dist/ folder (never /tmp)
  // and always remove them on exit.
  const distDir = path.join(REPO_ROOT, 'dist');
  const distExisted = fs.existsSync(distDir);
  const workDir = path.join(distDir, `.demo-build-tmp-${process.pid}-${Date.now()}`);
  fs.mkdirSync(workDir, { recursive: true });

  const report = {
    version: '0.7.0',
    fonts,
    video: null,
    poster: null,
  };

  try {
    if (!options.posterOnly) {
      const backdropPath = path.join(workDir, 'video_bg.png');
      buildStudioBackdrop(ffmpegBin, backdropPath, VIDEO_W, VIDEO_H);

      const act1Path = path.join(workDir, 'act1.mp4');
      const act2Path = path.join(workDir, 'act2.mp4');
      const act3Path = path.join(workDir, 'act3.mp4');
      const act4Path = path.join(workDir, 'act4.mp4');

      buildAct1Clip(ffmpegBin, workDir, backdropPath, fonts, act1Path);
      buildAct2Clip(ffmpegBin, workDir, backdropPath, fonts, act2Path);
      buildAct3Clip(ffmpegBin, workDir, backdropPath, fonts, act3Path);
      buildAct4Clip(ffmpegBin, workDir, backdropPath, fonts, act4Path);

      const { crf, bytes } = stitchMasterVideo(
        ffmpegBin,
        workDir,
        [act1Path, act2Path, act3Path, act4Path],
        options.videoOut,
      );
      const probed = ffprobeJson(ffprobeBin, options.videoOut);
      const vStream = (probed.streams || []).find((s) => s.codec_type === 'video') || {};
      report.video = {
        path: options.videoOut,
        bytes,
        crf,
        codec: vStream.codec_name || null,
        pixFmt: vStream.pix_fmt || null,
        width: vStream.width || null,
        height: vStream.height || null,
        fps: vStream.avg_frame_rate || null,
        durationSec: probed.format?.duration ? Number(probed.format.duration) : null,
      };
    }

    if (!options.videoOnly) {
      const { bytes, mode } = buildWorkflowPoster(ffmpegBin, workDir, fonts, options.posterOut);
      const probed = ffprobeJson(ffprobeBin, options.posterOut);
      const vStream = (probed.streams || []).find((s) => s.codec_type === 'video') || {};
      report.poster = {
        path: options.posterOut,
        bytes,
        mode,
        codec: vStream.codec_name || null,
        width: vStream.width || null,
        height: vStream.height || null,
      };
    }
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
    if (!distExisted && fs.existsSync(distDir)) {
      const remaining = fs.readdirSync(distDir);
      if (remaining.length === 0) {
        fs.rmdirSync(distDir);
      }
    }
  }

  if (options.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    if (report.video) {
      console.log(
        `[video]  ${path.relative(REPO_ROOT, report.video.path)} — ` +
          `${report.video.width}x${report.video.height}, ${report.video.codec}/${report.video.pixFmt}, ` +
          `${report.video.durationSec?.toFixed(2)}s, ${(report.video.bytes / 1024 / 1024).toFixed(2)} MB (CRF ${report.video.crf})`,
      );
    }
    if (report.poster) {
      console.log(
        `[poster] ${path.relative(REPO_ROOT, report.poster.path)} — ` +
          `${report.poster.width}x${report.poster.height}, ${report.poster.codec} (${report.poster.mode}), ` +
          `${(report.poster.bytes / 1024).toFixed(1)} KB`,
      );
    }
  }
}

try {
  main();
} catch (err) {
  console.error(`Error: ${err.message}`);
  process.exitCode = 1;
}
