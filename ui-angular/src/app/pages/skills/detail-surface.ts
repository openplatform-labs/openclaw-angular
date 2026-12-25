import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
} from "@angular/core";
import { t } from "@ui/lib/reactive/i18n.ts";
import { DETAIL_SURFACE } from "./installed/skill-page-frame";

/**
 * Holds the page of one skill over the list, which stays mounted and hidden. It takes the focus from
 * the list, and gives it back to the row that led here.
 */
@Component({
  selector: "app-skills-detail-surface",
  template: "<ng-content />",
  host: {
    class: DETAIL_SURFACE,
    role: "region",
    tabindex: "-1",
    "[attr.aria-label]": "label()",
  },
  styles: `
    :host {
      display: block;
      min-width: 0;

      &:focus {
        outline: none;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SkillsDetailSurface {
  readonly list = input.required<HTMLElement>();
  /** What had the focus in the list last. */
  readonly opener = input.required<HTMLElement | null>();

  protected readonly label = computed(() => t("tabs.skills"));

  constructor() {
    const region = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const { ownerDocument: document } = region;
    let list: HTMLElement | undefined;
    let opener: HTMLElement | null = null;
    afterNextRender(() => {
      list = this.list();
      opener = this.opener();
      if (document.activeElement === document.body || list.contains(document.activeElement)) {
        region.focus({ preventScroll: true });
      }
    });
    inject(DestroyRef).onDestroy(() => {
      queueMicrotask(() => {
        // On nothing in particular: on the body, or on `<main>`, where the outlet has put it.
        const unplaced = () => list !== undefined && document.activeElement?.contains(list);
        if (!list?.isConnected || list.hidden || !unplaced()) {
          return;
        }
        if (opener && list.contains(opener)) {
          opener.focus();
        }
        if (unplaced()) {
          list.focus();
        }
      });
    });
  }
}
