#!/usr/bin/env node
'use strict';

import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { execSync, spawn } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
process.chdir(ROOT);

const C = {
    reset: '\x1b[0m',
    bold: '\x1b[1m',
    dim: '\x1b[2m',
    green: '\x1b[32m',
    cyan: '\x1b[36m',
    yellow: '\x1b[33m',
    red: '\x1b[31m',
    blue: '\x1b[34m',
    magenta: '\x1b[35m',
};
const c = (color, text) => `${C[color]}${text}${C.reset}`;
const bold = t => c('bold', t);
const dim = t => c('dim', t);

import { createInterface } from 'readline';
function ask(rl, question, defaultVal = '', secret = false) {
    return new Promise(resolve => {
        const hint = defaultVal ? dim(` [${defaultVal}]`) : '';
        process.stdout.write(question + hint + ': ');
        if (secret) {
            const wasRaw = process.stdin.isRaw;
            try { process.stdin.setRawMode(true); } catch (_) { }
            let input = '';
            const onData = (ch) => {
                ch = ch.toString();
                if (ch === '\n' || ch === '\r' || ch === '\u0004') {
                    process.stdin.removeListener('data', onData);
                    try { process.stdin.setRawMode(wasRaw); } catch (_) { }
                    process.stdout.write('\n');
                    resolve(input || defaultVal);
                } else if (ch === '\u0003') {
                    process.exit(0);
                } else if (ch === '\u007f') {
                    input = input.slice(0, -1);
                } else {
                    input += ch;
                }
            };
            process.stdin.resume();
            process.stdin.on('data', onData);
        } else {
            rl.once('line', ans => resolve(ans.trim() || defaultVal));
        }
    });
}

let ENV_PATH = path.join(ROOT, '.env');

function readEnv() {
    if (!fs.existsSync(ENV_PATH)) return {};
    const lines = fs.readFileSync(ENV_PATH, 'utf8').split('\n');
    const env = {};
    for (const line of lines) {
        const m = line.match(/^([^#=]+)=(.*)$/);
        if (m) env[m[1].trim()] = m[2].trim().replace(/^["']|["']$/g, '');
    }
    return env;
}

function writeEnv(values) {
    const existing = readEnv();
    const merged = { ...existing, ...values };
    const content = Object.entries(merged)
        .map(([k, v]) => `${k}=${v.includes(' ') ? `"${v}"` : v}`)
        .join('\n') + '\n';
    fs.writeFileSync(ENV_PATH, content, 'utf8');
}

function isConfigured() {
    const env = readEnv();
    return !!(env.MONGODB_URI && env.JWT_SECRET && env.ENCRYPTION_KEY);
}

function printBanner() {
    console.log('');
    console.log(c('cyan', bold('  ██████╗ ██████╗ ██████╗ ████████╗███████╗██╗  ██╗')));
    console.log(c('cyan', bold('  ██╔════╝██╔═══██╗██╔══██╗╚══██╔══╝██╔════╝╚██╗██╔╝')));
    console.log(c('cyan', bold('  ██║     ██║   ██║██████╔╝   ██║   █████╗   ╚███╔╝ ')));
    console.log(c('cyan', bold('  ██║     ██║   ██║██╔══██╗   ██║   ██╔══╝   ██╔██╗ ')));
    console.log(c('cyan', bold('  ╚██████╗╚██████╔╝██║  ██║   ██║   ███████╗██╔╝ ██╗')));
    console.log(c('cyan', bold('   ╚═════╝ ╚═════╝ ╚═╝  ╚═╝   ╚═╝   ╚══════╝╚═╝  ╚═╝')));
    console.log('');
    console.log(c('blue', '  AI Orchestration Platform') + dim('  —  Multi-tenant · MCP · RAG · Databases'));
    console.log('');
}

function checkNode() {
    const [major] = process.versions.node.split('.').map(Number);
    if (major < 18) {
        console.error(c('red', `✗ Cortex requires Node.js 18+. You have Node ${process.version}.`));
        console.error(dim('  Download from https://nodejs.org'));
        process.exit(1);
    }
}

function ensureDeps() {
    const nm = path.join(ROOT, 'node_modules');
    if (!fs.existsSync(nm)) {
        console.log(c('yellow', '  Installing dependencies…'));
        try {
            execSync('npm install --production', { cwd: ROOT, stdio: 'inherit' });
        } catch {
            console.error(c('red', '  ✗ npm install failed. Make sure npm is available.'));
            process.exit(1);
        }
    }
}

function ensureBuild() {
    const dist = path.join(ROOT, 'dist');
    if (!fs.existsSync(dist)) {
        console.log(c('yellow', '  Building frontend (first run, ~30s)…'));
        try {
            execSync('npm run build 2>&1', { cwd: ROOT, stdio: 'inherit', env: { ...process.env } });
        } catch {
            console.error(c('red', '  ✗ Frontend build failed.'));
            process.exit(1);
        }
    }
}

async function runSetup(rl) {
    console.log(bold('  ── First-time Setup ──────────────────────────────────────'));
    console.log('');
    console.log('  Cortex needs a few details to get started.');
    console.log(dim('  Press Enter to accept defaults shown in [brackets].'));
    console.log('');

    const PORT = await ask(rl, c('cyan', '  Server port'), '5000');
    console.log('');

    console.log(bold('  MongoDB'));
    console.log(dim('  Local: mongodb://localhost:27017/cortex'));
    console.log(dim('  Cloud: mongodb+srv://user:pass@cluster.mongodb.net/cortex'));
    const MONGODB_URI = await ask(rl, c('cyan', '  MongoDB URI'), 'mongodb://localhost:27017/cortex');
    console.log('');

    console.log(bold('  Security'));
    const JWT_SECRET = await ask(rl, c('cyan', '  JWT secret'), generateSecret(48));
    const ENCRYPTION_KEY = await ask(rl, c('cyan', '  Encryption key (32 chars)'), generateSecret(32).slice(0, 32));
    console.log('');

    console.log(bold('  OpenAI / Azure OpenAI'));
    console.log(dim('  You can configure AI instances via the Admin panel after launch.'));
    console.log(dim('  Leave blank to configure later.'));
    const OPENAI_API_KEY = await ask(rl, c('cyan', '  OpenAI API key (optional)'), '');
    const AZURE_OPENAI_API_KEY = await ask(rl, c('cyan', '  Azure OpenAI key (optional)'), '');
    const AZURE_OPENAI_ENDPOINT = await ask(rl, c('cyan', '  Azure OpenAI endpoint (optional)'), '');
    console.log('');

    console.log(bold('  ChromaDB (Vector store for documents)'));
    const CHROMA_URL = await ask(rl, c('cyan', '  ChromaDB URL'), 'http://localhost:8000');
    console.log('');

    const values = {
        PORT,
        MONGODB_URI,
        JWT_SECRET,
        ENCRYPTION_KEY,
        NODE_ENV: 'production',
        CLIENT_URL: `http://localhost:${PORT}`,
        ...(OPENAI_API_KEY && { OPENAI_API_KEY }),
        ...(AZURE_OPENAI_API_KEY && { AZURE_OPENAI_API_KEY }),
        ...(AZURE_OPENAI_ENDPOINT && { AZURE_OPENAI_ENDPOINT }),
        CHROMA_URL,
    };

    writeEnv(values);
    console.log(c('green', '  ✓ Configuration saved to .env'));
    console.log('');

    console.log(bold('  Creating default admin account'));
    const ADMIN_EMAIL = await ask(rl, c('cyan', '  Admin email'), 'admin@example.com');
    const ADMIN_PASSWORD = await ask(rl, c('cyan', '  Admin password'), '', true);
    console.log('');

    if (ADMIN_EMAIL && ADMIN_PASSWORD) {
        writeEnv({ ADMIN_EMAIL, ADMIN_PASSWORD });
    }

    return parseInt(PORT, 10);
}

function generateSecret(len = 48) {
    try {
        return crypto.randomBytes(len).toString('base64').slice(0, len);
    } catch {
        return 'change-this-secret-' + Math.random().toString(36).slice(2);
    }
}

function startServer(port) {
    const env = readEnv();
    const PORT = port || parseInt(env.PORT || '5000', 10);
    const url = `http://localhost:${PORT}`;

    console.log(c('green', `  ✓ Starting Cortex on ${bold(url)}`));
    console.log(dim(`  Press Ctrl+C to stop.`));
    console.log('');

    const platform = process.platform;
    const open = platform === 'win32' ? 'start' : platform === 'darwin' ? 'open' : 'xdg-open';
    setTimeout(() => {
        try { execSync(`${open} ${url}`, { stdio: 'ignore' }); } catch (_) { }
    }, 2500);

    const child = spawn(process.execPath, [path.join(ROOT, 'index.js')], {
        env: { ...process.env, ...readEnv(), NODE_ENV: 'production' },
        stdio: 'inherit',
        cwd: ROOT,
    });

    child.on('exit', (code) => process.exit(code ?? 0));
    process.on('SIGINT', () => { child.kill('SIGINT'); });
    process.on('SIGTERM', () => { child.kill('SIGTERM'); });
}

async function main() {
    const args = process.argv.slice(2);
    const cmd = args[0];

    const envFlagIdx = args.indexOf('--env');
    if (envFlagIdx !== -1) {
        const envArg = args[envFlagIdx + 1];
        if (!envArg || envArg.startsWith('-')) {
            console.error(c('red', '  ✗ --env requires a file path (e.g. --env .env.production)'));
            process.exit(1);
        }
        ENV_PATH = path.resolve(process.cwd(), envArg);
        console.log(dim(`  Using env file: ${ENV_PATH}`));
    }

    checkNode();
    printBanner();

    if (cmd === '--help' || cmd === '-h') {
        console.log('  Usage:');
        console.log(`    ${bold('npx cortex-ai')}            Start Cortex (setup wizard on first run)`);
        console.log(`    ${bold('npx cortex-ai setup')}       Re-run the setup wizard`);
        console.log(`    ${bold('npx cortex-ai build')}       Rebuild the frontend`);
        console.log(`    ${bold('npx cortex-ai --port 3000')} Start on a custom port`);
        console.log(`    ${bold('npx cortex-ai --version')}   Show version`);
        console.log(`    ${bold('npx cortex-ai --env .env.prod')} Use a custom env file`);
        console.log('');
        process.exit(0);
    }

    if (cmd === '--version' || cmd === '-v') {
        const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
        console.log(`  Cortex v${pkg.version}`);
        process.exit(0);
    }

    ensureDeps();

    const rl = createInterface({ input: process.stdin, output: process.stdout });

    let port;

    if (cmd === 'setup' || !isConfigured()) {
        if (!isConfigured()) {
            console.log(c('yellow', '  No .env found — running setup wizard.'));
        }
        port = await runSetup(rl);
    }

    rl.close();

    if (cmd === 'build') {
        ensureBuild();
        console.log(c('green', '  ✓ Build complete.'));
        process.exit(0);
    }

    const portFlagIdx = args.indexOf('--port');
    if (portFlagIdx !== -1) port = parseInt(args[portFlagIdx + 1], 10);

    ensureBuild();

    const env = readEnv();
    Object.assign(process.env, env);

    startServer(port);
}

main().catch(err => {
    console.error(c('red', `\n  ✗ Error: ${err.message}`));
    process.exit(1);
});
