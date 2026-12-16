import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { computeDirectorySizeAsync, createYarnCompatibilityShimSource, formatVfxConsoleLine } from './ServerProcessManager';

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
