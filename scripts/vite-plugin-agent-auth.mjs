import { execFile, spawn } from 'child_process';
import { existsSync, readFileSync, unlinkSync } from 'fs';
import { homedir, tmpdir } from 'os';
import { join } from 'path';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

function runCliWithStdin(exe, args, stdinText, removeEnv = [], timeoutMs = 120000) {
  return new Promise((resolve) => {
    const env = { ...process.env };
    for (const k of removeEnv) delete env[k];
    const child = spawn(exe, args, {
      env,
      windowsHide: true,
      shell: exe.toLowerCase().endsWith('.cmd'),
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        try { child.kill(); } catch {}
        resolve({ ok: false, stdout, stderr: stderr || 'Timeout ejecutando CLI' });
      }
    }, timeoutMs);

    child.stdout?.on('data', (d) => { stdout += d.toString(); });
    child.stderr?.on('data', (d) => { stderr += d.toString(); });
    child.on('error', (err) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ ok: false, stdout, stderr: err?.message || String(err) });
      }
    });
    child.on('close', (code) => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        resolve({ ok: code === 0, stdout, stderr });
      }
    });
    try {
      if (stdinText) child.stdin.write(stdinText);
      child.stdin.end();
    } catch {}
  });
}

function findExecutable(names, extraPaths = []) {
  const pathDirs = (process.env.PATH || '').split(process.platform === 'win32' ? ';' : ':').filter(Boolean);
  for (const p of extraPaths) {
    if (p && existsSync(p)) return p;
  }
  for (const dir of pathDirs) {
    for (const n of names) {
      const candidate = join(dir, n);
      if (existsSync(candidate)) return candidate;
    }
  }
  return '';
}

function readJsonSafe(filePath) {
  try {
    if (!existsSync(filePath)) return null;
    return JSON.parse(readFileSync(filePath, 'utf8'));
  } catch {
    return null;
  }
}

function hasMcpEntry(filePath, key, entryName) {
  const data = readJsonSafe(filePath);
  return Boolean(data && data[key] && data[key][entryName]);
}

function readCodexCachedModels(home) {
  const cache = readJsonSafe(join(home, '.codex', 'models_cache.json'));
  if (!cache || !Array.isArray(cache.models)) return [];
  return cache.models
    .filter((m) => m && typeof m.slug === 'string' && m.visibility !== 'hidden')
    .map((m) => m.slug);
}

async function runCliCapture(exe, args, removeEnv = [], timeoutMs = 15000) {
  const env = { ...process.env };
  for (const k of removeEnv) delete env[k];
  try {
    const { stdout, stderr } = await execFileAsync(exe, args, {
      env,
      timeout: timeoutMs,
      maxBuffer: 4 * 1024 * 1024,
      windowsHide: true,
      shell: exe.toLowerCase().endsWith('.cmd'),
    });
    return { ok: true, stdout: String(stdout || ''), stderr: String(stderr || '') };
  } catch (e) {
    return {
      ok: false,
      stdout: String(e?.stdout || ''),
      stderr: String(e?.stderr || e?.message || ''),
    };
  }
}

async function detectAllAgentsAuth() {
  const home = homedir();
  const appdata = process.env.APPDATA || home;
  const localappdata = process.env.LOCALAPPDATA || home;

  // 1. Claude Code CLI
  const claudeExe = findExecutable(['claude.exe', 'claude.cmd', 'claude'], [
    join(home, '.local', 'bin', 'claude.exe'),
    join(appdata, 'npm', 'claude.cmd'),
  ]);
  let claudeLogged = false;
  let claudeLabel = '';
  if (claudeExe) {
    const res = await runCliCapture(claudeExe, ['auth', 'status'], ['ANTHROPIC_API_KEY']);
    const txt = res.stdout.trim();
    try {
      const j = JSON.parse(txt);
      claudeLogged = Boolean(j.loggedIn);
      if (claudeLogged) {
        claudeLabel = j.email && j.subscriptionType
          ? `${j.email} (${j.subscriptionType})`
          : j.email || 'claude.ai OAuth';
      }
    } catch {
      if (txt.toLowerCase().includes('logged')) {
        claudeLogged = true;
        claudeLabel = 'claude.ai OAuth';
      }
    }
  }
  const claudeMcp =
    hasMcpEntry(join(home, '.claude.json'), 'mcpServers', 'omni-ia-game') ||
    hasMcpEntry(join(appdata, 'Claude', 'claude_desktop_config.json'), 'mcpServers', 'omni-ia-game');

  // 2. ChatGPT / OpenAI Codex CLI
  const codexExe = findExecutable(['codex.exe', 'codex.cmd', 'codex'], [
    join(localappdata, 'Programs', 'OpenAI', 'Codex', 'bin', 'codex.exe'),
    join(appdata, 'npm', 'codex.cmd'),
  ]);
  let codexLogged = false;
  let codexLabel = '';
  if (codexExe) {
    const res = await runCliCapture(codexExe, ['login', 'status'], ['OPENAI_API_KEY', 'CODEX_API_KEY']);
    const txt = `${res.stdout} ${res.stderr}`.trim();
    if (txt.toLowerCase().includes('logged in')) {
      codexLogged = true;
      codexLabel = txt.split(/\r?\n/)[0].trim() || 'ChatGPT OAuth';
    }
  }
  if (!codexLogged && existsSync(join(home, '.codex', 'auth.json'))) {
    codexLogged = true;
    codexLabel = 'ChatGPT OAuth (.codex/auth.json)';
  }
  let codexMcp = false;
  try {
    const toml = readFileSync(join(home, '.codex', 'config.toml'), 'utf8');
    codexMcp = toml.includes('omni-ia-game');
  } catch {}

  // 3. Antigravity / Gemini CLI
  const agyExe = findExecutable(['agy.exe', 'agy.cmd', 'agy', 'gemini.exe', 'gemini.cmd', 'gemini']);
  const agConfig = join(home, '.gemini', 'antigravity', 'mcp_config.json');
  const agUserMcp = join(appdata, 'Antigravity', 'User', 'mcp.json');
  const agInstalled = Boolean(agyExe) || existsSync(agConfig) || existsSync(agUserMcp);
  const agOauth = existsSync(join(home, '.gemini', 'oauth_creds.json')) || existsSync(agConfig);
  const agMcp =
    hasMcpEntry(agConfig, 'mcpServers', 'omni-ia-game') ||
    hasMcpEntry(agUserMcp, 'servers', 'omni-ia-game');

  return {
    claude: {
      installed: Boolean(claudeExe),
      executable: claudeExe,
      logged_in: claudeLogged,
      account_label: claudeLabel,
      mcp_connected: claudeMcp,
      models: ['claude-opus-4-6', 'claude-sonnet-4-6', 'claude-haiku-4-5', 'claude-sonnet-4-5'],
    },
    codex: {
      installed: Boolean(codexExe),
      executable: codexExe,
      logged_in: codexLogged,
      account_label: codexLabel,
      mcp_connected: codexMcp,
      models: readCodexCachedModels(home),
    },
    antigravity: {
      installed: agInstalled,
      executable: agyExe || agConfig,
      logged_in: agOauth,
      account_label: agMcp ? 'Antigravity IDE + MCP' : agOauth ? 'Antigravity / Gemini OAuth' : '',
      mcp_connected: agMcp,
      models: ['gemini-2.5-pro', 'gemini-2.5-flash', 'gemini-2.0-flash'],
    },
  };
}

function readBody(req) {
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => { data += c; });
    req.on('end', () => {
      try { resolve(data ? JSON.parse(data) : {}); } catch { resolve({}); }
    });
  });
}

export function agentAuthBridge() {
  return {
    name: 'omni-agent-auth-bridge',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__agent-auth', async (req, res, next) => {
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        try {
          if (req.url === '/status' && req.method === 'GET') {
            const status = await detectAllAgentsAuth();
            res.end(JSON.stringify(status));
            return;
          }

          if (req.url === '/login' && req.method === 'POST') {
            const body = await readBody(req);
            const provider = String(body.provider || '');
            const home = homedir();
            const appdata = process.env.APPDATA || home;
            const localappdata = process.env.LOCALAPPDATA || home;

            if (provider.includes('claude')) {
              const exe = findExecutable(['claude.exe', 'claude.cmd', 'claude'], [
                join(home, '.local', 'bin', 'claude.exe'),
                join(appdata, 'npm', 'claude.cmd'),
              ]);
              if (!exe) throw new Error('Claude Code CLI no encontrado en este equipo.');
              spawn(exe, ['auth', 'login'], { detached: true, stdio: 'ignore', shell: exe.endsWith('.cmd') }).unref();
              res.end(JSON.stringify({ ok: true, message: 'Abriendo inicio de sesión de Claude Code en tu navegador...' }));
              return;
            }
            if (provider.includes('codex') || provider.includes('openai')) {
              const exe = findExecutable(['codex.exe', 'codex.cmd', 'codex'], [
                join(localappdata, 'Programs', 'OpenAI', 'Codex', 'bin', 'codex.exe'),
                join(appdata, 'npm', 'codex.cmd'),
              ]);
              if (!exe) throw new Error('Codex CLI no encontrado en este equipo.');
              spawn(exe, ['login'], { detached: true, stdio: 'ignore', shell: exe.endsWith('.cmd') }).unref();
              res.end(JSON.stringify({ ok: true, message: 'Abriendo inicio de sesión de ChatGPT / Codex en tu navegador...' }));
              return;
            }
            if (provider.includes('gemini') || provider.includes('antigravity')) {
              const exe = findExecutable(['gemini.exe', 'gemini.cmd', 'gemini', 'agy.exe', 'agy.cmd', 'agy']);
              if (!exe) throw new Error('Gemini / Antigravity CLI no encontrado en este equipo.');
              spawn(exe, [], { detached: true, stdio: 'ignore', shell: exe.endsWith('.cmd') }).unref();
              res.end(JSON.stringify({ ok: true, message: 'Abriendo Gemini / Antigravity CLI...' }));
              return;
            }
            throw new Error(`Proveedor no soportado: ${provider}`);
          }

          if (req.url === '/prompt' && req.method === 'POST') {
            const body = await readBody(req);
            const provider = String(body.provider || '');
            const prompt = String(body.prompt || '');
            const systemInstruction = String(body.systemPrompt || body.systemInstruction || '');
            const model = String(body.model || '');
            const fullPrompt = systemInstruction ? `${systemInstruction}\n\n---\n\n${prompt}` : prompt;
            const home = homedir();
            const appdata = process.env.APPDATA || home;
            const localappdata = process.env.LOCALAPPDATA || home;

            if (provider.includes('claude')) {
              const exe = findExecutable(['claude.exe', 'claude.cmd', 'claude'], [
                join(home, '.local', 'bin', 'claude.exe'),
                join(appdata, 'npm', 'claude.cmd'),
              ]);
              if (!exe) throw new Error('Claude Code CLI no encontrado.');
              const args = [
                '-p',
                '--output-format', 'text',
                '--strict-mcp-config',
                '--mcp-config', '{"mcpServers":{}}',
                '--tools', '',
              ];
              if (model) args.push('--model', model);
              const out = await runCliWithStdin(exe, args, fullPrompt, ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'CODEX_API_KEY'], 120000);
              if (!out.ok && !out.stdout.trim()) throw new Error(out.stderr || 'Error ejecutando Claude CLI');
              res.end(JSON.stringify({ ok: true, text: out.stdout.trim() }));
              return;
            }
            if (provider.includes('codex') || provider.includes('openai')) {
              const exe = findExecutable(['codex.exe', 'codex.cmd', 'codex'], [
                join(localappdata, 'Programs', 'OpenAI', 'Codex', 'bin', 'codex.exe'),
                join(appdata, 'npm', 'codex.cmd'),
              ]);
              if (!exe) throw new Error('Codex CLI no encontrado.');
              const outFile = join(tmpdir(), `omni_web_codex_${Date.now()}.txt`);
              const args = [
                'exec',
                '--skip-git-repo-check',
                '-c', 'model_reasoning_effort="low"',
                '--output-last-message', outFile,
              ];
              if (model) args.push('--model', model);
              args.push('-');
              const out = await runCliWithStdin(exe, args, fullPrompt, ['OPENAI_API_KEY', 'CODEX_API_KEY', 'ANTHROPIC_API_KEY'], 120000);
              let fileText = '';
              try {
                if (existsSync(outFile)) {
                  fileText = readFileSync(outFile, 'utf8');
                  unlinkSync(outFile);
                }
              } catch {}
              const finalText = fileText.trim() || out.stdout.trim();
              if (!out.ok && !finalText) throw new Error(out.stderr || 'Error ejecutando Codex CLI');
              res.end(JSON.stringify({ ok: true, text: finalText }));
              return;
            }
            if (provider.includes('gemini') || provider.includes('antigravity')) {
              const isGemini = provider === 'gemini-cli';
              const exe = isGemini
                ? findExecutable(['gemini.exe', 'gemini.cmd', 'gemini'], [join(appdata, 'npm', 'gemini.cmd')])
                : findExecutable(['gemini.exe', 'gemini.cmd', 'gemini', 'agy.exe', 'agy.cmd', 'agy'], [join(appdata, 'npm', 'gemini.cmd')]);
              if (!exe) {
                throw new Error(
                  isGemini
                    ? 'Gemini CLI no está instalado en este equipo (npm install -g @google/gemini-cli).'
                    : "Antigravity opera como IDE/MCP conectado (no se encontró CLI headless 'gemini'/'agy' en el PATH). Usa Claude o ChatGPT/Codex en Fénix, o controla Omni-IA desde Antigravity vía MCP."
                );
              }
              const args = ['-p'];
              if (model && exe.toLowerCase().includes('gemini')) args.push('--model', model);
              const out = await runCliWithStdin(exe, args, fullPrompt, ['GEMINI_API_KEY', 'GOOGLE_API_KEY'], 120000);
              if (!out.ok && !out.stdout.trim()) throw new Error(out.stderr || 'Error ejecutando Gemini/Antigravity CLI');
              res.end(JSON.stringify({ ok: true, text: out.stdout.trim() }));
              return;
            }
            throw new Error(`Proveedor CLI no soportado: ${provider}`);
          }

          next();
        } catch (err) {
          res.statusCode = 400;
          res.end(JSON.stringify({ ok: false, error: err?.message || String(err) }));
        }
      });
    },
  };
}
