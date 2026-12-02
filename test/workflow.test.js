'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { sandbox } = require('../support/cli');

test('failed checks block later work, then a passing retry saves actual proof across sessions', t => {
  const p = sandbox(t);
  assert.notEqual(p.run('list').status, 0);
  p.ok('init');
  assert.match(p.ok('list'), /No knots/);
  assert.match(p.ok('log'), /No tied knots/);
  const first = 'Passing gate';
  const command = 'node gate.js';
  p.add(first, command);
  p.add('Later', 'node later.js');
  const marker = path.join(p.cwd, 'later-ran');
  fs.writeFileSync(path.join(p.cwd, 'later.js'), "require('fs').writeFileSync('later-ran', 'yes')");
  fs.writeFileSync(path.join(p.cwd, 'gate.js'), "console.error('needs repair'); process.exit(7)");
  assert.deepEqual(p.json('knots.json')[0], { name: first, description: 'Verify Passing gate', test: command });
  const plan = p.ok('list');
  assert.match(plan, /\[pending\] Passing gate/);
  assert.match(plan, /node gate\.js/);
  assert.equal(p.run('check', first).status, 7);
  assert.notEqual(p.run('check', 'Later').status, 0);
  assert.equal(fs.existsSync(marker), false);
  assert.deepEqual(p.json('knot-log.json'), []);

  fs.writeFileSync(path.join(p.cwd, 'gate.js'), "process.stdout.write('first line\\n'); process.stderr.write('second line\\n')");
  p.ok('check', first);
  const [entry] = p.json('knot-log.json');
  assert.equal(entry.name, first);
  assert.equal(entry.test, command);
  assert.equal(entry.exitCode, 0);
  assert.ok(Number.isFinite(Date.parse(entry.tiedAt)));
  assert.equal(entry.output, 'first line\nsecond line\n');
  assert.match(p.ok('log'), /first line\nsecond line/);
  assert.match(p.ok('list'), /\[tied\] Passing gate/);
  assert.match(p.ok('list'), /\[pending\] Later/);

  fs.unlinkSync(path.join(p.cwd, 'gate.js'));
  p.ok('check', first);
  assert.deepEqual(p.json('knot-log.json'), [entry]);
  p.ok('check', 'Later');
  assert.equal(fs.existsSync(marker), true);
  assert.equal(p.json('knot-log.json')[1].output, '');
  assert.match(p.ok('log'), /no output/);
});

test('shell operators work and final unterminated output is stored exactly', t => {
  const p = sandbox(t);
  p.ok('init');
  p.add('shell', "node -e \"process.stdout.write('one')\" && node -e \"process.stderr.write('two')\"");
  p.ok('check', 'shell');
  assert.equal(p.json('knot-log.json')[0].output, 'onetwo');
});

test('invalid commands, duplicate names and incomplete definitions leave state alone', t => {
  const p = sandbox(t);
  p.ok('init');
  p.add('first', 'node -v');
  for (const args of [
    ['tie', 'first'], ['check', 'unknown'], ['check'], ['log', 'extra'],
    ['add', 'first', '--desc', 'x', '--test', 'node -v'],
    ['add', 'bad', '--desc', 'x'], ['add', 'bad', '--desc', ' ', '--test', 'node -v'],
    ['add', 'bad', '--desc', 'x', '--test', ''], ['add', 'bad', '--unknown', 'x'],
    ['add', 'bad', '--desc', 'x', '--test', 'a', '--test', 'b']
  ]) assert.notEqual(p.run(...args).status, 0, args.join(' '));
  assert.equal(p.json('knots.json').length, 1);
  assert.deepEqual(p.json('knot-log.json'), []);
});
