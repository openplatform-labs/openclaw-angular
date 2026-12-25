import fs from "node:fs";
import path from "node:path";

function listFiles(root) {
  return fs
    .readdirSync(root, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(root, path.join(entry.parentPath, entry.name)));
}

function sameContent(a, b) {
  const [left, right] = [a, b].map((file) => fs.statSync(file, { throwIfNoEntry: false }));
  return Boolean(
    left?.isFile() &&
    right?.isFile() &&
    left.size === right.size &&
    fs.readFileSync(a).equals(fs.readFileSync(b)),
  );
}

/**
 * Makes `target` hold the files of `staged`, one atomic rename at a time, so a type-check or a
 * test that is reading `target` never finds a file missing. Unchanged files are not touched, and
 * files named in `keep` stay. Both directories must be on the same volume.
 */
export function replaceDirectory(staged, target, { keep = [] } = {}) {
  const files = listFiles(staged);
  let changed = 0;
  for (const file of files) {
    const from = path.join(staged, file);
    const to = path.join(target, file);
    if (sameContent(from, to)) {
      continue;
    }
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.renameSync(from, to);
    changed += 1;
  }
  const expected = new Set([...files, ...keep]);
  const stale = listFiles(target).filter((file) => !expected.has(file));
  for (const file of stale) {
    fs.rmSync(path.join(target, file), { force: true });
  }
  return { changed, removed: stale.length };
}
