import { computed, effect, linkedSignal, signal, untracked, type Signal } from "@angular/core";
import { registerChatComposerMenuEnglish } from "@ui/i18n/locales/en-chat-composer-menu.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { countSessionToolOverrides } from "@ui/lib/sessions/tool-overrides.ts";
import { uploadsEnabled } from "@ui/lib/uploads.ts";
import { resolveComposerSkills } from "@ui/pages/chat/composer-capability-catalog.ts";
import type {
  ChatComposerMenuSkill,
  ChatComposerPlusMenuView,
} from "@ui/pages/chat/composer-capability-types.ts";
import { libraryAddEntries, libraryPinEntries, selectLibraryItem } from "./library-view";
import { microphoneEntries, selectMicrophoneItem } from "./microphone-view";
import type { PlusMenuEntry } from "./plus-menu-entries";
import type { CapabilityInput, PlusMenuInput, PlusMenuOptions } from "./plus-menu-options";
import { createResourceSearch, type PlusMenuFocus } from "./resource-search";
import {
  attachmentItems,
  isAttachmentSource,
  pluginEntries,
  rootEntries,
  toggleWebSearch,
  type AttachmentMode,
} from "./root-view";
import { connectorEntries, sessionToolEntries, toggleTools } from "./session-tools-view";
import { skillsEntries, toggleSkill, type SkillsRead } from "./skills-view";

registerEnglishCatalog(registerChatComposerMenuEnglish);

/** The skills view has a search field that takes the place of its title. */
export interface PlusMenuSearch {
  readonly open: Signal<boolean>;
  readonly query: Signal<string>;
  readonly label: Signal<string>;
  setQuery(query: string): void;
  show(): void;
  /** Clears the text. False if it was not open. */
  hide(): boolean;
}

export interface PlusMenuState {
  /** Without uploads, skills, plugins and the like there is no button for the menu. */
  readonly available: Signal<boolean>;
  readonly disabled: Signal<boolean>;
  readonly open: Signal<boolean>;
  readonly view: Signal<ChatComposerPlusMenuView>;
  /** The session uses other skills, connectors or tools than the settings say. */
  readonly customized: Signal<boolean>;
  /** The rows of the view. */
  readonly entries: Signal<readonly PlusMenuEntry[]>;
  /** Of the skills view. */
  readonly search: PlusMenuSearch;

  setOpen(open: boolean): void;
  /** Runs a row. True when the menu closes with it. */
  select(id: string): boolean;
}

function createSkillsRead(input: Signal<PlusMenuInput>): Signal<SkillsRead> {
  type Rows = readonly ChatComposerMenuSkill[] | null;
  const promise = computed(() => input().capabilities?.skillsRead ?? null);
  const result = signal<{ promise: Promise<Rows>; rows: Rows | undefined } | null>(null);
  effect(() => {
    const current = promise();
    void current?.then(
      (rows) => result.set({ promise: current, rows }),
      () => result.set({ promise: current, rows: undefined }),
    );
  });
  return computed((): SkillsRead => {
    const current = promise();
    const { capabilities, toolOverrides } = input();
    if (!current) {
      return { state: "ready", skills: capabilities?.skills ?? null };
    }
    const done = result();
    if (done?.promise !== current) {
      return { state: "loading" };
    }
    return done.rows === undefined
      ? { state: "failed" }
      : { state: "ready", skills: resolveComposerSkills(done.rows, toolOverrides) };
  });
}

/**
 * The menu behind the plus button of a composer: files, skills, connectors, resources of apps,
 * and what plugins and the page add. The view calls `focus` targets after it rendered.
 *
 * Port of ui/src/pages/chat/components/chat-composer-plus-menu{,-content,-body,-subview}.tsx
 * without their elements. Create it in an injection context.
 */
export function createPlusMenu(
  options: PlusMenuOptions & { readonly focus?: (target: PlusMenuFocus) => void },
): PlusMenuState {
  const { attachments, capabilities, toolOverrides, inputHandle } = options;
  const focus = options.focus ?? (() => undefined);
  const actions = computed(() => options.pluginActions?.() ?? []);
  const toggles = computed(() => options.rootToggles?.() ?? []);
  const microphone = computed(() => options.microphone?.() !== undefined);
  const input = computed((): PlusMenuInput => ({
    capabilities: capabilities() ?? null,
    toolOverrides: toolOverrides(),
  }));
  const hasCapabilities = computed(() => input().capabilities !== null);
  const attachmentMode = computed((): AttachmentMode => {
    const { uploadConfig, imagesOnly } = attachments();
    return !uploadsEnabled(uploadConfig) ? "off" : imagesOnly ? "images" : "all";
  });
  const resourceCatalog = computed(() => {
    const catalog = attachmentMode() === "all" ? options.resources?.() : undefined;
    return catalog?.available() && catalog.servers().some((server) => server.mentionTool)
      ? catalog
      : undefined;
  });

  const open = signal(false);
  const requested = linkedSignal<boolean, ChatComposerPlusMenuView>({
    source: hasCapabilities,
    computation: () => "root",
  });
  const view = computed((): ChatComposerPlusMenuView => {
    const current = requested();
    const available =
      current === "microphone"
        ? microphone()
        : current === "resources"
          ? resourceCatalog() !== undefined
          : current.startsWith("plugin:")
            ? actions().some((action) => `plugin:${action.pluginId}` === current)
            : hasCapabilities();
    return available ? current : "root";
  });
  const expanded = signal<string | null>(null);
  const skills = createSkillsRead(input);

  const searching = signal(false);
  const query = signal("");
  const hideSearch = () => {
    if (!untracked(searching)) {
      return false;
    }
    searching.set(false);
    query.set("");
    if (untracked(open)) {
      focus({ item: "back" });
    }
    return true;
  };
  const changeView = (next: ChatComposerPlusMenuView) => {
    hideSearch();
    requested.set(next);
    focus("first");
  };
  const resources = createResourceSearch({
    catalog: resourceCatalog,
    shown: computed(() => open() && view() === "resources"),
    attachments,
    focus,
  });

  // The Gateway is asked for the skills, tools and libraries only once a view shows them.
  effect(() => {
    const current = view();
    if (open() && hasCapabilities()) {
      untracked(() => capabilities()?.onLoadView?.(current));
    }
  });
  effect(() => {
    if (open() && hasCapabilities()) {
      untracked(() => capabilities()?.onLoadSkills());
    }
  });

  // The devices are listed only while their view is on screen.
  const listsMicrophones = computed(() => open() && view() === "microphone");
  effect((onCleanup) => {
    if (listsMicrophones()) {
      untracked(() => options.microphone?.()?.onOpen(false));
      onCleanup(() => untracked(() => options.microphone?.()?.onClose()));
    }
  });

  const root = () =>
    rootEntries(input(), {
      attachments: attachmentItems(attachmentMode()),
      toggles: toggles(),
      actions: actions(),
      resources: resourceCatalog() !== undefined,
      microphone: microphone(),
    });
  const entries = computed((): readonly PlusMenuEntry[] => {
    const current = view();
    const picker = options.microphone?.();
    if (current === "microphone" && picker) {
      return microphoneEntries(picker);
    }
    if (current === "resources") {
      return resources.entries();
    }
    if (current.startsWith("plugin:")) {
      return pluginEntries(actions(), current.slice("plugin:".length)) ?? root();
    }
    const { capabilities: source, toolOverrides: overrides } = input();
    if (current === "root" || !source) {
      return root();
    }
    const capability: CapabilityInput = { capabilities: source, toolOverrides: overrides };
    if (current === "skills") {
      return skillsEntries(capability, skills(), query());
    }
    if (current === "connectors") {
      return connectorEntries(capability, expanded());
    }
    if (current === "session-tools") {
      return sessionToolEntries(capability);
    }
    return current === "libraries"
      ? libraryAddEntries(source.library)
      : libraryPinEntries(source.library, current.slice("library:".length));
  });

  const setOpen = (next: boolean) => {
    if (next && options.disabled()) {
      return;
    }
    open.set(next);
    if (next) {
      options.resources?.()?.refreshDeferred?.();
    } else {
      searching.set(false);
      query.set("");
      requested.set("root");
    }
  };

  /** Rows of the views that change what the session may use. Null when it is not one of them. */
  const selectCapability = (id: string, input: CapabilityInput): boolean | null => {
    const { capabilities: source } = input;
    if (selectLibraryItem(id, source.library, changeView)) {
      return false;
    }
    if (id.startsWith("skill:")) {
      toggleSkill(input, id.slice("skill:".length));
      return false;
    }
    if (id.startsWith("server:")) {
      const name = id.slice("server:".length);
      const server = source.mcpServers.find((entry) => entry.name === name);
      if (server && source.onOpenToolAccess) {
        const expanding = expanded() !== name;
        expanded.set(expanding ? name : null);
        if (expanding) {
          source.onOpenToolAccess(name);
        }
      } else if (server) {
        const row = connectorEntries(input, null)
          .flatMap((entry) => (entry.kind === "group" ? entry.items : [entry]))
          .find((entry) => entry.id === id);
        if (row?.kind === "server") {
          row.toggle();
        }
      }
      return false;
    }
    const server = expanded();
    if (server && (id === "tools-all" || id.startsWith("mcp-tool:"))) {
      toggleTools(input, server, id);
      return false;
    }
    switch (id) {
      case "open-skills":
        changeView("skills");
        return false;
      case "open-connectors":
        changeView("connectors");
        return false;
      case "open-session-tools":
        changeView("session-tools");
        return false;
      case "toggle-web-search":
        toggleWebSearch(input);
        return false;
      case "clear-overrides":
        if (!source.mutationBlockedReason) {
          focus({ item: "back" });
          source.onPatchToolOverrides(null);
        }
        return false;
      case "add-server":
        if (source.canAdmin) {
          source.onAddServer?.();
        }
        return source.canAdmin;
      case "manage-skills":
        source.onNavigate("skills");
        return true;
      case "manage-plugins":
        source.onNavigate("plugins");
        return true;
      default:
        return null;
    }
  };

  const select = (id: string): boolean => {
    const current = view();
    if (current === "resources") {
      const { close, leave } = resources.select(id);
      if (leave) {
        changeView("root");
      }
      return close;
    }
    const picker = options.microphone?.();
    if (current === "microphone" && picker && id !== "back") {
      return selectMicrophoneItem(picker, id);
    }
    if (isAttachmentSource(id)) {
      if (attachmentMode() !== "off") {
        inputHandle.open(id, () => {
          setOpen(false);
          return options.closePanel?.() ?? true;
        });
      }
      return false;
    }
    if (id === "back") {
      if (!hideSearch()) {
        changeView(current === "libraries" || current.startsWith("library:") ? "skills" : "root");
      }
      return false;
    }
    if (id.startsWith("plugin:")) {
      changeView(`plugin:${id.slice("plugin:".length)}`);
      return false;
    }
    if (id === "open-microphone" || id === "open-resources") {
      if (id === "open-resources") {
        resources.reopen();
      }
      changeView(id === "open-resources" ? "resources" : "microphone");
      return false;
    }
    const action = actions().find((entry) => `action:${entry.key}` === id);
    if (action) {
      if (!action.disabled) {
        action.run();
      }
      return !action.disabled;
    }
    const toggle = toggles().find((entry) => entry.value === id);
    if (toggle) {
      if (!toggle.disabled) {
        toggle.onChange(!toggle.checked);
      }
      return false;
    }
    const { capabilities: source, toolOverrides: overrides } = input();
    return source
      ? (selectCapability(id, { capabilities: source, toolOverrides: overrides }) ?? false)
      : false;
  };

  return {
    available: computed(
      () =>
        actions().length > 0 ||
        hasCapabilities() ||
        microphone() ||
        toggles().length > 0 ||
        attachmentMode() !== "off",
    ),
    disabled: options.disabled,
    open: open.asReadonly(),
    view,
    customized: computed(() => countSessionToolOverrides(toolOverrides()) > 0),
    entries,
    search: {
      open: computed(() => searching() && view() === "skills"),
      query: query.asReadonly(),
      label: computed(() => t("chat.composer.menu.searchSkills")),
      setQuery: (text) => query.set(text),
      show: () => {
        if (untracked(view) === "skills") {
          searching.set(true);
          focus("search");
        }
      },
      hide: hideSearch,
    },
    setOpen: (next) => untracked(() => setOpen(next)),
    select: (id) =>
      untracked(() => {
        const closes = select(id);
        if (closes) {
          setOpen(false);
        }
        return closes;
      }),
  };
}
