'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const assert = require('node:assert/strict');

const cli = path.resolve(__dirname, '../bin/knot.js');

function sandbox(t) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'nodeknots-test-'));
  t.after(() => fs.rmSync(cwd, { force: true, recursive: true }));
  const run = (...args) => {
    const result = spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' });
    if (result.error) throw result.error;
    return result;
  };
  const ok = (...args) => {
    const result = run(...args);
    assert.equal(result.status, 0, result.stderr + result.stdout);
    return result.stdout;
  };
  const json = file => JSON.parse(fs.readFileSync(path.join(cwd, file), 'utf8'));
  const add = (name, command) => ok('add', name, '--desc', 'Verify ' + name, '--test', command);
  return { cwd, run, ok, json, add };
}

module.exports = { sandbox, cli };
