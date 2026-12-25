import type { LobsterPetLook, LobsterPetPaletteId } from "@ui/components/lobster-pet-contract.ts";
import { moonPhaseFraction } from "@ui/components/lobster-pet-moon.ts";
import { drawArt, drawShape, type Art, type ArtNode } from "./art";
import {
  ACCESSORIES,
  ANTENNAE,
  BINDLE,
  CLAW_PROPS,
  FRECKLES,
  GEOMETRY,
  GLITCH_GHOSTS,
  GRUMPY_FACE,
  HEADWEAR,
  MOONS,
  PATTERNS,
  READING_BOOK,
  RETRO_ANTENNAE,
  RETRO_FACE,
  RETRO_MEGA_CLAW,
  SAILOR_CAP,
  SPLIT_HALF,
  TAIL_FAN,
  TINFOIL,
  TINFOIL_WITH_HAT,
  UNFRECKLED,
} from "./artwork/lobster";

export type LobsterOptions = Readonly<{
  grumpy?: boolean;
  /** An empty shell: no accessory, eyes closed. */
  shell?: boolean;
  sleeping?: boolean;
  /** Shown on its own, where nothing makes it blink. */
  standalone?: boolean;
  bindle?: boolean;
  sailorCap?: boolean;
  reading?: boolean;
}>;

export const LOBSTER_SVG_ATTRIBUTES: Readonly<Record<string, string>> = {
  class: "lobster-pet__svg",
  viewBox: "0 0 120 105",
  preserveAspectRatio: "xMidYMax meet",
  "aria-hidden": "true",
};

const LEFT_CLAW: ArtNode = [
  "path",
  { d: "M20 42 C5 37 0 47 5 57 C10 67 20 62 25 52 C28 45 25 42 20 42 Z", fill: "var(--lob-claw)" },
];
const RIGHT_CLAW: ArtNode = [
  "path",
  {
    d: "M100 42 C115 37 120 47 115 57 C110 67 100 62 95 52 C92 45 95 42 100 42 Z",
    fill: "var(--lob-claw)",
  },
];
const DOME: Art = [
  [
    "path",
    {
      class: "lob-standard-dome",
      d: "M60 8 C32 8 16 32 16 52 C16 72 30 90 44 95 L44 104 L54 104 L54 96 C58 97.5 62 97.5 66 96 L66 104 L76 104 L76 95 C90 90 104 72 104 52 C104 32 88 8 60 8 Z",
      fill: "var(--lob-shell)",
    },
  ],
];
const HIGHLIGHT: Art = [
  ["ellipse", { cx: "48", cy: "28", rx: "20", ry: "11", fill: "#ffffff", opacity: "0.1" }],
];
const GLINT = "var(--lob-glint, #00e5cc)";
const OPEN_EYES: Art = [
  [
    "g",
    { class: "lob-eye-open" },
    [
      ["circle", { cx: "45", cy: "32", r: "5.5", fill: "#0a1014" }],
      ["circle", { cx: "75", cy: "32", r: "5.5", fill: "#0a1014" }],
      ["circle", { cx: "46.5", cy: "30.5", r: "2.2", fill: GLINT }],
      ["circle", { cx: "76.5", cy: "30.5", r: "2.2", fill: GLINT }],
    ],
  ],
];
const PEEKING_EYE: Art = [
  [
    "g",
    { class: "lob-eye-peek" },
    [
      ["circle", { cx: "45", cy: "32", r: "4", fill: "#0a1014" }],
      ["circle", { cx: "46", cy: "30.8", r: "1.6", fill: GLINT }],
    ],
  ],
];
const CLOSED_EYES: Art = [
  [
    "g",
    {
      class: "lob-eye-closed",
      fill: "none",
      stroke: "#0a1014",
      "stroke-linecap": "round",
      "stroke-width": "3",
    },
    [
      ["path", { d: "M39 33 Q45 28 51 33" }],
      ["path", { d: "M69 33 Q75 28 81 33" }],
    ],
  ],
];

const FRAME_CLASSES: Readonly<Partial<Record<LobsterPetPaletteId, string>>> = {
  heisenbug: "lob-heisenbug-frame",
  cryptid: "lob-cryptid-frame",
  balloon: "lob-balloon-frame",
};

const claw = (side: "l" | "r", ...shapes: ArtNode[]): Art => [
  ["g", { class: `lob-claw lob-claw--${side}` }, shapes],
];

/** The drawing from back to front. The names stay the same as long as the shapes do. */
function lobsterLayers(look: LobsterPetLook, options: LobsterOptions): Map<string, Art> {
  const palette = look.palette.id;
  const geometry = GEOMETRY[palette];
  const retro = palette === "retro" || palette === "goldenretro";
  const flatpack = palette === "flatpack";
  const clawProp = options.shell ? undefined : CLAW_PROPS[palette];
  const headwear = HEADWEAR.has(look.accessory);
  const layers = new Map<string, Art>();
  const add = (name: string, art: Art | undefined | false) => {
    if (art) {
      layers.set(name, art);
    }
  };

  if (geometry) {
    add(`geometry ${palette}`, geometry);
  } else {
    add(
      retro ? "antennae retro" : `antennae ${look.antennae}`,
      retro ? RETRO_ANTENNAE : ANTENNAE[look.antennae],
    );
    add("tail", look.tailFan && TAIL_FAN);
    add("left claw", claw("l", LEFT_CLAW));
    add(
      clawProp ? `right claw ${palette}` : "right claw",
      !retro && claw("r", ...(clawProp ?? []), RIGHT_CLAW),
    );
    add("ghosts", palette === "heisenbug" && GLITCH_GHOSTS);
    add("dome", DOME);
    add("half", (palette === "split" || palette === "geode") && SPLIT_HALF);
    if (palette === "selene") {
      const phase = Math.round(moonPhaseFraction(new Date()) * 8) % 8;
      add(`moon ${phase}`, MOONS[phase]);
    }
    add(`pattern ${palette}`, PATTERNS[palette]);
    if (palette === "tinfoil") {
      add(headwear ? "tinfoil" : "tinfoil hat", headwear ? TINFOIL : TINFOIL_WITH_HAT);
    }
    add("freckles", look.freckles && !UNFRECKLED.has(palette) && FRECKLES);
    add("highlight", palette !== "invisible" && HIGHLIGHT);
    add("open eyes", OPEN_EYES);
    add("peeking eye", options.sleeping && !options.reading && PEEKING_EYE);
    add("closed eyes", CLOSED_EYES);
  }
  add("retro face", retro && RETRO_FACE);
  add("retro claw", retro && claw("r", ...RETRO_MEGA_CLAW));
  add("frown", options.grumpy && !retro && (!geometry || palette === "pixel") && GRUMPY_FACE);
  if (look.accessory !== "none" && !options.shell && !flatpack) {
    add(`accessory ${look.accessory}`, ACCESSORIES[look.accessory]);
  }
  add("bindle", options.bindle && !retro && !flatpack && !clawProp && BINDLE);
  add(
    "cap",
    options.sailorCap &&
      !options.shell &&
      !flatpack &&
      !headwear &&
      palette !== "tinfoil" &&
      SAILOR_CAP,
  );
  add("book", options.reading && READING_BOOK);
  return layers;
}

/**
 * Draws a lobster into an <svg> element. An update keeps the nodes of the layers that stay, so
 * their animations go on.
 */
export class LobsterFigure {
  private readonly frame = drawShape("g", {});
  private readonly layers = new Map<string, Node[]>();

  constructor(svg: SVGElement) {
    svg.append(this.frame);
  }

  update(look: LobsterPetLook, options: LobsterOptions): void {
    const layers = lobsterLayers(look, options);
    for (const [name, nodes] of this.layers) {
      if (!layers.has(name)) {
        nodes.forEach((node) => node.parentNode?.removeChild(node));
        this.layers.delete(name);
      }
    }
    let next = this.frame.firstChild;
    for (const [name, art] of layers) {
      let nodes = this.layers.get(name);
      if (!nodes) {
        nodes = drawArt(art);
        this.layers.set(name, nodes);
      }
      for (const node of nodes) {
        if (node === next) {
          next = next.nextSibling;
        } else {
          this.frame.insertBefore(node, next);
        }
      }
    }
    const frameClass = FRAME_CLASSES[look.palette.id];
    if (frameClass) {
      this.frame.setAttribute("class", frameClass);
    } else {
      this.frame.removeAttribute("class");
    }
    this.closeEyes(options);
  }

  private closeEyes({ shell, sleeping, standalone, reading }: LobsterOptions): void {
    const closed = shell || (sleeping && !reading);
    const styles = {
      ".lob-eye-open": closed ? "display:none" : "",
      ".lob-eye-closed": closed ? "opacity:1" : standalone || reading ? "display:none" : "",
    };
    for (const [selector, style] of Object.entries(styles)) {
      for (const eye of this.frame.querySelectorAll<SVGElement>(selector)) {
        if (style) {
          eye.style.cssText = style;
        } else {
          eye.removeAttribute("style");
        }
      }
    }
  }
}
