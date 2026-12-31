'use strict';

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { mergeRemovalsData } = require('./pipeline');

const REMOVALS_FILE = 'poesie-xxe/data/removals.json';
const STASH_MESSAGE = 'laniakeon-mise-a-jour-automatique';

function runGit(root, args) {
  return new Promise((resolve, reject) => {
    const child = spawn('git', ['-C', root].concat(args), { windowsHide: true });
    let stdout = '';
    let stderr = '';
    const stdoutChunks = [];
    const stderrChunks = [];
    let settled = false;
    const finish = (error, result) => {
      if (settled) return;
      settled = true;
      if (error) reject(error);
      else resolve(result);
    };
    child.stdout.on('data', data => {
      const buffer = Buffer.isBuffer(data) ? data : Buffer.from(data);
      stdoutChunks.push(buffer);
      stdout += buffer.toString();
    });
    child.stderr.on('data', data => {
      const buffer = Buffer.isBuffer(data) ? data : Buffer.from(data);
      stderrChunks.push(buffer);
      stderr += buffer.toString();
    });
    child.on('error', error => {
      error.stdout = stdout;
      error.stderr = stderr;
      finish(error);
    });
    child.on('close', code => finish(null, {
      code, stdout, stderr,
      stdoutBuffer: Buffer.concat(stdoutChunks),
      stderrBuffer: Buffer.concat(stderrChunks)
    }));
  });
}

function outputOf(result) {
  return [result && result.stdout, result && result.stderr].filter(Boolean).join('\n').trim();
}

function failure(result, args, extra) {
  const error = new Error('git ' + args.join(' ') + ' a échoué (code ' + (result && result.code) + ')');
  error.output = outputOf(result);
  error.result = result;
  return Object.assign(error, extra || {});
}

function parseJsonBuffer(buffer) {
  const data = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer || '');
  let text = data.toString('utf8');
  if (data.length >= 2 && data[0] === 0xff && data[1] === 0xfe) {
    text = data.toString('utf16le');
  } else if (data.length >= 2 && data[0] === 0xfe && data[1] === 0xff && data.length % 2 === 0) {
    const swapped = Buffer.from(data);
    swapped.swap16();
    text = swapped.toString('utf16le');
  } else if (data.includes(0)) {
    let littleEndian = 0;
    let bigEndian = 0;
    for (let i = 0; i + 1 < Math.min(data.length, 200); i += 2) {
      if (data[i] === 0) bigEndian++;
      if (data[i + 1] === 0) littleEndian++;
    }
    if (littleEndian > bigEndian) {
      text = data.toString('utf16le');
    } else if (bigEndian > littleEndian && data.length % 2 === 0) {
      const swapped = Buffer.from(data);
      swapped.swap16();
      text = swapped.toString('utf16le');
    }
  }
  return JSON.parse(text.replace(/^\uFEFF/, ''));
}

function readJson(file) {
  try {
    const value = parseJsonBuffer(fs.readFileSync(file));
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch (error) {
    return null;
  }
}

async function gitJson(root, ref, file) {
  const result = await runGit(root, ['show', ref + ':' + file]);
  if (result.code !== 0) return null;
  try {
    const value = parseJsonBuffer(result.stdoutBuffer || Buffer.from(result.stdout));
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch (error) {
    return null;
  }
}

async function gitStageJson(root, stage, file) {
  return gitJson(root, ':' + stage, file);
}

async function unmergedFiles(root) {
  const result = await runGit(root, ['diff', '--name-only', '--diff-filter=U', '-z']);
  if (result.code !== 0) return { error: failure(result, ['diff', '--name-only', '--diff-filter=U', '-z']) };
  return { files: result.stdout.split('\0').filter(Boolean) };
}

async function restoreFile(root, file) {
  return runGit(root, ['restore', '--source=HEAD', '--staged', '--worktree', '--', file]);
}

async function writeResolvedFile(root, file, value) {
  fs.writeFileSync(path.join(root, file), JSON.stringify(value, null, 1) + '\n');
  const added = await runGit(root, ['add', '--', file]);
  if (added.code !== 0) return added;
  return runGit(root, ['restore', '--staged', '--', file]);
}

async function resolveConflicts(root, files, localRemovals) {
  let allHandled = true;
  const preservedInStash = [];
  for (const file of files) {
    let handled = false;
    if (file === REMOVALS_FILE) {
      const remoteRemovals = await gitStageJson(root, 2, file) || await gitJson(root, 'HEAD', file);
      const stagedLocal = await gitStageJson(root, 3, file);
      const localValue = stagedLocal || localRemovals;
      if (remoteRemovals && localValue) {
        const merged = mergeRemovalsData(remoteRemovals, localValue);
        const written = await writeResolvedFile(root, file, merged);
        handled = written.code === 0;
      }
    }
    if (!handled) {
      allHandled = false;
      preservedInStash.push(file);
      await restoreFile(root, file);
    }
  }
  return { allHandled, preservedInStash };
}

async function recoverInitialConflicts(root, files) {
  if (!files.length) return { ok: true, output: '' };
  if (files.some(file => file !== REMOVALS_FILE)) return { ok: false, output: 'Conflits Git sur des fichiers autres que ' + REMOVALS_FILE };
  const remoteRemovals = await gitStageJson(root, 2, REMOVALS_FILE);
  const localRemovals = await gitStageJson(root, 3, REMOVALS_FILE);
  if (!remoteRemovals || !localRemovals) return { ok: false, output: 'Les versions JSON de removals.json sont illisibles' };
  const written = await writeResolvedFile(root, REMOVALS_FILE, mergeRemovalsData(remoteRemovals, localRemovals));
  return { ok: written.code === 0, output: outputOf(written) };
}

async function updateRepository(root) {
  const output = [];
  const initialUnmerged = await unmergedFiles(root);
  if (initialUnmerged.error) throw initialUnmerged.error;
  if (initialUnmerged.files.length) {
    const recovery = await recoverInitialConflicts(root, initialUnmerged.files);
    output.push(recovery.output);
    if (!recovery.ok) {
      const error = new Error('Conflits Git à résoudre avant la mise à jour : ' + initialUnmerged.files.join(', '));
      error.output = recovery.output;
      error.unmerged = initialUnmerged.files;
      throw error;
    }
  }
  const localRemovals = readJson(path.join(root, REMOVALS_FILE));
  const status = await runGit(root, ['status', '--porcelain']);
  if (status.code !== 0) throw failure(status, ['status', '--porcelain']);
  let stashed = false;
  let stashRef = null;
  let warning = null;
  if (status.stdout.trim()) {
    const stash = await runGit(root, ['stash', 'push', '--include-untracked', '-m', STASH_MESSAGE]);
    output.push(outputOf(stash));
    if (stash.code !== 0) throw failure(stash, ['stash', 'push', '--include-untracked'], { stashRef: 'stash@{0}' });
    stashed = true;
    stashRef = 'stash@{0}';
  }
  let pull = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    pull = await runGit(root, ['pull', '--ff-only']);
    output.push(outputOf(pull));
    if (pull.code === 0) break;
  }
  if (pull.code !== 0) {
    if (stashed) {
      const restored = await runGit(root, ['stash', 'pop', stashRef]);
      output.push(outputOf(restored));
      if (restored.code !== 0) {
        throw failure(restored, ['stash', 'pop', stashRef], { stashRef, pullError: failure(pull, ['pull', '--ff-only']) });
      }
    }
    throw failure(pull, ['pull', '--ff-only'], { stashRef: stashed ? stashRef : null, localChangesPreserved: stashed });
  }
  if (stashed) {
    const popped = await runGit(root, ['stash', 'pop', stashRef]);
    output.push(outputOf(popped));
    if (popped.code === 0) {
      stashed = false;
      stashRef = null;
    } else {
      const unmerged = await unmergedFiles(root);
      if (unmerged.error) throw unmerged.error;
      if (!unmerged.files.length) {
        throw failure(popped, ['stash', 'pop', stashRef], { stashRef, localChangesPreserved: true });
      }
      const resolution = await resolveConflicts(root, unmerged.files, localRemovals);
      let remaining = await unmergedFiles(root);
      if (remaining.error) throw remaining.error;
      const unresolvedFiles = remaining.files.slice();
      for (const file of unresolvedFiles) await restoreFile(root, file);
      if (unresolvedFiles.length) {
        remaining = await unmergedFiles(root);
        if (remaining.error) throw remaining.error;
      }
      if (remaining.files.length) {
        throw failure(popped, ['stash', 'pop', stashRef], { stashRef, localChangesPreserved: true, unmerged: remaining.files });
      }
      const preservedFiles = Array.from(new Set(resolution.preservedInStash.concat(unresolvedFiles)));
      if (resolution.allHandled && !preservedFiles.length) {
        const dropped = await runGit(root, ['stash', 'drop', stashRef]);
        output.push(outputOf(dropped));
        if (dropped.code === 0) {
          stashed = false;
          stashRef = null;
        } else {
          warning = { stashRef, files: preservedFiles };
        }
      } else {
        warning = { stashRef, files: preservedFiles };
      }
    }
  }
  return { ok: true, output: output.filter(Boolean).join('\n'), warning, localChangesPreserved: stashed, stashRef };
}

if (require.main === module) {
  const root = process.argv[2] ? path.resolve(process.argv[2]) : process.cwd();
  updateRepository(root).then(result => {
    if (result.output) console.log(result.output);
    if (result.warning) console.warn('Modifications conservées dans ' + result.warning.stashRef + ' : ' + result.warning.files.join(', '));
    console.log('Mise à jour et récupération terminées.');
  }).catch(error => {
    console.error(error.output || error.message);
    if (error.unmerged) console.error('Fichiers en conflit : ' + error.unmerged.join(', '));
    process.exitCode = 1;
  });
}

module.exports = { updateRepository, runGit, recoverInitialConflicts, REMOVALS_FILE, STASH_MESSAGE };
