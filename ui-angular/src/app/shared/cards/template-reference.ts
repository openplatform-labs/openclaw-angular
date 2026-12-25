import { NgTemplateOutlet } from "@angular/common";
import {
  afterNextRender,
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  contentChild,
  Directive,
  effect,
  EnvironmentInjector,
  inject,
  input,
  linkedSignal,
  output,
  resource,
  TemplateRef,
  untracked,
  viewChild,
} from "@angular/core";
import { registerTemplatesEnglish } from "@ui/i18n/locales/en-templates.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { readTemplateReferenceEntry } from "@ui/pages/agents-home/templates-catalog-client.ts";
import type { TemplateReferenceIntent } from "../../chat/transcript/view/transcript-surface";
import { createTimeout } from "../../core/adapters/timers";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import { storeSignal } from "../../core/state/store-signal";
import { CdsButton } from "../carbon/elements/button";
import { TemplateArtwork } from "../content-views/template-artwork-view";
import { Popover, PopoverBody } from "../floating/popover";

registerEnglishCatalog(registerTemplatesEnglish);

const CLOSE_DELAY_MS = 180;

export type TemplateReferenceDialogContext = {
  readonly $implicit: string;
  /** Call it when the dialog has closed. The focus returns to the link. */
  readonly closed: () => void;
};

/** The dialog that shows the whole template. The context has its package name. */
@Directive({ selector: "ng-template[appTemplateReferenceDialog]" })
export class TemplateReferenceDialog {
  readonly template = inject<TemplateRef<TemplateReferenceDialogContext>>(TemplateRef);

  static ngTemplateContextGuard(
    _directive: TemplateReferenceDialog,
    context: unknown,
  ): context is TemplateReferenceDialogContext {
    return true;
  }
}

/**
 * What a link to a template in a conversation shows: a card under the mouse or the focus, and the
 * whole template after a click on the link or on the button in the card. `intent` is what the
 * transcript reports with `onTemplateReference`:
 *
 *     <app-template-reference [intent]="reference()" [sessionKey]="sessionKey()"
 *       (dismissed)="reference.set(null)">
 *       <ng-template appTemplateReferenceDialog let-packageName let-closed="closed">
 *         <app-template-dialog [packageName]="packageName" (closed)="closed()" />
 *       </ng-template>
 *     </app-template-reference>
 */
@Component({
  selector: "app-template-reference",
  imports: [CdsButton, NgTemplateOutlet, Popover, PopoverBody, TemplateArtwork, TranslatePipe],
  template: `
    <app-popover
      transient
      placement="bottom-start"
      [dismissOutsideFocus]="false"
      [label]="'templatesCatalog.review' | t"
      (openChange)="openChanged($event)"
    >
      <ng-template appPopoverBody>
        <div
          class="card"
          (pointerenter)="leaving.cancel()"
          (pointerleave)="leaving.schedule()"
          (focusin)="leaving.cancel()"
          (focusout)="leaving.schedule()"
        >
          @if (entry.isLoading()) {
            <div role="status" [attr.aria-label]="'templatesCatalog.loading' | t">
              <div class="header" aria-hidden="true">
                <span class="artwork skeleton"></span>
                <span class="names">
                  <span class="skeleton name"></span>
                  <span class="skeleton creator"></span>
                </span>
              </div>
              <p class="lines" aria-hidden="true">
                <span class="skeleton skeleton-line"></span>
                <span class="skeleton skeleton-line"></span>
                <span class="skeleton skeleton-line"></span>
              </p>
            </div>
          } @else if (found(); as template) {
            <header class="header">
              <span class="artwork">
                <app-template-artwork
                  [packageName]="template.packageName"
                  [source]="template.iconUrl"
                />
              </span>
              <span class="names">
                <strong>{{ template.displayName }}</strong>
                <small>{{
                  "templatesCatalog.byCreator" | t: { creator: "@" + template.ownerHandle }
                }}</small>
              </span>
            </header>
            <p class="summary">{{ template.summary }}</p>
          } @else {
            <p role="status">{{ "templatesCatalog.unavailable" | t }}</p>
          }
          <cds-button kind="tertiary" size="md" (click)="opened.set(true)">
            {{ "templatesCatalog.viewTemplate" | t }}
          </cds-button>
        </div>
      </ng-template>
    </app-popover>
    @if (dialog(); as context) {
      <ng-container
        [ngTemplateOutlet]="dialogTemplate().template"
        [ngTemplateOutletContext]="context"
      />
    }
  `,
  styles: `
    :host {
      display: contents;
    }

    app-popover {
      --menu-radius: 18px;
      --menu-surface: var(--bg-elevated);
      --menu-shadow: 0 0 0 1px var(--border), var(--shadow-lg);
      --oc-popover-padding: 18px;
    }

    .card {
      display: flex;
      flex-direction: column;
      box-sizing: border-box;
      width: min(324px, calc(100vw - 68px));
    }

    .header {
      display: flex;
      gap: 12px;
      align-items: center;
      min-width: 0;
    }

    .artwork {
      display: grid;
      flex: none;
      place-items: center;
      width: 36px;
      height: 36px;
      border-radius: 8px;
      overflow: hidden;
    }

    .names {
      display: grid;
      gap: 3px;
      min-width: 0;
      overflow-wrap: anywhere;
    }

    strong,
    .name {
      font-size: 15px;
      font-weight: 600;
    }

    small,
    .creator {
      color: var(--muted);
      font-size: var(--control-ui-text-sm);
    }

    .name,
    .creator {
      width: 15ch;
      height: 1lh;
    }

    p {
      margin: 16px 0;
      font-size: 14px;
      line-height: 1.6;
    }

    .summary {
      display: -webkit-box;
      overflow: hidden;
      overflow-wrap: anywhere;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 3;
    }

    .lines {
      display: grid;
      grid-auto-rows: 1lh;
      align-items: center;

      > :last-child {
        width: 65%;
      }
    }

    cds-button {
      inline-size: 100%;
      max-inline-size: none;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TemplateReference {
  readonly intent = input.required<TemplateReferenceIntent | null>();
  /** The session on screen. A link of another one shows nothing. */
  readonly sessionKey = input.required<string>();
  /** False while the conversation is hidden. */
  readonly presented = input(true);
  /** Nothing is shown for the link any more; set `intent` to null. */
  readonly dismissed = output();

  private readonly gateway = inject(APPLICATION_CONTEXT).gateway;
  private readonly environment = inject(EnvironmentInjector);
  private readonly popover = viewChild.required(Popover);
  protected readonly dialogTemplate = contentChild.required(TemplateReferenceDialog);

  private readonly client = storeSignal(this.gateway, () => this.gateway.snapshot.client, {
    equal: Object.is,
  });
  private readonly current = computed(() => {
    const intent = this.intent();
    return this.presented() &&
      intent?.client === this.client() &&
      intent?.sessionKey === this.sessionKey()
      ? intent
      : null;
  });
  private readonly anchor = computed(() => this.current()?.anchor ?? null);
  /** Whether the whole template is shown. A click on the link does that at once. */
  protected readonly opened = linkedSignal<
    { anchor: HTMLAnchorElement | null; click: boolean },
    boolean
  >({
    source: () => ({ anchor: this.anchor(), click: this.current()?.type === "click" }),
    computation: ({ anchor, click }, previous) =>
      click || (anchor !== null && previous?.source.anchor === anchor && previous.value),
  });
  protected readonly dialog = computed((): TemplateReferenceDialogContext | null => {
    const anchor = this.anchor();
    const packageName = anchor?.dataset["templatePackage"];
    return this.opened() && anchor && packageName
      ? { $implicit: packageName, closed: () => this.dialogClosed(anchor) }
      : null;
  });

  protected readonly entry = resource({
    params: () => (this.opened() ? undefined : (this.anchor() ?? undefined)),
    loader: async ({ params: { dataset } }) => {
      const packageName = dataset["templatePackage"];
      return packageName ? readTemplateReferenceEntry(this.gateway.snapshot, packageName) : null;
    },
  });
  protected readonly found = computed(() => (this.entry.hasValue() ? this.entry.value() : null));

  protected readonly leaving = createTimeout(() => {
    if (!this.opened()) {
      this.dismissed.emit();
    }
  }, CLOSE_DELAY_MS);
  private changing = false;

  constructor() {
    effect((onCleanup) => {
      const anchor = this.anchor();
      if (!anchor) {
        return;
      }
      const leave = () => this.leaving.schedule();
      const enter = () => this.leaving.cancel();
      const stops = [
        listen(anchor, "pointerleave", leave),
        listen(anchor, "focusout", leave),
        listen(anchor, "pointerenter", enter),
        listen(anchor, "focusin", enter),
      ];
      if (!anchor.matches(":hover, :focus")) {
        leave();
      }
      onCleanup(() => {
        enter();
        stops.forEach((stop) => stop());
      });
    });
    afterRenderEffect(() => {
      const anchor = this.opened() ? null : this.anchor();
      untracked(() => {
        this.changing = true;
        if (anchor) {
          this.popover().openFrom(anchor);
        } else {
          this.popover().close("none");
        }
        this.changing = false;
      });
    });
  }

  protected openChanged(open: boolean): void {
    if (!open && !this.changing) {
      this.dismissed.emit();
    }
  }

  private dialogClosed(anchor: HTMLElement): void {
    this.dismissed.emit();
    afterNextRender(
      () => {
        if (anchor.isConnected) {
          anchor.focus({ preventScroll: true });
        }
      },
      { injector: this.environment },
    );
  }
}
