import {
  afterRenderEffect,
  computed,
  DOCUMENT,
  inject,
  Injectable,
  signal,
  untracked,
} from "@angular/core";
import { focusProgrammatically } from "@ui/lib/programmatic-focus.ts";
import { resolveScrollBehavior } from "@ui/lib/scroll-behavior.ts";
import { SkillWorkshopStore } from "./skill-workshop.store";

/** Marks the button of a row that opens a page, with a value that names it. */
export const ROW_ATTRIBUTE = "data-workshop-row";

/**
 * Opens and closes the page of a skill or draft. The focus goes to its heading, and back to the row
 * that led there. Provide it on the page.
 */
@Injectable()
export class WorkshopNavigation {
  readonly #store = inject(SkillWorkshopStore);
  readonly #document = inject(DOCUMENT);

  /** The part below the header. */
  readonly panel = signal<HTMLElement | undefined>(undefined);
  /** What the page shows instead of the list. */
  readonly detail = computed(() => {
    const { draft, skill } = this.#store.pageTarget();
    const viewer = this.#store.viewer();
    return (skill || draft) && !this.#store.plugin() && this.#store.snapshot() && viewer
      ? viewer.target.draftId
        ? "draft"
        : "skill"
      : null;
  });
  /** An action that may replace the button that started it. */
  readonly #busy = computed(() => {
    const plugin = this.#store.plugin();
    return (
      this.#store.pendingAction() !== null ||
      this.#store.listRead().error !== undefined ||
      (plugin?.status === "off" && plugin.enabling) ||
      (plugin?.status === "checking" && plugin.afterEnable)
    );
  });
  #opener: string | null = null;
  #scroll = false;

  constructor() {
    let previous: "skill" | "draft" | null = null;
    let wasBusy = false;
    afterRenderEffect(() => {
      const detail = this.detail();
      const busy = this.#busy();
      untracked(() => {
        if (detail && this.#scroll) {
          this.#scroll = false;
          this.panel()?.scrollIntoView({
            block: "start",
            behavior: resolveScrollBehavior("auto"),
          });
        }
        if (previous && !detail) {
          this.#restoreFocus();
        } else if (wasBusy && !busy) {
          // The button of the action may be gone after it.
          this.focusPanel();
        }
        previous = detail;
        wasBusy = busy;
      });
    });
  }

  open(): void {
    this.#opener =
      this.#document.activeElement
        ?.closest(".sw-row")
        ?.querySelector(`[${ROW_ATTRIBUTE}]`)
        ?.getAttribute(ROW_ATTRIBUTE) ?? null;
    this.#scroll = true;
    this.#store.openPage();
  }

  close(): void {
    this.#store.closePage();
  }

  /** For `[registerHeading]` of the detail page. */
  readonly focusHeading = (heading: HTMLHeadingElement): void => {
    if (this.#focusLost()) {
      heading.tabIndex = -1;
      focusProgrammatically(heading, { preventScroll: true });
    }
  };

  /** Puts the focus on the panel, unless something has it. */
  focusPanel(): void {
    const panel = this.panel();
    if (panel && this.#focusLost()) {
      panel.tabIndex = -1;
      focusProgrammatically(panel, { preventScroll: true });
    }
  }

  #focusLost(): boolean {
    const { activeElement, body } = this.#document;
    return !activeElement || activeElement === body;
  }

  #restoreFocus(): void {
    const rows = this.panel()?.querySelectorAll<HTMLElement>(`[${ROW_ATTRIBUTE}]`) ?? [];
    const row = [...rows].find((entry) => entry.getAttribute(ROW_ATTRIBUTE) === this.#opener);
    if (row && this.#focusLost()) {
      focusProgrammatically(row);
    }
    this.#opener = null;
    this.focusPanel();
  }
}
