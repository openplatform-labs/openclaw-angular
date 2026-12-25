import type { LobsterPetLook } from "@ui/components/lobster-pet-contract.ts";
import { drawShape } from "./art";
import { LOBSTER_SVG_ATTRIBUTES, LobsterFigure, type LobsterOptions } from "./lobster-figure";
import { useLobsterStyles } from "./lobster-styles";

/** Substitute for ui/src/components/lobster-pet-look.tsx: a lobster outside a template. */
export function renderLobsterSvg(
  look: LobsterPetLook,
  options: LobsterOptions = {},
): DocumentFragment {
  useLobsterStyles();
  const svg = drawShape("svg", LOBSTER_SVG_ATTRIBUTES);
  new LobsterFigure(svg).update(look, options);
  const fragment = document.createDocumentFragment();
  fragment.append(svg);
  return fragment;
}
