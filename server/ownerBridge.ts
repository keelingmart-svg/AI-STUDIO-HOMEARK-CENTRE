import {spawn} from 'node:child_process';
import {existsSync} from 'node:fs';
import {homedir} from 'node:os';
import path from 'node:path';
import readline from 'node:readline';
import type {Request, Response} from 'express';

const bridgeCommand = ['python3', '-IB', '/home/mart/.local/state/homeark-ark051/bridge.py', 'relay'];
const metricsCommand = ['python3', '-I', '-B', '-'];
const modes = ['chat', 'wiki', 'kit', 'water'] as const;
type Mode = (typeof modes)[number];

const hostMetrics =
  "import time,shutil,subprocess\ndef cpu():\n    values=list(map(int,open('/proc/stat').readline().split()[1:9]))\n    return sum(values),values[3]+values[4]\ndef pct(used,total):\n    return round(100*used/total)\nt,i=cpu()\ntime.sleep(1)\nu,j=cpu()\nmem={s.split(':')[0]:int(s.split()[1]) for s in open('/proc/meminfo')}\ndisk=shutil.disk_usage('/')\ngpu=-1\ntry:\n    gpu=int(subprocess.check_output(['/usr/bin/nvidia-smi','-i','0','--query-gpu=utilization.gpu','--format=csv,noheader,nounits'],timeout=3,stderr=subprocess.DEVNULL).strip())\nexcept (OSError,ValueError,subprocess.SubprocessError):\n    pass\nprint('HA1',pct(u-t-j+i,u-t),gpu,pct(mem['MemTotal']-mem['MemAvailable'],mem['MemTotal']),pct(disk.used,disk.total))\n";

export function isOwnerBridgeAvailable(): boolean {
  if (!process.env.HOMEARK_DESKTOP_ASSETS || process.platform !== 'win32') {
    return false;
  }
  const ssh = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'OpenSSH', 'ssh.exe');
  const key = path.join(homedir(), '.ssh', 'homeark_ed25519');
  return existsSync(ssh) && existsSync(key);
}

function sshProcess(command: string[], signal: AbortSignal) {
  if (!process.env.HOMEARK_DESKTOP_ASSETS || process.platform !== 'win32') {
    throw new Error('Requires Windows desktop. Open HomeArk Command on Windows to use the private connection.');
  }
  const ssh = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'OpenSSH', 'ssh.exe');
  const key = path.join(homedir(), '.ssh', 'homeark_ed25519');
  if (!existsSync(ssh) || !existsSync(key)) {
    throw new Error('Windows OpenSSH or the existing HomeArk key is missing on this account.');
  }
  const child = spawn(
    ssh,
    [
      '-T',
      '-F',
      'none',
      '-o',
      'BatchMode=yes',
      '-o',
      'IdentitiesOnly=yes',
      '-o',
      'StrictHostKeyChecking=yes',
      '-o',
      'UpdateHostKeys=no',
      '-o',
      'ConnectTimeout=6',
      '-o',
      'HostKeyAlias=192.168.1.210',
      '-i',
      key,
      'mart@100.89.5.69',
      ...command,
    ],
    {windowsHide: true, signal}
  );
  child.stdin.on('error', () => {});
  child.stderr.resume();
  const exit = new Promise<number | null>((resolve) => {
    child.on('error', () => resolve(null));
    child.on('close', resolve);
  });
  return {child, exit};
}

export async function ownerTurn(req: Request, res: Response, open = sshProcess) {
  const {mode, title = '', text, history = []} = req.body ?? {};
  if (
    !modes.includes(mode as Mode) ||
    typeof text !== 'string' ||
    !text.trim() ||
    text.length > 900 ||
    typeof title !== 'string' ||
    title.length > 100 ||
    (mode === 'wiki' && title.trim().length < 2) ||
    !Array.isArray(history) ||
    ![0, 2, 4].includes(history.length) ||
    history.some((entry) => typeof entry !== 'string' || entry.length > 650)
  ) {
    res.status(400).json({error: 'Enter a message and, for Wikipedia, the article title.'});
    return;
  }

  const stop = new AbortController();
  res.on('close', () => stop.abort());
  const timeout = setTimeout(() => stop.abort(), 270_000);
  const send = (event: object) => res.write('data: ' + JSON.stringify(event) + '\n\n');
  try {
    const {child, exit} = open(bridgeCommand, stop.signal);
    const lines = readline.createInterface({input: child.stdout, crlfDelay: Infinity});
    child.stdin.end(
      JSON.stringify({mode, title, text, history: mode === 'chat' ? history : []}) + '\n'
    );
    let sequence = 0;
    let stream = '';
    let complete = false;
    let cited = false;
    let length = 0;
    for await (const line of lines) {
      if (complete || line.length > 32768 || sequence > 2050) throw new Error();
      const frame = JSON.parse(line);
      if (
        frame.v !== 1 ||
        typeof frame.stream !== 'string' ||
        !frame.stream ||
        frame.seq !== sequence ||
        (sequence > 0 && frame.stream !== stream)
      ) {
        throw new Error();
      }
      const data = frame.data ?? {};
      if (sequence === 0) {
        if (frame.type !== 'job.status' || data.status !== 'running') throw new Error();
        stream = frame.stream;
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.flushHeaders();
      } else if (frame.type === 'ark.source' && mode !== 'chat' && !cited && !length) {
        if (
          typeof data.title !== 'string' ||
          data.title.length > 200 ||
          typeof data.localId !== 'string' ||
          !/^(?:zim|doc)-[a-f0-9]{16}$/.test(data.localId)
        ) {
          throw new Error();
        }
        cited = true;
        send({type: 'source', title: data.title, localId: data.localId});
      } else if (frame.type === 'ark.delta' && typeof data.text === 'string') {
        length += data.text.length;
        if (length > 8192) throw new Error();
        send({type: 'delta', text: data.text});
      } else if (frame.type === 'job.status' && data.status === 'complete' && length > 0) {
        complete = true;
      } else {
        throw new Error();
      }
      sequence++;
    }
    if ((await exit) !== 0 || !complete) throw new Error();
    send({type: 'done'});
    res.end();
  } catch (error) {
    if (res.destroyed || res.writableEnded) return;
    const detail =
      error instanceof Error &&
      !res.headersSent &&
      (error.message.startsWith('Windows OpenSSH') || error.message.startsWith('Requires Windows desktop'))
        ? error.message
        : 'The private A.R.K. connection did not finish. Check Tailscale and your existing SSH access, or open Open WebUI.';
    if (res.headersSent) {
      send({type: 'error', error: detail});
      res.end();
    } else {
      res.status(503).json({error: detail});
    }
  } finally {
    clearTimeout(timeout);
    stop.abort();
  }
}

export async function readMetrics(_req: Request, res: Response, open = sshProcess) {
  const stop = new AbortController();
  res.on('close', () => stop.abort());
  const timeout = setTimeout(() => stop.abort(), 14_000);
  try {
    const {child, exit} = open(metricsCommand, stop.signal);
    child.stdin.end(hostMetrics);
    let output = '';
    for await (const data of child.stdout) {
      output += data.toString();
      if (output.length > 200) throw new Error();
    }
    const parsed = /^HA1 (\d{1,3}) (-1|\d{1,3}) (\d{1,3}) (\d{1,3})$/.exec(output.trim());
    if ((await exit) !== 0 || !parsed) throw new Error();
    const [cpu, gpu, ram, disk] = parsed.slice(1).map(Number);
    if ([cpu, gpu, ram, disk].some((value) => value > 100)) throw new Error();
    res.json({cpu, gpu: gpu === -1 ? null : gpu, ram, disk, checkedAt: new Date().toISOString()});
  } catch (error) {
    if (!res.destroyed) {
      const message =
        error instanceof Error && error.message.startsWith('Requires Windows desktop')
          ? error.message
          : 'Could not read HomeArk over the existing SSH connection.';
      res.status(503).json({error: message});
    }
  } finally {
    clearTimeout(timeout);
    stop.abort();
  }
}
