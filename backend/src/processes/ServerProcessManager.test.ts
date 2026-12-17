import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { computeDirectorySizeAsync, createYarnCompatibilityShimSource, formatVfxConsoleLine, signalProcessTree } from './ServerProcessManager';

test('computeDirectorySizeAsync sums nested files cleanly and handles missing directories', async () => {
    assert.equal(await computeDirectorySizeAsync(path.join(os.tmpdir(), 'definitely-missing-dir-xyz')), 0);

    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ptero-size-'));
    try {
        fs.mkdirSync(path.join(tmpDir, 'world', 'region'), { recursive: true });
        fs.writeFileSync(path.join(tmpDir, 'server.jar'), Buffer.alloc(1024, 1));
        fs.writeFileSync(path.join(tmpDir, 'world', 'region', 'r.0.0.mca'), Buffer.alloc(2048, 2));
        const total = await computeDirectorySizeAsync(tmpDir);
        assert.equal(total, 3072);
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
});

test('formatVfxConsoleLine keeps application messages clean for frontend terminal styling', () => {
    const message = 'Server marked as running!';
    assert.equal(formatVfxConsoleLine(message), message);
});

test('signalProcessTree kills nested custom-script processes in a detached process group', async (t) => {
    if (process.platform !== 'linux') {
        t.skip('process-group regression test requires Linux');
        return;
    }

    const parent = spawn('/bin/sh', ['-c', 'sleep 30 & echo $!; wait'], {
        detached: true,
        stdio: ['ignore', 'pipe', 'ignore'],
    });

    try {
        const grandchildPid = await new Promise<number>((resolve, reject) => {
            const timeout = setTimeout(() => reject(new Error('Timed out waiting for nested process PID.')), 3000);
            parent.stdout!.on('data', (chunk: Buffer) => {
                const pid = Number(chunk.toString().trim().split(/\s+/).pop());
                if (!Number.isInteger(pid) || pid <= 0) return;
                clearTimeout(timeout);
                resolve(pid);
            });
            parent.once('error', (error) => {
                clearTimeout(timeout);
                reject(error);
            });
        });

        const parentClosed = new Promise<void>((resolve) => parent.once('close', () => resolve()));
        assert.equal(signalProcessTree(parent, 'SIGKILL'), true);
        let closeTimeout: NodeJS.Timeout | undefined;
        try {
            await Promise.race([
                parentClosed,
                new Promise<never>((_resolve, reject) => {
                    closeTimeout = setTimeout(() => reject(new Error('Parent process did not exit.')), 3000);
                }),
            ]);
        } finally {
            if (closeTimeout) clearTimeout(closeTimeout);
        }

        const isAlive = (pid: number): boolean => {
            try {
                const stat = fs.readFileSync(`/proc/${pid}/stat`, 'utf8');
                const state = stat.slice(stat.lastIndexOf(')') + 2).split(/\s+/)[0];
                return state !== 'Z';
            } catch {
                return false;
            }
        };
        const deadline = Date.now() + 3000;
        while (isAlive(grandchildPid) && Date.now() < deadline) {
            await new Promise((resolve) => setTimeout(resolve, 25));
        }
        assert.equal(isAlive(grandchildPid), false, 'nested process should also be terminated');
    } finally {
        signalProcessTree(parent, 'SIGKILL');
    }
});

test('Yarn compatibility shim retries ERESOLVE and strips Yarn-only install flags', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ptero-yarn-shim-'));
    try {
        const shimPath = path.join(tmpDir, 'yarn');
        const npmPath = path.join(tmpDir, 'fake-npm');
        const callsPath = path.join(tmpDir, 'npm-calls.jsonl');
        fs.writeFileSync(shimPath, createYarnCompatibilityShimSource(), { mode: 0o755 });
        fs.writeFileSync(npmPath, `#!/usr/bin/env node
const fs = require('node:fs');
const args = process.argv.slice(2);
fs.appendFileSync(process.env.TEST_NPM_CALLS, JSON.stringify(args) + '\\n');
if (!args.includes('--legacy-peer-deps')) {
  console.error('npm error ERESOLVE unable to resolve dependency tree');
  process.exit(1);
}
console.log('install succeeded');
`, { mode: 0o755 });

        const result = spawnSync(process.execPath, [shimPath, 'install', '--ignore-engines', '--non-interactive'], {
            encoding: 'utf8',
            env: { ...process.env, NPM_BINARY: npmPath, TEST_NPM_CALLS: callsPath },
        });

        assert.equal(result.status, 0, result.stderr);
        const calls = fs.readFileSync(callsPath, 'utf8').trim().split('\n').map((line) => JSON.parse(line));
        assert.deepEqual(calls, [['install'], ['install', '--legacy-peer-deps']]);
        assert.match(result.stderr, /retrying Yarn command with --legacy-peer-deps/);
    } finally {
        fs.rmSync(tmpDir, { recursive: true, force: true });
    }
});
