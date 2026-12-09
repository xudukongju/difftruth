import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { parseUnifiedDiff } from '../src/core/diff-parser.mjs';

describe('parseUnifiedDiff', () => {
  it('parses multi-file git diff with exact old/new line numbers across multiple hunks', () => {
    const patch = [
      'diff --git a/src/math.js b/src/math.js',
      'index 1111111..2222222 100644',
      '--- a/src/math.js',
      '+++ b/src/math.js',
      '@@ -2,4 +2,5 @@ export function add(a, b) {',
      '   const x = a;',
      '-  return x + b;',
      '+  const sum = x + b;',
      '+  return sum;',
      ' }',
      '@@ -20,2 +21,3 @@ export function mul(a, b) {',
      '   return a * b;',
      '+  // done',
      ' }',
      'diff --git a/src/old.js b/src/new.js',
      'similarity index 90%',
      'rename from src/old.js',
      'rename to src/new.js',
      '--- a/src/old.js',
      '+++ b/src/new.js',
      '@@ -1 +1 @@',
      '-export const v = 1;',
      '+export const v = 2;',
      '',
    ].join('\n');

    const files = parseUnifiedDiff(patch);
    assert.equal(files.length, 2);

    const first = files[0];
    assert.equal(first.path, 'src/math.js');
    assert.equal(first.status, 'modified');
    assert.equal(first.hunks.length, 2);
    assert.equal(first.additions, 3);
    assert.equal(first.deletions, 1);

    assert.deepEqual(first.hunks[0].lines[0], { type: 'context', content: '  const x = a;', oldLine: 2, newLine: 2 });
    assert.deepEqual(first.hunks[0].lines[1], { type: 'del', content: '  return x + b;', oldLine: 3, newLine: null });
    assert.deepEqual(first.hunks[0].lines[2], { type: 'add', content: '  const sum = x + b;', oldLine: null, newLine: 3 });
    assert.deepEqual(first.hunks[0].lines[3], { type: 'add', content: '  return sum;', oldLine: null, newLine: 4 });
    assert.equal(first.hunks[1].lines[1].newLine, 22);

    const second = files[1];
    assert.equal(second.status, 'renamed');
    assert.equal(second.oldPath, 'src/old.js');
    assert.equal(second.newPath, 'src/new.js');
    assert.equal(second.path, 'src/new.js');
  });

  it('handles new, deleted, binary, quoted paths, and no-newline markers', () => {
    const patch = [
      'diff --git a/assets/logo.png b/assets/logo.png',
      'new file mode 100644',
      'Binary files /dev/null and b/assets/logo.png differ',
      'diff --git "a/dir with spaces/foo.ts" "b/dir with spaces/foo.ts"',
      'deleted file mode 100644',
      '--- "a/dir with spaces/foo.ts"',
      '+++ /dev/null',
      '@@ -1,2 +0,0 @@',
      '-export const a = 1;',
      '-export const b = 2;',
      '\\ No newline at end of file',
      '',
    ].join('\n');

    const files = parseUnifiedDiff(patch);
    assert.equal(files.length, 2);
    assert.equal(files[0].isBinary, true);
    assert.equal(files[0].status, 'added');
    assert.equal(files[1].status, 'deleted');
    assert.equal(files[1].oldPath, 'dir with spaces/foo.ts');
    assert.equal(files[1].deletions, 2);
  });

  it('handles plain unified diffs without diff --git prefix and empty input', () => {
    assert.deepEqual(parseUnifiedDiff(''), []);
    assert.deepEqual(parseUnifiedDiff(null), []);

    const plain = [
      '--- a/app.py\t2026-01-01',
      '+++ b/app.py\t2026-01-02',
      '@@ -1,1 +1,2 @@',
      ' x = 1',
      '+y = 2',
    ].join('\n');

    const files = parseUnifiedDiff(plain);
    assert.equal(files.length, 1);
    assert.equal(files[0].path, 'app.py');
    assert.equal(files[0].hunks[0].lines[1].newLine, 2);
  });
});
