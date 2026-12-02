'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const { sandbox, cli } = require('../support/cli');

test('init preserves project instructions, the plan and completed proof on subsequent runs', t => {
  const p = sandbox(t);
  const file = path.join(p.cwd, 'AGENTS.md');
  fs.writeFileSync(file, '# Team conventions\nKeep the existing rule.');
  p.ok('init');
  const instructions = fs.readFileSync(file, 'utf8');
  assert.ok(instructions.startsWith('# Team conventions\nKeep the existing rule.\n\n'));
  assert.match(instructions, /before making the first code change/);
  assert.match(instructions, /choose the number of checkpoints yourself/);
  assert.match(instructions, /first pending knot/);
  p.add('a', 'node -v');
  p.ok('check', 'a');
  const before = p.json('knot-log.json');
  p.ok('init');
  assert.deepEqual(p.json('knot-log.json'), before);
  assert.equal(p.json('knots.json').length, 1);
  assert.equal(fs.readFileSync(file, 'utf8'), instructions);
});

test('init and other writers refuse to guess at damaged or missing state', t => {
  const p = sandbox(t);
  p.ok('init');
  p.add('a', 'node -v');
  const file = path.join(p.cwd, 'knot-log.json');
  for (const contents of ['{broken', '{}', '[{"name":"a"}]']) {
    fs.writeFileSync(file, contents);
    for (const args of [['init'], ['check', 'a'], ['add', 'b', '--desc', 'x', '--test', 'node -v']]) {
      assert.notEqual(p.run(...args).status, 0);
      assert.equal(fs.readFileSync(file, 'utf8'), contents);
    }
  }
  fs.unlinkSync(file);
  assert.notEqual(p.run('init').status, 0);
  assert.equal(fs.existsSync(file), false);
  assert.equal(p.json('knots.json').length, 1);
});

test('corrupt definitions and proofs belonging to a later knot are rejected', t => {
  const p = sandbox(t);
  p.ok('init');
  p.add('a', 'node -v');
  p.add('b', 'node -v');
  const [a, b] = p.json('knots.json');
  const plan = path.join(p.cwd, 'knots.json');
  for (const entries of [[a, a], [{ ...a, test: ' ' }], [null]]) {
    fs.writeFileSync(plan, JSON.stringify(entries));
    assert.notEqual(p.run('check', 'a').status, 0);
    assert.deepEqual(p.json('knot-log.json'), []);
  }
  fs.writeFileSync(plan, JSON.stringify([a, b]));
  fs.writeFileSync(path.join(p.cwd, 'knot-log.json'), JSON.stringify([{
    ...b, tiedAt: new Date().toISOString(), exitCode: 0, output: ''
  }]));
  assert.notEqual(p.run('list').status, 0);
});

test('overlapping checks execute once, competing writers fail cleanly and readers still work', async t => {
  const p = sandbox(t);
  p.ok('init');
  p.add('slow', 'node wait.js');
  fs.writeFileSync(path.join(p.cwd, 'wait.js'), `
    const fs = require('node:fs');
    fs.appendFileSync('started', 'x');
    const deadline = Date.now() + 8000;
    const timer = setInterval(() => {
      if (fs.existsSync('release')) clearInterval(timer);
      else if (Date.now() > deadline) process.exit(2);
    }, 20);
  `);
  const child = spawn(process.execPath, [cli, 'check', 'slow'], { cwd: p.cwd, stdio: 'ignore' });
  const done = once(child, 'close');
  const marker = path.join(p.cwd, 'started');
  try {
    for (let i = 0; i < 200 && !fs.existsSync(marker); i++) await delay(20);
    assert.equal(fs.existsSync(marker), true, 'test command started');
    assert.match(p.run('check', 'slow').stderr, /busy/);
    assert.match(p.run('add', 'b', '--desc', 'x', '--test', 'node -v').stderr, /busy/);
    assert.match(p.ok('list'), /\[pending\] slow/);
  } finally {
    fs.writeFileSync(path.join(p.cwd, 'release'), '');
    const [code] = await done;
    assert.equal(code, 0);
  }
  assert.equal(fs.readFileSync(marker, 'utf8'), 'x');
  assert.equal(p.json('knot-log.json').length, 1);
  p.add('b', 'node -v');
});

test('a signaled shell produces no proof and releases the project lock', { skip: process.platform === 'win32' }, t => {
  const p = sandbox(t);
  p.ok('init');
  p.add('interrupted', 'kill -TERM $$');
  const result = p.run('check', 'interrupted');
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /SIGTERM/);
  assert.deepEqual(p.json('knot-log.json'), []);
  p.add('after', 'node -v');
});
