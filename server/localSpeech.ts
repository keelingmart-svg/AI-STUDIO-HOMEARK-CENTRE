import {spawn, type ChildProcessWithoutNullStreams} from 'node:child_process';
import {existsSync} from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import type {Express, Request, Response} from 'express';

interface ActiveVoiceRun {
  child: ChildProcessWithoutNullStreams;
  recording: boolean;
  finished: boolean;
}

let active: ActiveVoiceRun | undefined;

function getVoicePaths() {
  const root = process.env.HOMEARK_VOICE_ROOT || '';
  const python = path.join(root, 'runtime', 'python.exe');
  const worker = path.join(root, 'speech.py');
  const desktopRoot = process.env.HOMEARK_DESKTOP_ASSETS
    ? path.dirname(process.env.HOMEARK_DESKTOP_ASSETS)
    : path.resolve(process.cwd(), 'desktop');
  const meter = path.join(desktopRoot, 'meter.py');
  return {root, python, worker, meter};
}

export function isLocalVoiceAvailable(): boolean {
  const {root, python, worker} = getVoicePaths();
  return Boolean(
    process.env.HOMEARK_DESKTOP_ASSETS &&
      root &&
      existsSync(python) &&
      existsSync(worker)
  );
}

function start(mode: string, res: Response, recording: boolean) {
  if (!isLocalVoiceAvailable()) {
    res.status(503).json({
      error: process.env.HOMEARK_DESKTOP_ASSETS
        ? 'The local HomeArk voice runtime is unavailable on this PC.'
        : 'Requires Windows desktop. Local voice capture and synthesis run on Windows 11.',
    });
    return;
  }
  if (active) {
    res
      .status(409)
      .json({error: 'A voice operation is already running. Stop it before starting another.'});
    return;
  }
  const {root, python, worker, meter} = getVoicePaths();
  const meterArgs = !recording && existsSync(meter) ? [meter] : [];
  const child = spawn(
    python,
    ['-IB', ...meterArgs, worker, mode, String(process.pid), '1.00'],
    {cwd: root, windowsHide: true}
  );
  const current: ActiveVoiceRun = {child, recording, finished: false};
  active = current;
  const timer = setTimeout(() => child.kill(), recording ? 100_000 : 70_000);
  child.stderr.resume();
  child.stdin.on('error', () => {});
  res.on('close', () => {
    if (!res.writableEnded) child.kill();
  });
  const closed = new Promise<boolean>((resolve) => {
    child.on('error', () => resolve(false));
    child.on('close', (code) => resolve(code === 0));
  }).then((success) => {
    clearTimeout(timer);
    if (active === current) active = undefined;
    return success;
  });
  return {child, closed};
}

async function record(req: Request, res: Response) {
  const mode = req.body?.engine;
  if (mode !== 'listen' && mode !== 'whisper' && mode !== 'check') {
    res.sendStatus(400);
    return;
  }
  const run = start(mode, res, true);
  if (!run) return;
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.flushHeaders();
  try {
    for await (const line of readline.createInterface({
      input: run.child.stdout,
      crlfDelay: Infinity,
    })) {
      if (line.length > 4000) throw new Error();
      const message = JSON.parse(line);
      if (typeof message !== 'string') throw new Error();
      if (res.destroyed) return;
      res.write(JSON.stringify({message}) + '\n');
    }
    const success = await run.closed;
    if (!res.destroyed) res.end(JSON.stringify({complete: success}) + '\n');
  } catch {
    run.child.kill();
    if (!res.destroyed) res.end(JSON.stringify({complete: false}) + '\n');
  }
}

async function play(req: Request, res: Response) {
  const {voice, text} = req.body ?? {};
  if (
    ![24, 25, 26, 27].includes(voice) ||
    typeof text !== 'string' ||
    !text.trim() ||
    text.length > 1200
  ) {
    res.sendStatus(400);
    return;
  }
  const run = start(String(voice), res, false);
  if (!run) return;
  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.flushHeaders();
  const lines = readline.createInterface({input: run.child.stdout, crlfDelay: Infinity});
  lines.on('line', (line) => {
    if (res.destroyed || line.length > 100) return;
    try {
      const value = JSON.parse(line)?.level;
      if (Number.isFinite(value) && value >= 0 && value <= 1) {
        res.write(JSON.stringify({level: value}) + '\n');
      }
    } catch {
      // Ignore non-level lines
    }
  });
  run.child.stdin.end(JSON.stringify(text) + '\n');
  const success = await run.closed;
  if (!res.destroyed) res.end(JSON.stringify({complete: success}) + '\n');
}

export function addLocalSpeech(app: Express) {
  app.get('/api/voice/status', (_req: Request, res: Response) =>
    res.json({
      available: isLocalVoiceAvailable(),
      defaultVoiceId: 24,
      voices: [
        {id: 24, label: 'Daniel'},
        {id: 25, label: 'Fable'},
        {id: 26, label: 'George (Kokoro)'},
        {id: 27, label: 'Lewis'},
      ],
    })
  );
  app.post('/api/voice/record', record);
  app.post('/api/voice/play', play);
  app.post('/api/voice/done', (_req: Request, res: Response) => {
    if (!active?.recording || active.finished) {
      res.sendStatus(409);
      return;
    }
    active.finished = true;
    active.child.stdin.write('done\n');
    res.sendStatus(204);
  });
}
