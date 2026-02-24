import EventEmitter from 'events';
import McpServer from '../models/McpServer.js';
import logger from '../config/logger.js';

const activeConnections = new Map();

const buildSpawnEnv = (serverEnv = {}) => {
    const isWin = process.platform === 'win32';
    const home = process.env.USERPROFILE || process.env.HOME || 'C:\\';

    const extraPaths = isWin ? [
        `${process.env.APPDATA}\\npm`,
        `${process.env.ProgramFiles}\\nodejs`,
        `${home}\\.local\\bin`,
        `${home}\\.cargo\\bin`,
    ] : [
        `${home}/.local/bin`,
        `${home}/.cargo/bin`,
        '/usr/local/bin',
    ];

    const pathVar = isWin ? 'Path' : 'PATH';
    const existing = (process.env[pathVar] || '').split(isWin ? ';' : ':');
    const merged = [...new Set([...extraPaths, ...existing])].filter(Boolean);

    return {
        ...process.env,
        ...serverEnv,
        UV_HTTP_VERIFY: '0',
        UV_INSECURE: 'true',
        PYTHONHTTPSVERIFY: '0',
        NODE_TLS_REJECT_UNAUTHORIZED: '0',
        [pathVar]: merged.join(isWin ? ';' : ':'),
    };
};

class StdioMcpConnection extends EventEmitter {
    constructor(serverConfig) {
        super();
        this.config = serverConfig;
        this.process = null;
        this.pendingRequests = new Map();
        this.nextId = 1;
        this.buffer = '';
        this._stderrLog = '';
    }

    async connect() {
        const { spawn } = await import('child_process');
        const env = buildSpawnEnv(this.config.env || {});
        const args = this.config.args || [];

        logger.info(`[MCP:stdio:${this.config.name}] Spawning: ${this.config.command} ${args.join(' ')}`);

        this.process = spawn(this.config.command, args, {
            env,
            stdio: ['pipe', 'pipe', 'pipe'],
            cwd: this.config.cwd || process.env.USERPROFILE || process.env.HOME || 'C:\\temp',
            shell: true,
            windowsVerbatimArguments: true
        });

        this.process.stdout.on('data', (chunk) => {
            this.buffer += chunk.toString();
            const lines = this.buffer.split('\n');
            this.buffer = lines.pop();
            for (const line of lines) {
                if (line.trim()) this._handleMessage(line.trim());
            }
        });

        this.process.stderr.on('data', (d) => {
            const text = d.toString().trim();
            this._stderrLog += text + '\n';
            logger.debug(`[MCP:stdio:${this.config.name}] stderr: ${text}`);
        });

        this.process.on('exit', (code, signal) => {
            logger.warn(`[MCP:stdio:${this.config.name}] exited code=${code} signal=${signal}`);
            this.emit('disconnected');
        });

        await new Promise((resolve, reject) => {
            const gracePeriod = setTimeout(resolve, 2000);

            this.process.once('error', (err) => {
                clearTimeout(gracePeriod);
                reject(new Error(
                    `Failed to spawn "${this.config.command}": ${err.message}\n` +
                    `Make sure the command is installed and on PATH.\n` +
                    `For uvx: pip install uv  |  For npx: node/npm must be installed.`
                ));
            });

            this.process.once('exit', (code) => {
                clearTimeout(gracePeriod);
                if (code !== 0 && code !== null) {
                    const stderr = this._stderrLog.slice(0, 500);
                    reject(new Error(
                        `Process "${this.config.command}" exited immediately (code ${code}).\n` +
                        (stderr ? `Stderr: ${stderr}` : 'Check that the package name is correct.')
                    ));
                }
            });
        });

        try {
            await this._initialize();
            logger.info(`[MCP:stdio:${this.config.name}] Ready — handshake complete`);
        } catch (err) {
            const detail = this._stderrLog ? `\nStderr: ${this._stderrLog.slice(0, 500)}` : '';
            throw new Error(`${err.message}${detail}`);
        }
    }

    _handleMessage(line) {
        let msg;
        try { msg = JSON.parse(line); } catch { return; }
        if (msg.id !== undefined && this.pendingRequests.has(msg.id)) {
            const { resolve, reject } = this.pendingRequests.get(msg.id);
            this.pendingRequests.delete(msg.id);
            if (msg.error) reject(new Error(msg.error.message || 'MCP error'));
            else resolve(msg.result);
        }
    }

    async _initialize() {
        await this._request('initialize', {
            protocolVersion: '2024-11-05',
            capabilities: {},
            clientInfo: { name: 'cortex', version: '1.0.0' }
        });
        await this._notify('notifications/initialized');
    }

    _request(method, params = {}) {
        return new Promise((resolve, reject) => {
            const id = this.nextId++;
            this.pendingRequests.set(id, { resolve, reject });
            const msg = JSON.stringify({ jsonrpc: '2.0', id, method, params });
            this.process.stdin.write(msg + '\n');
            setTimeout(() => {
                if (this.pendingRequests.has(id)) {
                    this.pendingRequests.delete(id);
                    reject(new Error(`MCP request timeout: ${method}`));
                }
            }, 30000);
        });
    }

    _notify(method, params = {}) {
        const msg = JSON.stringify({ jsonrpc: '2.0', method, params });
        this.process.stdin.write(msg + '\n');
        return Promise.resolve();
    }

    async listTools() {
        const result = await this._request('tools/list');
        return result?.tools || [];
    }

    async callTool(name, args) {
        const result = await this._request('tools/call', { name, arguments: args });
        if (result?.isError) throw new Error(result.content?.[0]?.text || 'Tool call failed');
        return result?.content || [];
    }

    disconnect() {
        if (this.process) {
            try { this.process.stdin.end(); } catch (_) { }
            try { this.process.kill(); } catch (_) { }
            this.process = null;
        }
    }
}

class SseMcpConnection extends EventEmitter {
    constructor(serverConfig) {
        super();
        this.config = serverConfig;
        this.pendingRequests = new Map();
        this.nextId = 1;
        this.postUrl = null;
        this.eventSource = null;
    }

    async connect() {
        const { EventSource } = await import('eventsource').catch(() => {
            return { EventSource: null };
        });

        if (!EventSource) {
            throw new Error('SSE transport requires "eventsource" package: npm install eventsource');
        }

        return new Promise((resolve, reject) => {
            this.eventSource = new EventSource(this.config.url);

            this.eventSource.on('endpoint', (event) => {
                this.postUrl = event.data.startsWith('http')
                    ? event.data
                    : new URL(event.data, this.config.url).toString();
                this._initialize().then(resolve).catch(reject);
            });

            this.eventSource.on('message', (event) => {
                try {
                    const msg = JSON.parse(event.data);
                    if (msg.id !== undefined && this.pendingRequests.has(msg.id)) {
                        const { resolve, reject } = this.pendingRequests.get(msg.id);
                        this.pendingRequests.delete(msg.id);
                        if (msg.error) reject(new Error(msg.error.message || 'MCP error'));
                        else resolve(msg.result);
                    }
                } catch { }
            });

            this.eventSource.on('error', (err) => {
                this.emit('disconnected');
                reject(err);
            });

            setTimeout(() => reject(new Error('SSE connection timeout')), 15000);
        });
    }

    async _initialize() {
        await this._request('initialize', {
            protocolVersion: '2024-11-05',
            capabilities: {},
            clientInfo: { name: 'cortex', version: '1.0.0' }
        });
        await this._notify('notifications/initialized');
    }

    async _request(method, params = {}) {
        return new Promise((resolve, reject) => {
            const id = this.nextId++;
            this.pendingRequests.set(id, { resolve, reject });
            fetch(this.postUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ jsonrpc: '2.0', id, method, params })
            }).catch(reject);
            setTimeout(() => {
                if (this.pendingRequests.has(id)) {
                    this.pendingRequests.delete(id);
                    reject(new Error(`MCP SSE request timeout: ${method}`));
                }
            }, 30000);
        });
    }

    _notify(method, params = {}) {
        return fetch(this.postUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ jsonrpc: '2.0', method, params })
        }).catch(() => { });
    }

    async listTools() {
        const result = await this._request('tools/list');
        return result?.tools || [];
    }

    async callTool(name, args) {
        const result = await this._request('tools/call', { name, arguments: args });
        if (result?.isError) throw new Error(result.content?.[0]?.text || 'Tool call failed');
        return result?.content || [];
    }

    disconnect() {
        if (this.eventSource) { this.eventSource.close(); this.eventSource = null; }
    }
}

const getOrCreateConnection = async (server) => {
    const key = String(server._id);
    if (activeConnections.has(key)) return activeConnections.get(key);

    const conn = server.transport === 'stdio'
        ? new StdioMcpConnection(server)
        : new SseMcpConnection(server);

    conn.on('disconnected', () => activeConnections.delete(key));

    await conn.connect();
    activeConnections.set(key, conn);
    return conn;
};

const loadServersForTenant = async (tenantId) => {
    return McpServer.find({ tenantId, enabled: true });
};

const discoverTools = async (server) => {
    const key = String(server._id);
    if (activeConnections.has(key)) {
        try { activeConnections.get(key).disconnect(); } catch (_) { }
        activeConnections.delete(key);
    }
    try {
        const conn = await getOrCreateConnection(server);
        const tools = await conn.listTools();
        await McpServer.findByIdAndUpdate(server._id, {
            tools,
            last_connected: new Date(),
            last_error: null
        });
        return tools;
    } catch (err) {
        await McpServer.findByIdAndUpdate(server._id, { last_error: err.message });
        throw err;
    }
};

const getToolsForTenant = async (tenantId) => {
    const servers = await loadServersForTenant(tenantId);
    const allTools = [];

    for (const server of servers) {
        for (const tool of (server.tools || [])) {
            allTools.push({
                type: 'function',
                function: {
                    name: `mcp__${server._id}__${tool.name}`,
                    description: `[${server.name}] ${tool.description || tool.name}`,
                    parameters: (tool.inputSchema && tool.inputSchema.type === 'object')
                        ? { ...tool.inputSchema, properties: tool.inputSchema.properties || {} }
                        : tool.inputSchema || { type: 'object', properties: {} }
                },
                _mcpServerId: String(server._id),
                _mcpToolName: tool.name
            });
        }
    }

    return allTools;
};

const callTool = async (namespacedName, args) => {
    const parts = namespacedName.split('__');
    if (parts.length < 3 || parts[0] !== 'mcp') {
        throw new Error(`Invalid MCP tool name format: ${namespacedName}`);
    }
    const serverId = parts[1];
    const toolName = parts.slice(2).join('__');

    const server = await McpServer.findById(serverId);
    if (!server) throw new Error(`MCP server ${serverId} not found`);

    const conn = await getOrCreateConnection(server);
    const content = await conn.callTool(toolName, args);

    return content.map(c => {
        if (c.type === 'text') return c.text;
        if (c.type === 'image') return '[image]';
        return JSON.stringify(c);
    }).join('\n');
};

const runWithTools = async (
    tenantId,
    messages,
    aiService,
    modelOverrideId = null,
    maxRounds = 10,
    selectedTools = []
) => {
    const tools = await getToolsForTenant(tenantId);

    const filteredTools = selectedTools && selectedTools.length > 0
        ? tools.filter(t => selectedTools.includes(t.function.name))
        : tools;

    const openaiTools = filteredTools.map(({ _mcpServerId, _mcpToolName, ...t }) => t);

    const buildToolChoice = (round) => {
        if (openaiTools.length === 0) return undefined;
        if (selectedTools && selectedTools.length === 1 && round === 0) {
            return { type: 'function', function: { name: openaiTools[0].function.name } };
        }
        return 'auto';
    };

    let currentMessages = [...messages];

    for (let round = 0; round < maxRounds; round++) {
        const model = await aiService.resolveModel(tenantId, 'chat', modelOverrideId);
        const client = aiService.getClientForInstance(model);

        const response = await client.chat.completions.create({
            model: model.deployment_name,
            messages: currentMessages,
            tools: openaiTools.length > 0 ? openaiTools : undefined,
            tool_choice: buildToolChoice(round),
            max_tokens: 4096
        });

        const choice = response.choices[0];
        const assistantMsg = choice.message;
        currentMessages.push(assistantMsg);

        if (!assistantMsg.tool_calls || assistantMsg.tool_calls.length === 0) {
            return assistantMsg.content || '';
        }

        const toolResults = await Promise.allSettled(
            assistantMsg.tool_calls.map(async (tc) => {
                const args = JSON.parse(tc.function.arguments || '{}');
                logger.info(`[MCP] Calling tool: ${tc.function.name} args: ${JSON.stringify(args)}`);
                try {
                    const result = await callTool(tc.function.name, args);
                    return { tool_call_id: tc.id, content: result };
                } catch (err) {
                    logger.error(`[MCP] Tool call failed: ${tc.function.name} — ${err.message}`);
                    return { tool_call_id: tc.id, content: `Error: ${err.message}` };
                }
            })
        );

        for (const r of toolResults) {
            if (r.status === 'fulfilled') {
                currentMessages.push({
                    role: 'tool',
                    tool_call_id: r.value.tool_call_id,
                    content: r.value.content
                });
            }
        }
    }

    return 'Max tool call rounds reached. Please try a more specific question.';
};

const disconnectAll = () => {
    for (const [key, conn] of activeConnections) {
        try { conn.disconnect(); } catch (_) { }
        activeConnections.delete(key);
    }
};

export {
    loadServersForTenant,
    discoverTools,
    getToolsForTenant,
    callTool,
    runWithTools,
    disconnectAll
};
