import fs from "node:fs";
import path from "node:path";
import { repoRoot } from "../import-graph.mjs";

const STYLES = path.join(repoRoot, "ui/src/styles/theme-backgrounds.css");
const PICTURE = /url\("([^"?]+)\?no-inline"\)/g;

/** The rules of ui/src that give every theme its picture, and the pictures they name. */
function themeBackgrounds() {
  const pictures = [];
  const css = fs.readFileSync(STYLES, "utf8").replace(PICTURE, (_, address) => {
    const file = path.resolve(path.dirname(STYLES), address);
    pictures.push(file);
    return `url("./${path.basename(file)}")`;
  });
  if (pictures.length === 0 || css.includes("../")) {
    throw new Error(`${STYLES} names its pictures in a new way, see ${import.meta.filename}`);
  }
  return { css, pictures };
}

export function listThemeBackgrounds() {
  return [STYLES, ...themeBackgrounds().pictures];
}

/**
 * Read by src/styles.scss. The build gives each picture a hashed address relative to the style
 * sheet, so that it is found below any base path and loaded only when its theme is active.
 */
export function copyThemeBackgrounds(output) {
  const target = path.join(output, "theme-backgrounds");
  const { css, pictures } = themeBackgrounds();
  fs.mkdirSync(target, { recursive: true });
  fs.writeFileSync(path.join(target, "theme-backgrounds.css"), css);
  for (const picture of pictures) {
    fs.copyFileSync(picture, path.join(target, path.basename(picture)));
  }
}
