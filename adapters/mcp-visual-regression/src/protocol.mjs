import readline from 'node:readline';

export const SUPPORTED_PROTOCOL_VERSIONS = Object.freeze([
  '2025-11-25',
  '2025-06-18',
  '2025-03-26',
  '2024-11-05',
]);

export const DEFAULT_PROTOCOL_VERSION = '2025-03-26';

export const JSON_RPC_ERRORS = Object.freeze({
  PARSE_ERROR: -32700,
  INVALID_REQUEST: -32600,
  METHOD_NOT_FOUND: -32601,
  INVALID_PARAMS: -32602,
  INTERNAL_ERROR: -32603,
});

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function makeErrorResponse(id, code, message, data) {
  const error = { code, message };
  if (data !== undefined) {
    error.data = data;
  }
  return {
    jsonrpc: '2.0',
    id: id ?? null,
    error,
  };
}

function makeSuccessResponse(id, result) {
  return {
    jsonrpc: '2.0',
    id,
    result,
  };
}

function normalizeTools(tools) {
  const list = [];
  const map = new Map();
  const entries = Array.isArray(tools)
    ? tools
    : tools instanceof Map
      ? Array.from(tools.values())
      : isPlainObject(tools)
        ? Object.values(tools)
        : [];

  for (const tool of entries) {
    if (!tool || typeof tool.name !== 'string' || !tool.name) {
      throw new TypeError('Each MCP tool must declare a non-empty string name.');
    }
    if (typeof tool.handler !== 'function') {
      throw new TypeError(`MCP tool "${tool.name}" must provide a handler function.`);
    }
    const definition = {
      name: tool.name,
      description: String(tool.description ?? ''),
      inputSchema: isPlainObject(tool.inputSchema)
        ? tool.inputSchema
        : { type: 'object', properties: {} },
    };
    list.push(definition);
    map.set(tool.name, { definition, handler: tool.handler });
  }
  return { list, map };
}

export function negotiateProtocolVersion(requestedVersion) {
  if (
    typeof requestedVersion === 'string'
    && SUPPORTED_PROTOCOL_VERSIONS.includes(requestedVersion)
  ) {
    return requestedVersion;
  }
  return DEFAULT_PROTOCOL_VERSION;
}

export function createMcpServer({
  tools = [],
  serverInfo = {
    name: 'threejs-sculpt-dna-visual-regression',
    version: '0.7.0',
  },
  input = process.stdin,
  output = process.stdout,
  stderr = process.stderr,
} = {}) {
  const { list: toolDefinitions, map: toolMap } = normalizeTools(tools);
  const resolvedServerInfo = {
    name: serverInfo?.name || 'threejs-sculpt-dna-visual-regression',
    version: serverInfo?.version || '0.7.0',
  };

  let rl = null;
  let closed = false;
  let writeChain = Promise.resolve();

  function logStderr(message) {
    try {
      if (stderr && typeof stderr.write === 'function') {
        stderr.write(`[threejs-sculpt-dna-mcp] ${message}\n`);
      }
    } catch {
      // Ignore secondary stderr write failures.
    }
  }

  async function handleMessage(message) {
    if (!isPlainObject(message)) {
      return makeErrorResponse(
        null,
        JSON_RPC_ERRORS.INVALID_REQUEST,
        'Invalid Request: message must be a JSON object.',
      );
    }

    const hasId = Object.prototype.hasOwnProperty.call(message, 'id')
      && message.id !== undefined;
    const { id, jsonrpc, method, params } = message;

    if (typeof method === 'string' && method.startsWith('notifications/')) {
      return null;
    }

    if (jsonrpc !== '2.0' || typeof method !== 'string' || method.length === 0) {
      if (!hasId) return null;
      return makeErrorResponse(
        id,
        JSON_RPC_ERRORS.INVALID_REQUEST,
        'Invalid Request: jsonrpc must be "2.0" and method must be a non-empty string.',
      );
    }

    if (!hasId) {
      return null;
    }

    if (method === 'initialize') {
      if (params !== undefined && !isPlainObject(params)) {
        return makeErrorResponse(
          id,
          JSON_RPC_ERRORS.INVALID_PARAMS,
          'Invalid params for initialize: expected an object.',
        );
      }
      const protocolVersion = negotiateProtocolVersion(params?.protocolVersion);
      return makeSuccessResponse(id, {
        protocolVersion,
        capabilities: {
          tools: {},
        },
        serverInfo: resolvedServerInfo,
      });
    }

    if (method === 'ping') {
      return makeSuccessResponse(id, {});
    }

    if (method === 'tools/list') {
      return makeSuccessResponse(id, {
        tools: toolDefinitions,
      });
    }

    if (method === 'tools/call') {
      if (!isPlainObject(params) || typeof params.name !== 'string' || !params.name) {
        return makeErrorResponse(
          id,
          JSON_RPC_ERRORS.INVALID_PARAMS,
          'Invalid params for tools/call: "name" must be a non-empty string.',
        );
      }
      if (params.arguments !== undefined && !isPlainObject(params.arguments)) {
        return makeErrorResponse(
          id,
          JSON_RPC_ERRORS.INVALID_PARAMS,
          'Invalid params for tools/call: "arguments" must be an object when provided.',
        );
      }

      const entry = toolMap.get(params.name);
      if (!entry) {
        return makeErrorResponse(
          id,
          JSON_RPC_ERRORS.INVALID_PARAMS,
          `Unknown tool: ${params.name}`,
        );
      }

      let result;
      try {
        result = await entry.handler(params.arguments ?? {});
      } catch (error) {
        result = {
          ok: false,
          tool: params.name,
          code: error?.code || 'tool-execution-error',
          message: error instanceof Error ? error.message : String(error),
        };
      }

      if (!isPlainObject(result)) {
        result = { ok: false, tool: params.name, value: result };
      }

      return makeSuccessResponse(id, {
        content: [
          {
            type: 'text',
            text: JSON.stringify(result, null, 2),
          },
        ],
        structuredContent: result,
        isError: Boolean(!result.ok),
      });
    }

    return makeErrorResponse(
      id,
      JSON_RPC_ERRORS.METHOD_NOT_FOUND,
      `Method not found: ${method}`,
    );
  }

  async function handleLine(rawLine) {
    if (typeof rawLine !== 'string') {
      return makeErrorResponse(
        null,
        JSON_RPC_ERRORS.PARSE_ERROR,
        'Parse error: line must be a string.',
      );
    }
    const trimmed = rawLine.trim();
    if (trimmed.length === 0) {
      return null;
    }

    let parsed;
    try {
      parsed = JSON.parse(trimmed);
    } catch (error) {
      return makeErrorResponse(
        null,
        JSON_RPC_ERRORS.PARSE_ERROR,
        `Parse error: ${error instanceof Error ? error.message : String(error)}`,
      );
    }

    return handleMessage(parsed);
  }

  function emitResponse(response) {
    if (!response || closed) return;
    const serialized = `${JSON.stringify(response)}\n`;
    output.write(serialized);
  }

  function start() {
    if (rl) {
      throw new Error('MCP server has already been started.');
    }
    rl = readline.createInterface({
      input,
      crlfDelay: Infinity,
      terminal: false,
    });

    const done = new Promise((resolve) => {
      rl.on('line', (line) => {
        writeChain = writeChain
          .then(async () => {
            const response = await handleLine(line);
            if (response !== null) {
              emitResponse(response);
            }
          })
          .catch((error) => {
            logStderr(
              `Unhandled message error: ${error instanceof Error ? error.message : String(error)}`,
            );
          });
      });

      rl.once('close', () => {
        writeChain.finally(() => {
          closed = true;
          resolve();
        });
      });
    });

    return {
      close,
      done,
    };
  }

  function close() {
    closed = true;
    if (rl) {
      rl.close();
      rl = null;
    }
  }

  return {
    serverInfo: resolvedServerInfo,
    listTools: () => toolDefinitions.slice(),
    handleMessage,
    handleLine,
    start,
    close,
  };
}
