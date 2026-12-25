// Written by ../generate-artwork.mjs. Do not edit.
import type { ThemeCritterId } from "@openclaw/gateway-protocol/theme";
import type { Art } from "../art";
export const THEME_CRITTERS: Readonly<Record<ThemeCritterId, Art>> = {
  penguin: [
    [
      "svg",
      {
        class: "lobster-pet__svg",
        viewBox: "0 0 120 105",
        preserveAspectRatio: "none",
        "aria-hidden": "true",
      },
      [
        ["ellipse", { cx: "46", cy: "99", rx: "12", ry: "4.5", fill: "#f5921b" }],
        ["ellipse", { cx: "72", cy: "99", rx: "12", ry: "4.5", fill: "#f5921b" }],
        ["ellipse", { cx: "59", cy: "62", rx: "31", ry: "39", fill: "#151515" }],
        ["path", { d: "M30 56 Q14 70 26 88 Q34 80 36 62 Z", fill: "#151515" }],
        ["path", { d: "M88 56 Q104 70 92 88 Q84 80 82 62 Z", fill: "#151515" }],
        ["ellipse", { cx: "60", cy: "70", rx: "19", ry: "27", fill: "#f2f2f2" }],
        ["ellipse", { cx: "60", cy: "40", rx: "17", ry: "12", fill: "#f2f2f2" }],
        ["circle", { cx: "52", cy: "39", r: "4.6", fill: "#ffffff" }],
        ["circle", { cx: "68", cy: "39", r: "4.6", fill: "#ffffff" }],
        ["circle", { cx: "53.5", cy: "39.5", r: "2.4", fill: "#0a1014" }],
        ["circle", { cx: "69.5", cy: "39.5", r: "2.4", fill: "#0a1014" }],
        ["path", { d: "M60 44 L79 49 L60 54 Q56 49 60 44 Z", fill: "#f5921b" }],
        [
          "g",
          { transform: "translate(0 3) rotate(-8 60 24)" },
          [
            ["ellipse", { cx: "60", cy: "26", rx: "30", ry: "5.5", fill: "#d40000" }],
            ["path", { d: "M40 26 Q42 6 60 5 Q78 6 80 26 Z", fill: "#ee0000" }],
            ["path", { d: "M41 22 Q60 18 79 22 L79 26 L41 26 Z", fill: "#a60000" }],
            [
              "path",
              {
                d: "M48 9 Q60 4 72 9",
                stroke: "#ff6b6b",
                "stroke-width": "2",
                fill: "none",
                "stroke-linecap": "round",
                opacity: "0.7",
              },
            ],
          ],
        ],
      ],
    ],
  ],
  fedora: [
    [
      "svg",
      {
        class: "lobster-pet__svg",
        viewBox: "0 0 120 105",
        preserveAspectRatio: "none",
        "aria-hidden": "true",
      },
      [
        ["ellipse", { cx: "60", cy: "82", rx: "54", ry: "11", fill: "#d40000" }],
        ["path", { d: "M26 80 Q28 30 60 26 Q92 30 94 80 Z", fill: "#ee0000" }],
        [
          "path",
          { d: "M52 30 Q60 24 68 30 Q64 40 60 42 Q56 40 52 30 Z", fill: "#c40000", opacity: "0.7" },
        ],
        ["path", { d: "M28 66 Q60 58 92 66 L92 78 Q60 72 28 78 Z", fill: "#a60000" }],
        [
          "path",
          {
            d: "M40 36 Q50 29 58 28",
            stroke: "#ff6b6b",
            "stroke-width": "3",
            fill: "none",
            "stroke-linecap": "round",
            opacity: "0.7",
          },
        ],
        [
          "ellipse",
          {
            cx: "60",
            cy: "82",
            rx: "54",
            ry: "11",
            fill: "none",
            stroke: "#a60000",
            "stroke-width": "1.5",
          },
        ],
      ],
    ],
  ],
};
export const THEME_CRITTER_TITLES: Readonly<Record<ThemeCritterId, string>> = {
  penguin: "on loan from the kernel",
  fedora: "a hat. nobody underneath",
};
