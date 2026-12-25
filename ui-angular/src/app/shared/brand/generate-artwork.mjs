// Writes ./artwork/*.ts: the drawings of the lobster, its visitors and the hats, taken from the
// sprite modules in ui/src/components. Run it again when those change:
//   node src/app/shared/brand/generate-artwork.mjs            write the files
//   node src/app/shared/brand/generate-artwork.mjs --check    fail when a file is out of date
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { format, resolveConfig } from "prettier";
import { evaluate, normalize } from "./artwork-source.mjs";

const outDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "artwork");

/** Eyes get their style when they are drawn. Their classes tell which is which. */
const EYES = { openEyeStyle: "@open", closedEyeStyle: "@closed" };
const EYE_CLASSES = { "@open": "lob-eye-open", "@closed": "lob-eye-closed" };

function dropEyeStyles(nodes) {
  return nodes.map((node) => {
    if (typeof node === "string") {
      return node;
    }
    const [tag, { style, ...attributes }, children] = node;
    const eye = EYE_CLASSES[style];
    if (eye !== undefined && attributes.class !== eye) {
      throw new Error(`An eye without the class ${eye}`);
    }
    if (eye === undefined && Object.values(EYE_CLASSES).includes(attributes.class)) {
      throw new Error(`${attributes.class} does not take its style from the lobster`);
    }
    const kept = style !== undefined && eye === undefined ? { ...attributes, style } : attributes;
    return children ? [tag, kept, dropEyeStyles(children)] : [tag, kept];
  });
}

const draw = (sprite) => dropEyeStyles(normalize(sprite(EYES)));
const drawAll = (sprites) =>
  Object.fromEntries(
    Object.entries(sprites)
      .filter(([, sprite]) => sprite !== null)
      .map(([id, sprite]) => [id, draw(sprite)]),
  );

export async function generateArtwork() {
  const source = await evaluate(`
    export * from "./lobster-hat-sprites.tsx";
    export * from "./lobster-pet-sprites.tsx";
    export * from "./lobster-pet-sprites-wild.tsx";
    export * from "./lobster-pet-artwork.tsx";
    export * from "./theme-flair-artwork.tsx";
  `);
  const hats = drawAll(source.LOBSTER_HAT_SPRITES);

  /** TypeScript for a value. Hats that occur in it are references to HATS. */
  const literal = (value) => {
    let text = JSON.stringify(value);
    for (const [id, art] of Object.entries(hats)) {
      const drawing = JSON.stringify(art);
      text = text.replaceAll(drawing, `HATS.${id}`);
    }
    return text;
  };
  const constant = (name, type, value) => `export const ${name}: ${type} = ${literal(value)};`;
  const art = (name, sprite) => constant(name, "Art", draw(sprite));
  const moon = Array.from({ length: 8 }, (_, phase) => draw(() => source.seleneMoon(phase)));

  const contract = `import type { LobsterPetAccessory, LobsterPetAntennae, LobsterPetPaletteId } from "@ui/components/lobster-pet-contract.ts";`;
  const artTypes = `import type { Art } from "../art";`;
  const files = {
    "hats.ts": [
      `import type { ThemeAvatarHatId } from "@openclaw/gateway-protocol/theme";`,
      artTypes,
      `const HATS = ${JSON.stringify(hats)} satisfies Record<string, Art>;`,
      `export const LOBSTER_HATS: Readonly<Record<keyof typeof HATS, Art>> = HATS;`,
      constant(
        "AVATAR_HATS",
        "Readonly<Record<ThemeAvatarHatId, Art>>",
        drawAll(source.AVATAR_HAT_ARTWORK),
      ),
    ],
    "critters.ts": [
      `import type { ThemeCritterId } from "@openclaw/gateway-protocol/theme";`,
      artTypes,
      constant(
        "THEME_CRITTERS",
        "Readonly<Record<ThemeCritterId, Art>>",
        drawAll(source.THEME_CRITTER_SPRITES),
      ),
      constant(
        "THEME_CRITTER_TITLES",
        "Readonly<Record<ThemeCritterId, string>>",
        source.THEME_CRITTER_TITLES,
      ),
    ],
    "visitors.ts": [
      artTypes,
      constant(
        "PASSERS",
        `Readonly<Record<${Object.keys(source.PASSER_SPRITES)
          .map((id) => `"${id}"`)
          .join(" | ")}, Art>>`,
        drawAll(source.PASSER_SPRITES),
      ),
      constant(
        "PASSER_TITLES",
        `Readonly<Record<"stranger" | keyof typeof PASSERS, string>>`,
        source.PASSER_TITLES,
      ),
      art("BALLOON", source.Balloon),
      art("CLOSED_BOTTLE", () => source.BottleSvg({ opened: false })),
      art("OPEN_BOTTLE", () => source.BottleSvg({ opened: true })),
    ],
    "lobster.ts": [
      contract,
      artTypes,
      `import { LOBSTER_HATS as HATS } from "./hats";`,
      `type PaletteArt = Readonly<Partial<Record<LobsterPetPaletteId, Art>>>;`,
      `/** These replace the body, the claws and the eyes. */`,
      constant("GEOMETRY", "PaletteArt", drawAll(source.PALETTE_GEOMETRY)),
      constant("PATTERNS", "PaletteArt", drawAll(source.PALETTE_PATTERNS)),
      `/** Freckles would spoil these. */`,
      constant(
        "UNFRECKLED",
        "ReadonlySet<LobsterPetPaletteId>",
        Object.keys(source.PALETTE_PATTERNS),
      ).replace(/= (.*);$/u, "= new Set($1);"),
      `/** What a palette holds in its right claw. */`,
      constant("CLAW_PROPS", "PaletteArt", drawAll(source.PALETTE_RIGHT_CLAW_PROPS)),
      constant(
        "ACCESSORIES",
        `Readonly<Record<Exclude<LobsterPetAccessory, "none">, Art>>`,
        drawAll(source.ACCESSORY_SPRITES),
      ),
      constant("HEADWEAR", "ReadonlySet<LobsterPetAccessory>", [...source.HEADWEAR]).replace(
        /= (.*);$/u,
        "= new Set($1);",
      ),
      constant(
        "ANTENNAE",
        "Readonly<Record<LobsterPetAntennae, Art>>",
        drawAll(source.ANTENNAE_SPRITES),
      ),
      `/** By phase of the moon, from new moon in eighths. */`,
      constant("MOONS", "readonly Art[]", moon),
      art("TINFOIL", () => source.TINFOIL_PARTS(false)),
      art("TINFOIL_WITH_HAT", () => source.TINFOIL_PARTS(true)),
      art("GLITCH_GHOSTS", source.GLITCH_GHOSTS),
      art("SPLIT_HALF", source.SPLIT_HALF),
      art("FRECKLES", source.FRECKLE_SPOTS),
      art("TAIL_FAN", source.TAIL_FAN),
      art("RETRO_ANTENNAE", source.RETRO_ANTENNAE),
      art("RETRO_FACE", source.RETRO_FACE),
      art("RETRO_MEGA_CLAW", source.RETRO_MEGA_CLAW),
      art("GRUMPY_FACE", source.GRUMPY_FACE),
      art("BINDLE", source.BINDLE),
      art("SAILOR_CAP", source.SAILOR_CAP),
      art("READING_BOOK", source.ReadingBook),
    ],
  };
  const config = await resolveConfig(path.join(outDir, "lobster.ts"));
  const entries = Object.entries(files).map(async ([name, lines]) => [
    path.join(outDir, name),
    await format(`// Written by ../generate-artwork.mjs. Do not edit.\n${lines.join("\n")}\n`, {
      ...config,
      parser: "typescript",
    }),
  ]);
  return Object.fromEntries(await Promise.all(entries));
}

/** The generated files that no longer match the original drawings. */
export async function staleArtwork() {
  return Object.entries(await generateArtwork())
    .filter(([file, text]) => !fs.existsSync(file) || fs.readFileSync(file, "utf8") !== text)
    .map(([file]) => file);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv.includes("--check")) {
    const stale = await staleArtwork();
    stale.forEach((file) => console.error(`${path.basename(file)} is out of date.`));
    process.exitCode = stale.length > 0 ? 1 : 0;
  } else {
    fs.mkdirSync(outDir, { recursive: true });
    for (const [file, text] of Object.entries(await generateArtwork())) {
      fs.writeFileSync(file, text);
    }
  }
}
