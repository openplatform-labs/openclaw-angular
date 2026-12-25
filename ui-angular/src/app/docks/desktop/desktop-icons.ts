import { type IconNode, strokeIconData } from "@ui/components/icon-data-types.ts";
import { iconFor } from "../../shared/ui/icons";

const path = (d: string): IconNode => ["path", { d }];
const corners =
  "M8 3H5a2 2 0 0 0-2 2v3m13-5h3a2 2 0 0 1 2 2v3M3 16v3a2 2 0 0 0 2 2h3m8 0h3a2 2 0 0 0 2-2v-3";
const speaker: IconNode = ["polygon", { points: "11 5 6 9 3 9 3 15 6 15 11 19 11 5" }];

/** The icons of the panel. Those that are drawn here are in the views of ui/src, not in its set. */
export const DESKTOP_ICONS = {
  back: iconFor("arrowLeft"),
  browser: iconFor("chrome"),
  chevronDown: iconFor("chevronDown"),
  chevronLeft: iconFor("chevronLeft"),
  close: iconFor("x"),
  collapse: iconFor("sessionPanelRestore"),
  dockBottom: iconFor("panelBottomOpen"),
  dockRight: iconFor("panelRightOpen"),
  expand: iconFor("sessionPanelExpand"),
  externalLink: iconFor("externalLink"),
  eye: iconFor("eye"),
  hand: iconFor("hand"),
  loader: iconFor("loader"),
  lock: iconFor("lock"),
  maximize: iconFor("maximize"),
  minimize: iconFor("minimize"),
  monitor: iconFor("monitor"),
  more: iconFor("moreHorizontal"),
  refresh: iconFor("refresh"),
  terminal: iconFor("terminal"),

  audioOff: strokeIconData([speaker, path("m17 9 6 6m0-6-6 6")]),
  audioOn: strokeIconData([speaker, path("M15.5 8.5a5 5 0 0 1 0 7m3-10a9 9 0 0 1 0 13")]),
  cursor: strokeIconData([path("m4 3 7 18 2-8 8-2Z")]),
  disconnect: strokeIconData([
    path(
      "m19 5 3-3M2 22l3-3M6.3 20.3l-2.6-2.6a1 1 0 0 1 0-1.4l3.6-3.6a1 1 0 0 1 1.4 0l2.6 2.6a1 1 0 0 1 0 1.4l-3.6 3.6a1 1 0 0 1-1.4 0ZM17.7 3.7l2.6 2.6a1 1 0 0 1 0 1.4l-3.6 3.6a1 1 0 0 1-1.4 0l-2.6-2.6a1 1 0 0 1 0-1.4l3.6-3.6a1 1 0 0 1 1.4 0ZM9 11l2-2m2 6 2-2",
    ),
  ]),
  exitFullscreen: strokeIconData([
    path(
      "M8 3v3a2 2 0 0 1-2 2H3m13-5v3a2 2 0 0 0 2 2h3M3 16h3a2 2 0 0 1 2 2v3m8 0v-3a2 2 0 0 1 2-2h3",
    ),
  ]),
  fullscreen: strokeIconData([path(corners)]),
  keyboard: strokeIconData([
    ["rect", { width: 20, height: 14, x: 2, y: 5, rx: 2 }],
    path("M6 9h.01M10 9h.01M14 9h.01M18 9h.01M6 13h.01M10 13h.01M14 13h.01M18 13h.01M8 17h8"),
  ]),
  pictureInPicture: strokeIconData([
    ["rect", { x: 2, y: 3, width: 20, height: 18, rx: 2 }],
    ["rect", { x: 12, y: 11, width: 7, height: 7, rx: 1 }],
  ]),
} as const;

/** One for each size of the picture. */
export const DESKTOP_SIZING_ICONS = {
  fit: strokeIconData([path(corners)]),
  actual: strokeIconData([
    path("M4 5h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z"),
    path("M6 9h.01M18 15h.01"),
  ]),
  "fit-height": strokeIconData([path("m8 6 4-4 4 4M12 2v20m-4-4 4 4 4-4")]),
  "fit-width": strokeIconData([path("m6 8-4 4 4 4M2 12h20m-4-4 4 4-4 4")]),
  match: strokeIconData([
    path("M12 17H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v6M12 17v4M8 21h4"),
    path("M19 14v-1m0 9v-1m-4-4h-1m9 0h-1m-5.8-2.8-.7-.7m7 7-.7-.7m-5.6 0-.7.7m7-7-.7.7"),
    path("M21 17a2 2 0 1 0-4 0 2 2 0 0 0 4 0"),
  ]),
} as const;
