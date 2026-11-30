#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createMcpServer } from '../src/protocol.mjs';
import { createTools, DEFAULT_REPO_ROOT } from '../src/tools.mjs';

const SERVER_INFO = Object.freeze({
  name: 'threejs-sculpt-dna-visual-regression',
  version: '0.7.0',
});

function main() {
  const repoRoot = process.env.SCULPT_DNA_REPO_ROOT
    ? path.resolve(process.env.SCULPT_DNA_REPO_ROOT)
    : DEFAULT_REPO_ROOT;

  const tools = createTools({
    repoRoot,
    pythonBin: process.env.SCULPT_DNA_PYTHON_BIN || 'python3',
  });

  const server = createMcpServer({
    tools,
    serverInfo: SERVER_INFO,
    input: process.stdin,
    output: process.stdout,
    stderr: process.stderr,
  });

  const controller = server.start();

  const shutdown = () => {
    server.close();
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);

  controller.done.catch((error) => {
    process.stderr.write(
      `[threejs-sculpt-dna-mcp] Fatal error: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    process.exitCode = 1;
  });
}

if (
  process.argv[1]
  && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
) {
  main();
}
