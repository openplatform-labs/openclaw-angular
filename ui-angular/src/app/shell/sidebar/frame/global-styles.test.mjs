import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const styles = path.join(import.meta.dirname, "styles");

// The styles of the shell are not encapsulated. The page area has the class "content", and so has
// the inside of shared components such as the button: a bare `.content` gave every button the
// padding of a page.
test("global rules for .content match the page area only", () => {
  const bare = fs.readdirSync(styles).flatMap((name) => {
    const css = fs.readFileSync(path.join(styles, name), "utf8").replace(/\/\*[\s\S]*?\*\//gu, "");
    return css
      .split("\n")
      .filter((line) => /(?<!:where\(main\))(?<![\w.-])\.content(?![\w.-])(?! +[.\w])/u.test(line))
      .map((line) => `${name}: ${line.trim()}`);
  });
  assert.deepEqual(bare, []);
});
