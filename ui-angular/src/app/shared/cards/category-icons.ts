import { strokeIconData, strokePathData } from "@ui/components/icon-data-types.ts";
import { templateCategories } from "@ui/lib/template-categories.ts";
import { iconFor, type IconData, type IconName } from "../ui/icons";

const REGISTRY_ICONS: ReadonlyMap<string, IconName | IconData> = new Map<
  string,
  IconName | IconData
>([
  ["activity", "activity"],
  ["zap", "zap"],
  ["list-checks", "listChecks"],
  ["shapes", "shapes"],
  ["settings-2", "slidersHorizontal"],
  ["book-open", "book"],
  ["brain", "brain"],
  ["bot", "bot"],
  [
    "database",
    strokePathData(
      "M3 5a9 3 0 1 0 18 0a9 3 0 1 0 -18 0",
      "M3 5V19A9 3 0 0 0 21 19V5",
      "M3 12A9 3 0 0 0 21 12",
    ),
  ],
  ["git-branch", "gitPullRequest"],
  ["globe", "globe"],
  ["message-circle", "messageSquare"],
  ["message-square", "messageSquare"],
  ["mic", "mic"],
  ["monitor", "monitor"],
  ["package", "box"],
  ["palette", "palette"],
  ["shield", "shield"],
  ["wrench", "settings"],
  ["plug", "plug"],
  ["code-xml", strokePathData("m18 16 4-4-4-4", "m6 8-4 4 4 4", "m14.5 4-5 16")],
  ["server", "server"],
  [
    "files",
    strokePathData(
      "M15 2h-4a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V8",
      "M16.706 2.706A2.4 2.4 0 0 0 15 2v5a1 1 0 0 0 1 1h5a2.4 2.4 0 0 0-.706-1.706z",
      "M5 7a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h8a2 2 0 0 0 1.732-1",
    ),
  ],
  ["inbox", "inbox"],
  ["list-todo", "listTodo"],
  [
    "calendar-days",
    strokeIconData([
      ["path", { d: "M8 2v3" }],
      ["path", { d: "M16 2v3" }],
      ["rect", { x: "3", y: "3", width: "18", height: "18", rx: "2" }],
      ["path", { d: "M3 9h18" }],
      ["path", { d: "M8 13h.01" }],
      ["path", { d: "M12 13h.01" }],
      ["path", { d: "M16 13h.01" }],
      ["path", { d: "M8 17h.01" }],
      ["path", { d: "M12 17h.01" }],
      ["path", { d: "M16 17h.01" }],
    ]),
  ],
  [
    "wallet-cards",
    strokeIconData([
      [
        "path",
        {
          d: "M3 11h3.75a2 2 0 0 1 1.6.8l.45.6a4 4 0 0 0 6.4 0l.45-.6a2 2 0 0 1 1.6-.8H21",
        },
      ],
      ["path", { d: "M3 7h18" }],
      ["rect", { x: "3", y: "3", width: "18", height: "18", rx: "2" }],
    ]),
  ],
  [
    "megaphone",
    strokePathData(
      "M11 6a13 13 0 0 0 8.4-2.8A1 1 0 0 1 21 4v12a1 1 0 0 1-1.6.8A13 13 0 0 0 11 14H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2z",
      "M6 14a12 12 0 0 0 2.4 7.2 2 2 0 0 0 3.2-2.4A8 8 0 0 1 10 14",
      "M8 6v8",
    ),
  ],
  [
    "chart-no-axes-combined",
    strokePathData(
      "M12 16v5",
      "M16 14.639V21",
      "M20 10.656V21",
      "m22 3-8.646 8.646a.5.5 0 0 1-.708 0L9.354 8.354a.5.5 0 0 0-.707 0L2 15",
      "M4 18.463V21",
      "M8 14.656V21",
    ),
  ],
  [
    "workflow",
    strokeIconData([
      ["rect", { width: "8", height: "8", x: "3", y: "3", rx: "2" }],
      ["path", { d: "M7 11v4a2 2 0 0 0 2 2h4" }],
      ["rect", { width: "8", height: "8", x: "13", y: "13", rx: "2" }],
    ]),
  ],
  ["search", "search"],
]);

const resolve = (icon: IconName | IconData) => (typeof icon === "string" ? iconFor(icon) : icon);

/** The icon that the plugin registry names for a category. Unknown names get a box. */
export function registryCategoryIcon(icon: string | undefined): IconData {
  return resolve(REGISTRY_ICONS.get(icon ?? "") ?? "box");
}

/** The icon of a template category. The empty slug stands for all categories. */
export function templateCategoryIcon(slug: string): IconData | undefined {
  const category = templateCategories.find(([candidate]) => candidate === slug);
  return category && resolve(category[2]);
}

/**
 * The icon of a category in the plugin catalog: the one that templates use for the same category,
 * otherwise the one that the registry names. Draw it with `svg[appIcon]`.
 */
export function categoryIcon(category: { slug: string; icon?: string }): IconData {
  return templateCategoryIcon(category.slug) ?? registryCategoryIcon(category.icon);
}
