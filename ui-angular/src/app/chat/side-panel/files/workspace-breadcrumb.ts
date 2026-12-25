import {
  afterRenderEffect,
  computed,
  DestroyRef,
  DOCUMENT,
  signal,
  type Signal,
} from "@angular/core";
import { registerChatSessionOptionalEnglish } from "@ui/i18n/locales/en-chat-session-optional.ts";
import { cancelLayout, scheduleLayout } from "@ui/lib/layout-frame.ts";
import { observeFontLoading } from "@ui/lib/reactive/font-loading.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { splitWorkspaceFilename } from "@ui/pages/chat/components/chat-session-workspace-catalog.ts";
import { createResizeObserver } from "../../../core/adapters/observers";
import {
  adapterInjector,
  sameScope,
  type AdapterOptions,
} from "../../../core/adapters/owner-context";

registerEnglishCatalog(registerChatSessionOptionalEnglish);

export type BreadcrumbFolder = { readonly path: string; readonly label: string };

export type BreadcrumbSource = {
  readonly path: string;
  readonly rootLabel: string;
  /** Stands in place of the folders, for a file that is not in the workspace. */
  readonly sourceLabel?: string;
  /** The shown name, when it is not the last part of the path. */
  readonly name?: string;
};

export function breadcrumbFolders(source: BreadcrumbSource): BreadcrumbFolder[] {
  const parts = source.path.split("/").filter(Boolean);
  if (source.sourceLabel || !parts.length) {
    return [];
  }
  return [
    { path: "", label: source.rootLabel },
    ...parts
      .slice(0, -1)
      .map((label, index) => ({ label, path: parts.slice(0, index + 1).join("/") })),
  ];
}

const breadcrumbName = (source: BreadcrumbSource): string =>
  source.name ?? (source.path.split("/").at(-1) || source.rootLabel);

/** Shortens a name in the middle. The extension stays, and more is left of the start. */
export function shortenFilename(name: string, fits: (candidate: string) => boolean): string {
  const { stem, extension } = splitWorkspaceFilename(name);
  const characters = Array.from(stem);
  let low = 0;
  let high = characters.length - 1;
  let fitted = `…${extension}`;
  while (low <= high) {
    const count = Math.floor((low + high) / 2);
    const start = Math.ceil(count * 0.6);
    const end = count - start;
    const candidate = `${characters.slice(0, start).join("")}…${end ? characters.slice(-end).join("") : ""}${extension}`;
    if (fits(candidate)) {
      fitted = candidate;
      low = count + 1;
    } else {
      high = count - 1;
    }
  }
  return fitted;
}

export type BreadcrumbFit = {
  readonly hidden: readonly string[];
  /** What remains for the name. */
  readonly room: number;
};

/**
 * Hides folders until the path fits: first those in the middle, then the root and at last the
 * folder of the file.
 */
export function fitBreadcrumb(
  folders: readonly { readonly path: string; readonly width: number }[],
  size: { readonly available: number; readonly nameWidth: number; readonly menuWidth: number },
): BreadcrumbFit {
  let width = folders.reduce((sum, folder) => sum + folder.width, 0) + size.nameWidth;
  const hidden: string[] = [];
  const order = [
    ...folders.slice(1, -1),
    ...folders.slice(0, 1),
    ...(folders.length > 1 ? folders.slice(-1) : []),
  ];
  for (const folder of order) {
    if (width <= size.available) {
      break;
    }
    if (!hidden.length) {
      width += size.menuWidth;
    }
    width -= folder.width;
    hidden.push(folder.path);
  }
  return { hidden, room: Math.max(0, size.available - (width - size.nameWidth)) };
}

export type BreadcrumbElements = {
  container: () => HTMLElement | null | undefined;
  source: () => HTMLElement | null | undefined;
  /** The whole name, out of sight, to measure it. */
  name: () => HTMLElement | null | undefined;
  /** The shown name. Its font is used to shorten the text. */
  current: () => HTMLElement | null | undefined;
  /** The folder with its separator. A hidden folder must keep its width. */
  folder: (path: string) => HTMLElement | null | undefined;
};

export type WorkspaceBreadcrumbModel = {
  readonly folders: Signal<readonly (BreadcrumbFolder & { readonly hidden: boolean })[]>;
  /** The folders in the menu. Empty when all are on screen. */
  readonly hiddenFolders: Signal<readonly BreadcrumbFolder[]>;
  /** The index of the first hidden folder, where the menu stands. */
  readonly menuIndex: Signal<number>;
  readonly name: Signal<string>;
  readonly shownName: Signal<string>;
  readonly title: Signal<string>;
  readonly labels: Signal<{ readonly path: string; readonly hiddenFolders: string }>;
};

/** The path of a file or folder, fitted to its width. */
export function createWorkspaceBreadcrumb(
  source: () => BreadcrumbSource,
  elements: BreadcrumbElements,
  options?: AdapterOptions & {
    /** The width of the button that opens the menu of hidden folders. */
    menuWidth?: number;
  },
): WorkspaceBreadcrumbModel {
  const injector = adapterInjector(createWorkspaceBreadcrumb, options);
  const document = injector.get(DOCUMENT);
  const menuWidth = options?.menuWidth ?? 38;
  const current = computed(source, { equal: sameScope });
  const folders = computed(() => breadcrumbFolders(current()));
  const name = computed(() => breadcrumbName(current()));
  const fit = signal<{ hidden: readonly string[]; name: string; shownName: string }>({
    hidden: [],
    name: "",
    shownName: "",
  });
  let text: CanvasRenderingContext2D | null | undefined;

  const measure = () => {
    const container = elements.container();
    const nameElement = elements.current();
    if (!container?.isConnected || !container.clientWidth || !nameElement) {
      return;
    }
    const fullName = name();
    const nameWidth = elements.name()?.offsetWidth ?? nameElement.scrollWidth;
    const { hidden, room } = fitBreadcrumb(
      folders().map(({ path }) => ({ path, width: elements.folder(path)?.offsetWidth ?? 0 })),
      {
        available: Math.max(
          0,
          container.clientWidth -
            (current().sourceLabel ? (elements.source()?.offsetWidth ?? 0) : 0),
        ),
        nameWidth,
        menuWidth,
      },
    );
    let shownName = fullName;
    if (nameWidth > room) {
      text ??= document.createElement("canvas").getContext("2d");
      const context = text;
      if (context) {
        const { font, letterSpacing } = getComputedStyle(nameElement);
        context.font = font;
        context.letterSpacing = letterSpacing === "normal" ? "0px" : letterSpacing;
        shownName = shortenFilename(
          fullName,
          (candidate) => context.measureText(candidate).width <= room,
        );
      }
    }
    const next = { hidden, name: fullName, shownName };
    fit.update((previous) =>
      previous.name === next.name &&
      previous.shownName === next.shownName &&
      sameScope(previous.hidden, next.hidden)
        ? previous
        : next,
    );
  };
  const layoutKey = {};
  const schedule = () => scheduleLayout(layoutKey, measure);
  afterRenderEffect({ read: measure }, { injector });
  createResizeObserver(
    () => [elements.container()].filter((element) => element != null),
    schedule,
    {
      injector,
    },
  );
  const stopFonts = observeFontLoading(document.fonts, schedule);
  injector.get(DestroyRef).onDestroy(() => {
    cancelLayout(layoutKey);
    stopFonts();
  });

  const hiddenFolders = computed(() =>
    folders().filter((folder) => fit().hidden.includes(folder.path)),
  );
  return {
    folders: computed(() =>
      folders().map((folder) => ({ ...folder, hidden: fit().hidden.includes(folder.path) })),
    ),
    hiddenFolders,
    menuIndex: computed(() => folders().findIndex((folder) => fit().hidden.includes(folder.path))),
    name,
    // A text that was fitted for another name is never shown.
    shownName: computed(() => (fit().name === name() ? fit().shownName : name())),
    title: computed(() => current().path || name()),
    labels: computed(() => ({
      path: t("chat.workspaceFiles.desktop.filePath"),
      hiddenFolders: t("chat.workspaceFiles.desktop.hiddenFolders"),
    })),
  };
}
