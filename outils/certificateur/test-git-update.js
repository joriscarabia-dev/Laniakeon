'use strict';

const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { updateRepository, REMOVALS_FILE, STASH_MESSAGE } = require('./git-update');

function git(cwd, args) {
  return execFileSync('git', ['-C', cwd].concat(args), { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 1) + '\n');
}

function writeJsonUtf16(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const body = Buffer.from(JSON.stringify(value, null, 1) + '\n', 'utf16le');
  fs.writeFileSync(file, Buffer.concat([Buffer.from([0xff, 0xfe]), body]));
}

function removals(names) {
  return {
    ecartes: names.map(nom => ({ nom })),
    oeuvres: [], reprisesAuteurs: [], reprisesOeuvres: [], invalidations: []
  };
}

function fixture() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'laniakeon-git-update-'));
  const remote = path.join(directory, 'remote.git');
  const seed = path.join(directory, 'seed');
  const local = path.join(directory, 'local');
  const other = path.join(directory, 'other');
  fs.mkdirSync(remote);
  execFileSync('git', ['init', '--bare', remote], { stdio: 'ignore' });
  execFileSync('git', ['clone', remote, seed], { stdio: 'ignore' });
  git(seed, ['config', 'user.email', 'test@example.com']);
  git(seed, ['config', 'user.name', 'Test']);
  writeJson(path.join(seed, REMOVALS_FILE), removals(['Base']));
  fs.writeFileSync(path.join(seed, 'code.txt'), 'base\n');
  git(seed, ['add', '.']);
  git(seed, ['commit', '-m', 'base']);
  git(seed, ['branch', '-M', 'main']);
  git(seed, ['push', '-u', 'origin', 'main']);
  execFileSync('git', ['--git-dir', remote, 'symbolic-ref', 'HEAD', 'refs/heads/main']);
  execFileSync('git', ['clone', '-b', 'main', remote, local], { stdio: 'ignore' });
  execFileSync('git', ['clone', '-b', 'main', remote, other], { stdio: 'ignore' });
  git(local, ['config', 'user.email', 'test@example.com']);
  git(local, ['config', 'user.name', 'Test']);
  git(other, ['config', 'user.email', 'test@example.com']);
  git(other, ['config', 'user.name', 'Test']);
  return { directory, local, other };
}

function publishOther(other, names, code) {
  if (names) writeJson(path.join(other, REMOVALS_FILE), removals(names));
  if (code !== undefined) fs.writeFileSync(path.join(other, 'code.txt'), code);
  git(other, ['add', '.']);
  git(other, ['commit', '-m', 'remote update']);
  git(other, ['push', 'origin', 'main']);
}

async function testLocalChange() {
  const f = fixture();
  try {
    publishOther(f.other, null, 'remote code\n');
    writeJson(path.join(f.local, REMOVALS_FILE), removals(['Base', 'Local']));
    const result = await updateRepository(f.local);
    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.warning, null);
    assert.strictEqual(fs.readFileSync(path.join(f.local, 'code.txt'), 'utf8'), 'remote code\n');
    const names = JSON.parse(fs.readFileSync(path.join(f.local, REMOVALS_FILE), 'utf8')).ecartes.map(entry => entry.nom);
    assert.deepStrictEqual(names.sort(), ['Base', 'Local']);
    assert.strictEqual(git(f.local, ['stash', 'list']), '');
    assert.strictEqual(git(f.local, ['diff', '--name-only', '--diff-filter=U']), '');
  } finally {
    fs.rmSync(f.directory, { recursive: true, force: true });
  }
}

async function testConflictingRemovals() {
  const f = fixture();
  try {
    publishOther(f.other, ['Base', 'Remote'], 'remote code\n');
    writeJson(path.join(f.local, REMOVALS_FILE), removals(['Base', 'Local']));
    const result = await updateRepository(f.local);
    assert.strictEqual(result.ok, true);
    assert.strictEqual(result.warning, null);
    const content = fs.readFileSync(path.join(f.local, REMOVALS_FILE), 'utf8');
    assert.ok(!content.includes('<<<<<<<'));
    const names = JSON.parse(content).ecartes.map(entry => entry.nom);
    assert.deepStrictEqual(names.sort(), ['Base', 'Local', 'Remote']);
    assert.strictEqual(fs.readFileSync(path.join(f.local, 'code.txt'), 'utf8'), 'remote code\n');
    assert.strictEqual(git(f.local, ['stash', 'list']), '');
    assert.strictEqual(git(f.local, ['diff', '--name-only', '--diff-filter=U']), '');
  } finally {
    fs.rmSync(f.directory, { recursive: true, force: true });
  }
}

async function testExistingConflictRecovery() {
  const f = fixture();
  try {
    writeJson(path.join(f.local, REMOVALS_FILE), removals(['Base', 'Local']));
    git(f.local, ['stash', 'push', '--include-untracked', '-m', 'sauvegarde avant V112']);
    publishOther(f.other, ['Base', 'Remote'], 'remote code\n');
    git(f.local, ['pull', '--ff-only']);
    assert.throws(() => git(f.local, ['stash', 'pop']), /CONFLICT|error/i);
    assert.notStrictEqual(git(f.local, ['diff', '--name-only', '--diff-filter=U']), '');
    const output = execFileSync(process.execPath, [path.join(__dirname, 'git-update.js'), f.local], { encoding: 'utf8' });
    assert.ok(output.includes('Mise à jour et récupération terminées.'));
    const content = fs.readFileSync(path.join(f.local, REMOVALS_FILE), 'utf8');
    assert.ok(!content.includes('<<<<<<<'));
    const names = JSON.parse(content).ecartes.map(entry => entry.nom);
    assert.deepStrictEqual(names.sort(), ['Base', 'Local', 'Remote']);
    assert.strictEqual(git(f.local, ['diff', '--name-only', '--diff-filter=U']), '');
    assert.ok(git(f.local, ['stash', 'list']).includes('sauvegarde avant V112'));
  } finally {
    fs.rmSync(f.directory, { recursive: true, force: true });
  }
}

async function testUtf16ConflictRecovery() {
  const f = fixture();
  try {
    writeJsonUtf16(path.join(f.local, REMOVALS_FILE), removals(['Base', 'Local']));
    git(f.local, ['stash', 'push', '--include-untracked', '-m', 'sauvegarde UTF16']);
    writeJsonUtf16(path.join(f.other, REMOVALS_FILE), removals(['Base', 'Remote']));
    git(f.other, ['add', '.']);
    git(f.other, ['commit', '-m', 'remote UTF16']);
    git(f.other, ['push', 'origin', 'main']);
    git(f.local, ['pull', '--ff-only']);
    assert.throws(() => git(f.local, ['stash', 'pop']));
    const output = execFileSync(process.execPath, [path.join(__dirname, 'git-update.js'), f.local], { encoding: 'utf8' });
    assert.ok(output.includes('Mise à jour et récupération terminées.'));
    const content = fs.readFileSync(path.join(f.local, REMOVALS_FILE), 'utf8');
    const names = JSON.parse(content).ecartes.map(entry => entry.nom);
    assert.deepStrictEqual(names.sort(), ['Base', 'Local', 'Remote']);
    assert.strictEqual(git(f.local, ['diff', '--name-only', '--diff-filter=U']), '');
  } finally {
    fs.rmSync(f.directory, { recursive: true, force: true });
  }
}

async function testOtherConflictKeepsStash() {
  const f = fixture();
  try {
    publishOther(f.other, ['Base'], 'remote code\n');
    fs.writeFileSync(path.join(f.local, 'code.txt'), 'local code\n');
    const result = await updateRepository(f.local);
    assert.strictEqual(result.ok, true);
    assert.ok(result.warning);
    assert.strictEqual(result.warning.stashRef, 'stash@{0}');
    assert.deepStrictEqual(result.warning.files, ['code.txt']);
    assert.strictEqual(fs.readFileSync(path.join(f.local, 'code.txt'), 'utf8'), 'remote code\n');
    assert.ok(git(f.local, ['stash', 'list']).includes(STASH_MESSAGE));
    assert.strictEqual(git(f.local, ['show', 'stash@{0}:code.txt']), 'local code\n');
    assert.strictEqual(git(f.local, ['diff', '--name-only', '--diff-filter=U']), '');
  } finally {
    fs.rmSync(f.directory, { recursive: true, force: true });
  }
}

(async () => {
  await testLocalChange();
  await testConflictingRemovals();
  await testExistingConflictRecovery();
  await testUtf16ConflictRecovery();
  await testOtherConflictKeepsStash();
  console.log('Tests de mise à jour Git : OK');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
