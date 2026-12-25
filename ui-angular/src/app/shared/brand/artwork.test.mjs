import assert from "node:assert/strict";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { JSDOM } from "jsdom";
import { evaluate, normalize } from "./artwork-source.mjs";
import { staleArtwork } from "./generate-artwork.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const { document } = new JSDOM().window;
globalThis.document = document;

function original(node) {
  if (typeof node === "string") {
    return document.createTextNode(node);
  }
  const [tag, attributes, children = []] = node;
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [name, value] of Object.entries(attributes)) {
    if (name === "style") {
      element.style.cssText = value;
    } else if (name === "xml:space") {
      element.setAttributeNS("http://www.w3.org/XML/1998/namespace", name, value);
    } else {
      element.setAttribute(name, value);
    }
  }
  element.append(...children.map(original));
  return element;
}

function assertSameDrawing(actual, expected, message) {
  assert.ok(
    actual.isEqualNode(expected),
    `${message}\n  drawn:    ${actual.outerHTML}\n  original: ${expected.outerHTML}`,
  );
}

test("the drawings match ui/src; run generate-artwork.mjs when they do not", async () => {
  assert.deepEqual(await staleArtwork(), []);
});

test("draws every lobster as ui/src does, also after another lobster", async () => {
  const { LobsterSvg, LOBSTER_PET_PALETTES, canonicalLobsterLook } = await evaluate(`
    export * from "./lobster-pet-artwork.tsx";
    export * from "./lobster-pet-palettes.ts";
    export * from "./lobster-pet-identity.ts";
  `);
  const { LobsterFigure, LOBSTER_SVG_ATTRIBUTES, drawShape } = await evaluate(
    `export * from "./lobster-figure"; export * from "./art";`,
    { resolveDir: here },
  );
  const options = [
    {},
    { standalone: true },
    { grumpy: true },
    { shell: true },
    { sleeping: true },
    { sleeping: true, reading: true, standalone: true },
    { reading: true },
    { bindle: true, sailorCap: true },
    { shell: true, bindle: true, sailorCap: true, grumpy: true },
  ];
  const looks = [
    {},
    { accessory: "crown", antennae: "droopy", tailFan: true, freckles: true },
    { accessory: "monocle", freckles: true },
  ];
  const svg = drawShape("svg", LOBSTER_SVG_ATTRIBUTES);
  const figure = new LobsterFigure(svg);
  let drawings = 0;
  for (const palette of LOBSTER_PET_PALETTES) {
    for (const change of looks) {
      const look = { ...canonicalLobsterLook(palette), ...change };
      for (const props of options) {
        figure.update(look, props);
        const [expected] = normalize(LobsterSvg({ look, ...props }));
        assertSameDrawing(
          svg,
          original(expected),
          `${palette.id} ${JSON.stringify({ ...change, ...props })}`,
        );
        drawings += 1;
      }
    }
  }
  assert.ok(drawings > 1000, `only ${drawings} drawings`);
});

test("places visitors as ui/src does", async () => {
  const source = await evaluate(`export * from "./theme-flair-artwork.tsx";`);
  const { themeCritterStyle } = await evaluate(`export * from "./theme-critters";`, {
    resolveDir: here,
  });
  for (const kind of Object.keys(source.THEME_CRITTER_TITLES)) {
    for (const direction of [1, -1]) {
      assert.equal(
        themeCritterStyle(kind, direction),
        source.themeCritterBaseStyle(kind, direction),
      );
    }
  }
});
