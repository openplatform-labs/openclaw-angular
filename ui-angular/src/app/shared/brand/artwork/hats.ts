// Written by ../generate-artwork.mjs. Do not edit.
import type { ThemeAvatarHatId } from "@openclaw/gateway-protocol/theme";
import type { Art } from "../art";
const HATS = {
  crown: [
    ["path", { d: "M46 12 L46 2 L53 8 L60 0 L67 8 L74 2 L74 12 Q60 8 46 12 Z", fill: "#f6c945" }],
  ],
  santa: [
    [
      "g",
      {},
      [
        ["path", { d: "M47 10 Q54 1 68 3 L72 9 Z", fill: "#e0312f" }],
        ["circle", { cx: "71", cy: "3.5", r: "3.5", fill: "#f5f7fa" }],
        ["ellipse", { cx: "59", cy: "10.5", rx: "15", ry: "3.5", fill: "#f5f7fa" }],
      ],
    ],
  ],
  pumpkin: [
    [
      "g",
      {},
      [
        ["ellipse", { cx: "60", cy: "6.5", rx: "8.5", ry: "5.5", fill: "#e8871e" }],
        [
          "path",
          {
            d: "M56 2.5 Q56 6.5 56 10.5 M64 2.5 Q64 6.5 64 10.5",
            stroke: "#c96a10",
            "stroke-width": "1.5",
            fill: "none",
          },
        ],
        [
          "path",
          {
            d: "M60 1.5 Q60.5 0 63 0.5",
            stroke: "#4c9a4c",
            "stroke-width": "2.5",
            "stroke-linecap": "round",
            fill: "none",
          },
        ],
      ],
    ],
  ],
  party: [
    [
      "g",
      {},
      [
        ["path", { d: "M52 11 L60 0.5 L68 11 Z", fill: "#7c5cff" }],
        ["path", { d: "M55.5 6.5 L64.5 6.5", stroke: "#ffd166", "stroke-width": "2" }],
        ["circle", { cx: "60", cy: "1", r: "2.4", fill: "#ff5c8a" }],
      ],
    ],
  ],
} satisfies Record<string, Art>;
export const LOBSTER_HATS: Readonly<Record<keyof typeof HATS, Art>> = HATS;
export const AVATAR_HATS: Readonly<Record<ThemeAvatarHatId, Art>> = {
  fedora: [
    [
      "svg",
      { class: "identity-avatar__hat-svg", viewBox: "0 0 100 100", "aria-hidden": "true" },
      [
        [
          "g",
          { transform: "rotate(-12 60 25)" },
          [
            ["ellipse", { cx: "60", cy: "27", rx: "27", ry: "5", fill: "#d40000" }],
            ["path", { d: "M43 27 Q45 7 60 6 Q75 7 77 27 Z", fill: "#ee0000" }],
            ["path", { d: "M44 22 Q60 18 76 22 L76 27 L44 27 Z", fill: "#a60000" }],
            [
              "path",
              {
                d: "M50 10 Q60 6 70 10",
                stroke: "#ff6b6b",
                "stroke-width": "1.8",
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
  crown: [
    [
      "svg",
      { class: "identity-avatar__hat-svg", viewBox: "0 0 100 100", "aria-hidden": "true" },
      [
        [
          "g",
          { transform: "translate(60 27) rotate(-12) scale(2.2) translate(-60 -11)" },
          HATS.crown,
        ],
      ],
    ],
  ],
  santa: [
    [
      "svg",
      { class: "identity-avatar__hat-svg", viewBox: "0 0 100 100", "aria-hidden": "true" },
      [
        [
          "g",
          { transform: "translate(60 27) rotate(-12) scale(2.2) translate(-60 -10.5)" },
          HATS.santa,
        ],
      ],
    ],
  ],
  party: [
    [
      "svg",
      { class: "identity-avatar__hat-svg", viewBox: "0 0 100 100", "aria-hidden": "true" },
      [
        [
          "g",
          { transform: "translate(60 27) rotate(-12) scale(2.2) translate(-60 -11)" },
          HATS.party,
        ],
      ],
    ],
  ],
  pumpkin: [
    [
      "svg",
      { class: "identity-avatar__hat-svg", viewBox: "0 0 100 100", "aria-hidden": "true" },
      [
        [
          "g",
          { transform: "translate(60 27) rotate(-12) scale(2.2) translate(-60 -12)" },
          HATS.pumpkin,
        ],
      ],
    ],
  ],
};
