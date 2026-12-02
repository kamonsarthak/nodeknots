'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const planFile = 'knots.json';
const logFile = 'knot-log.json';
const lockFile = '.nodeknots.lock';

function withLock(action) {
  let fd;
  try {
    fd = fs.openSync(lockFile, 'wx', 0o600);
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    throw new Error('Project is busy. Retry after the command holding ' + lockFile + ' finishes.');
  }
  try {
    fs.writeFileSync(fd, process.pid + '\n');
    return action();
  } finally {
    fs.closeSync(fd);
    fs.unlinkSync(lockFile);
  }
}

function save(file, value) {
  const temp = file + '.' + randomUUID() + '.tmp';
  try {
    fs.writeFileSync(temp, JSON.stringify(value, null, 2) + '\n', { flag: 'wx' });
    fs.renameSync(temp, file);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}

function readArray(file) {
  let data;
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') throw new Error('Missing ' + file + '. Run knot init in a new project or restore the missing file.');
    throw new Error('Cannot read ' + file + ': ' + error.message);
  }
  if (!Array.isArray(data)) throw new Error('Expected a JSON array in ' + file + '.');
  return data;
}

const fields = ['name', 'description', 'test'];
function read() {
  // The log is an append-only prefix of the plan. Read it first so a concurrent
  // append to the plan cannot make a reader see a proof ahead of its definition.
  const log = readArray(logFile);
  const knots = readArray(planFile);
  const names = new Set();
  for (const knot of knots) {
    if (!knot || Object.keys(knot).length !== fields.length ||
        !fields.every(key => typeof knot[key] === 'string' && knot[key].trim()) ||
        names.has(knot.name)) {
      throw new Error('Invalid or duplicate knot in ' + planFile + '.');
    }
    names.add(knot.name);
  }
  for (const [index, entry] of log.entries()) {
    const knot = knots[index];
    if (!entry || !knot || !fields.every(key => entry[key] === knot[key]) ||
        entry.exitCode !== 0 || typeof entry.output !== 'string' ||
        typeof entry.tiedAt !== 'string' || !Number.isFinite(Date.parse(entry.tiedAt))) {
      throw new Error('Invalid or out-of-order proof in ' + logFile + '.');
    }
  }
  return { knots, log };
}

function installInstructions() {
  const file = 'AGENTS.md';
  const instructions = fs.readFileSync(path.join(__dirname, 'agent-instructions.md'), 'utf8');
  const purpose = 'Nodeknots saves the plan and passing test output in this project so another session can see what works and where to resume. Run `knot guide` to read the nodeknots README and a worked example.';
  const existing = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const missing = [instructions.trimEnd(), purpose].filter(section => !existing.includes(section));
  if (!missing.length) return;
  const separator = existing && !existing.endsWith('\n') ? '\n\n' : existing ? '\n' : '';
  fs.appendFileSync(file, separator + missing.join('\n\n') + '\n');
}

function init() {
  if (!fs.existsSync(planFile) && !fs.existsSync(logFile)) {
    save(logFile, []);
    save(planFile, []);
  }
  read();
  installInstructions();
}

module.exports = {
  withLock, init, read,
  saveKnots: knots => save(planFile, knots),
  saveLog: log => save(logFile, log)
};
