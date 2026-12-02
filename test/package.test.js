'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');

const source = path.resolve(__dirname, '..');

function run(command, args, cwd, env = process.env) {
  const result = spawnSync(command, args, { cwd, env, encoding: 'utf8' });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, result.stderr + result.stdout);
  return result.stdout;
}

test('the offline npm tarball installs a working knot binary in a clean prefix', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'nodeknots-pack-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const prefix = path.join(root, 'prefix');
  const cwd = path.join(root, 'project with spaces');
  fs.mkdirSync(cwd);
  // npm sets npm_execpath when it invokes the test script, including on Windows.
  const npm = (args, dir) => process.env.npm_execpath
    ? run(process.execPath, [process.env.npm_execpath, ...args], dir)
    : run('npm', args, dir);
  const [packed] = JSON.parse(npm(['pack', '--offline', '--json', '--pack-destination', root], source));
  assert.equal(packed.name, 'nodeknots');
  assert.equal(packed.version, '0.1.0');
  const archive = path.join(root, packed.filename);
  npm(['install', '--global', '--prefix', prefix, '--offline', '--no-audit', '--no-fund', '--ignore-scripts', archive], root);

  const windows = process.platform === 'win32';
  const binDir = windows ? prefix : path.join(prefix, 'bin');
  const command = windows ? 'knot.cmd' : 'knot';
  assert.ok(fs.existsSync(path.join(binDir, command)), 'npm created the executable');
  const env = { ...process.env, PATH: binDir + path.delimiter + process.env.PATH };
  const knot = (...args) => windows
    ? run(process.env.ComSpec || 'cmd.exe', ['/d', '/c', command, ...args], cwd, env)
    : run(command, args, cwd, env);
  assert.equal(knot('--version').trim(), '0.1.0');
  assert.match(knot('guide'), /If you are the coding agent/);
  assert.match(knot('init'), /knot guide/);
  assert.match(fs.readFileSync(path.join(cwd, 'AGENTS.md'), 'utf8'), /where to resume/);
  knot('add', 'smoke', '--desc', 'Check runtime', '--test', 'node --version');
  knot('check', 'smoke');
  assert.match(knot('list'), /\[tied\] smoke/);
  assert.match(knot('log'), /exit 0/);
  const [entry] = JSON.parse(fs.readFileSync(path.join(cwd, 'knot-log.json'), 'utf8'));
  assert.equal(entry.output.trim(), process.version);
});
