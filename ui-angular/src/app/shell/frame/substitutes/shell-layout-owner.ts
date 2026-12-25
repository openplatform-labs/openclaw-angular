import { signal } from "@angular/core";
import type { ShellLayoutTraits } from "@ui/app/shell-layout-owner.ts";

export type { ShellLayoutTraits } from "@ui/app/shell-layout-owner.ts";

const TRAIT_CLASSES = {
  pluginEmbed: "content--plugin-embed",
  hubHeader: "content--hub-header",
  toolbarHeader: "content--toolbar-header",
  settingsPage: "content--settings-page",
  settingsWide: "content--settings-wide",
  settingsWorkspace: "content--settings-workspace",
  cronEditor: "content--cron-editor",
  memoryPage: "content--memory-page",
  logsPage: "content--logs-page",
  activityPage: "content--activity-page",
  terminalPage: "content--terminal-page",
  portalsPage: "content--portals-page",
  portalExpanded: "content--portal-expanded",
} satisfies Record<keyof ShellLayoutTraits, string>;

const TRAITS = Object.keys(TRAIT_CLASSES).filter((key): key is keyof ShellLayoutTraits =>
  Object.hasOwn(TRAIT_CLASSES, key),
);

const contentOwners = new WeakMap<Element, ShellLayoutOwner>();

export function shellLayoutOwnerForHost(host: Element): ShellLayoutOwner | undefined {
  const content = host.isConnected ? host.closest("main.content") : null;
  return content ? contentOwners.get(content) : undefined;
}

/**
 * Replaces ui/src/app/shell-layout-owner.ts. What the open page asks of the shell around it: layout
 * traits, a place for its header actions, and the controls that floating cards must not cover.
 */
export class ShellLayoutOwner {
  readonly #reporters = new Map<object, { host: Element; traits: ShellLayoutTraits }>();
  readonly #footerControls = new Set<HTMLElement>();
  readonly #headerActions = signal<HTMLElement | undefined>(undefined);
  #content?: Element;

  readonly contentRef = (content: Element | undefined): void => {
    if (content === this.#content) {
      return;
    }
    if (this.#content) {
      contentOwners.delete(this.#content);
    }
    this.#content = content;
    if (content) {
      contentOwners.set(content, this);
      this.#apply();
    }
  };

  record(token: object, host: Element, traits: ShellLayoutTraits): void {
    if (!this.#content?.contains(host) || !TRAITS.some((key) => traits[key])) {
      this.clear(token);
      return;
    }
    const previous = this.#reporters.get(token);
    if (previous?.host === host && sameTraits(previous.traits, traits)) {
      return;
    }
    this.#reporters.set(token, { host, traits: { ...traits } });
    this.#apply();
  }

  clear(token: object): void {
    if (this.#reporters.delete(token)) {
      this.#apply();
    }
  }

  readonly headerActionsSlot = (): HTMLElement | undefined => this.#headerActions();

  readonly registerHeaderActions = (slot: HTMLElement): (() => void) => {
    this.#headerActions.set(slot);
    return () => this.#headerActions.set(undefined);
  };

  registerFooterControlSurface(element: HTMLElement): () => void {
    this.#footerControls.add(element);
    return () => this.#footerControls.delete(element);
  }

  readonly footerControlsOverlap = (
    bounds: Pick<DOMRectReadOnly, "left" | "right" | "top" | "bottom">,
  ): boolean => {
    for (const surface of this.#footerControls) {
      if (
        !surface.isConnected ||
        !this.#content?.contains(surface) ||
        !surface.checkVisibility({ checkOpacity: true, visibilityProperty: true })
      ) {
        continue;
      }
      const rect = surface.getBoundingClientRect();
      if (
        rect.width > 0 &&
        rect.height > 0 &&
        rect.left < bounds.right &&
        rect.right > bounds.left &&
        rect.top < bounds.bottom &&
        rect.bottom > bounds.top
      ) {
        return true;
      }
    }
    return false;
  };

  get current(): ShellLayoutTraits {
    const traits: ShellLayoutTraits = {};
    for (const [token, reporter] of this.#reporters) {
      if (!this.#content?.contains(reporter.host)) {
        this.#reporters.delete(token);
        continue;
      }
      for (const key of TRAITS) {
        if (reporter.traits[key]) {
          traits[key] = true;
        }
      }
    }
    return traits;
  }

  #apply(): void {
    const traits = this.current;
    for (const key of TRAITS) {
      this.#content?.classList.toggle(TRAIT_CLASSES[key], Boolean(traits[key]));
    }
  }

  dispose(): void {
    this.#footerControls.clear();
    this.#reporters.clear();
    this.#apply();
  }
}

function sameTraits(previous: ShellLayoutTraits, next: ShellLayoutTraits): boolean {
  return TRAITS.every((key) => Boolean(previous[key]) === Boolean(next[key]));
}
