#!/usr/bin/env node
'use strict';

const { parseArgs } = require('node:util');
const { spawnSync } = require('node:child_process');
const { closeSync, mkdtempSync, openSync, readFileSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const project = require('../lib/project');

const help = `Usage:
  knot guide
  knot init
  knot add <name> --desc "<description>" --test "<shell command>"
  knot list
  knot check <name>
  knot log

Add the whole plan before coding. Work on the first pending knot.`;

function requireArgs(args, count, usage) {
  if (args.length !== count) throw new Error('Usage: ' + usage);
}

function textValue(value, label) {
  if (typeof value !== 'string' || !value.trim()) throw new Error(label + ' must contain text.');
  return value;
}

function add(args) {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      desc: { type: 'string', multiple: true },
      test: { type: 'string', multiple: true }
    }
  });
  requireArgs(positionals, 1, 'knot add <name> --desc "..." --test "..."');
  if (values.desc?.length !== 1 || values.test?.length !== 1) {
    throw new Error('Supply exactly one --desc and one --test.');
  }
  const name = textValue(positionals[0], 'Name').trim();
  const description = textValue(values.desc[0], 'Description');
  const test = textValue(values.test[0], 'Test');
  const { knots } = project.read();
  if (knots.some(knot => knot.name === name)) throw new Error('Knot already exists: ' + name);
  project.saveKnots([...knots, { name, description, test }]);
  console.log('Added pending knot: ' + name);
}

function runTest(command) {
  // A shared file preserves both streams, including output larger than a pipe buffer.
  const dir = mkdtempSync(join(tmpdir(), 'nodeknots-proof-'));
  const path = join(dir, 'output');
  try {
    const fd = openSync(path, 'wx', 0o600);
    let result;
    try {
      result = spawnSync(command, { shell: true, stdio: ['ignore', fd, fd] });
    } finally {
      closeSync(fd);
    }
    if (result.error) throw result.error;
    return { status: result.status, signal: result.signal, output: readFileSync(path, 'utf8') };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function printOutput(output) {
  if (output) process.stdout.write(output.endsWith('\n') ? output : output + '\n');
}

function check(args) {
  requireArgs(args, 1, 'knot check <name>');
  const name = textValue(args[0], 'Name').trim();
  const { knots, log } = project.read();
  const index = knots.findIndex(knot => knot.name === name);
  if (index < 0) throw new Error('Unknown knot: ' + name);
  if (index < log.length) return console.log('Already tied: ' + name);
  if (index > log.length) throw new Error('First pending knot: ' + knots[log.length].name);

  const knot = knots[index];
  const { status, signal, output } = runTest(knot.test);
  if (status !== 0) {
    printOutput(output);
    console.error(`Still pending: ${name} (${signal || 'exit ' + status})`);
    process.exitCode = status ?? 1;
    return;
  }
  project.saveLog([...log, { ...knot, tiedAt: new Date().toISOString(), exitCode: 0, output }]);
  printOutput(output);
  console.log('Tied: ' + name);
}

function list() {
  const { knots, log } = project.read();
  if (!knots.length) return console.log('No knots. Add the plan before writing code.');
  for (const [index, knot] of knots.entries()) {
    console.log(`[${index < log.length ? 'tied' : 'pending'}] ${knot.name}\n  Description: ${knot.description}\n  Test: ${knot.test}`);
  }
}

function showLog() {
  const { log } = project.read();
  if (!log.length) return console.log('No tied knots.');
  for (const entry of log) {
    console.log(`[tied] ${entry.name} | ${entry.tiedAt} | exit ${entry.exitCode}\n  Description: ${entry.description}\n  Test: ${entry.test}`);
    if (entry.output) printOutput(entry.output);
    else console.log('  (no output)');
  }
}

function main([command, ...args]) {
  switch (command) {
    case '--version':
    case '-v':
      return console.log(require('../package.json').version);
    case '--help':
    case '-h':
    case undefined:
      return console.log(help);
    case 'guide':
      requireArgs(args, 0, 'knot guide');
      return process.stdout.write(readFileSync(join(__dirname, '../README.md'), 'utf8'));
    case 'init':
      requireArgs(args, 0, 'knot init');
      project.withLock(project.init);
      return console.log('Read AGENTS.md before coding. Run knot guide for the nodeknots README.');
    case 'add':
      return project.withLock(() => add(args));
    case 'list':
      requireArgs(args, 0, 'knot list');
      return list();
    case 'check':
      return project.withLock(() => check(args));
    case 'log':
      requireArgs(args, 0, 'knot log');
      return showLog();
    default:
      throw new Error('Unknown command: ' + command + '\n' + help);
  }
}

try {
  main(process.argv.slice(2));
} catch (error) {
  console.error('knot: ' + error.message);
  process.exitCode = 1;
}
