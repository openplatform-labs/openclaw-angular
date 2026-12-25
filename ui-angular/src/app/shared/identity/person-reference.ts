import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  Injector,
  input,
  signal,
  TemplateRef,
  untracked,
  viewChild,
  ViewContainerRef,
  ViewEncapsulation,
} from "@angular/core";
import { registerChatComposerEnglish } from "@ui/i18n/locales/en-chat-composer.ts";
import { createGatewayConnectionLifecycle } from "@ui/lib/gateway-connection-lifecycle.ts";
import { createIdleImport } from "@ui/lib/idle-import.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../core/runtime/application-context.token";
import {
  createPortaledHovercard,
  createPortaledHovercardOwner,
} from "../floating/portaled-hovercard";
import { PersonReferenceLabel } from "./person-reference-label";

registerEnglishCatalog(registerChatComposerEnglish);

const OPEN_DELAY_MS = 250;
let instances = 0;
let active: PersonReference | undefined;

/**
 * Someone who is mentioned in a text. The mouse, the focus or a click opens a card with what the
 * person does right now; only one such card is open at a time.
 *
 *     <app-person-reference [profileId]="id" label="@Ada" />
 *
 * Rendered markdown has `<openclaw-person-reference profile-id="…" label="…">` instead, which
 * `providePersonReferences()` turns into this component.
 */
@Component({
  selector: "app-person-reference",
  imports: [PersonReferenceLabel, TranslatePipe],
  template: `<button
      #trigger
      type="button"
      class="markdown-person-reference"
      aria-haspopup="dialog"
      aria-expanded="false"
      [attr.aria-label]="'presence.card.ariaLabel' | t: { name: label() }"
      (pointerenter)="pointerEnter($event)"
      (pointerleave)="portal.schedulePointerExit($event)"
      (pointercancel)="close()"
      (contextmenu)="close()"
      (focus)="focus()"
      (blur)="blur()"
      (keydown)="portal.handleTriggerKeyDown($event)"
      (click)="click()"
    >
      <openclaw-person-reference-label [profileId]="profileId()" [label]="label()" /></button
    ><ng-template #status
      ><div class="person-reference__status" role="status">
        {{ (isLoading() ? "common.loading" : "chat.mentions.unavailable") | t }}
      </div></ng-template
    >`,
  styleUrls: ["./styles/person-reference.css", "./styles/person-activity-card.css"],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PersonReference {
  readonly profileId = input.required<string>();
  readonly label = input.required<string>();

  protected readonly portal = createPortaledHovercardOwner(() => this.close());
  protected readonly isLoading = signal(false);
  private readonly card = signal<HTMLDivElement | null>(null);
  private readonly trigger = viewChild<ElementRef<HTMLButtonElement>>("trigger");
  private readonly status = viewChild.required<TemplateRef<unknown>>("status");
  private readonly injector = inject(Injector);
  private readonly container = inject(ViewContainerRef);
  private readonly context = inject(APPLICATION_CONTEXT, { optional: true }) ?? undefined;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly connection = createGatewayConnectionLifecycle({
    client: null,
    phase: "stopped",
  });
  private readonly code = createIdleImport(() => import("./person-reference-card"));
  private stops: (() => void)[] = [];
  private unmount: (() => void) | undefined;

  constructor() {
    effect(() => {
      const card = this.card();
      const name = this.label();
      // Later the card names itself, with the name that the person has now.
      if (card && !untracked(() => this.unmount)) {
        card.setAttribute("aria-label", t("presence.card.ariaLabel", { name }));
      }
    });
    let profile: string | undefined;
    effect(() => {
      const next = this.profileId();
      if (profile !== undefined && profile !== next) {
        untracked(() => this.close());
      }
      profile = next;
    });
    inject(DestroyRef).onDestroy(() => {
      this.code.dispose();
      this.close();
      this.connection.dispose();
    });
  }

  close(): void {
    if (active === this) {
      active = undefined;
    }
    this.unmount?.();
    this.unmount = undefined;
    this.connection.invalidate();
    this.stops.splice(0).forEach((stop) => stop());
    this.card.set(null);
    this.portal.reset();
    // The portal takes these away with the card.
    const trigger = this.trigger()?.nativeElement;
    trigger?.setAttribute("aria-haspopup", "dialog");
    trigger?.setAttribute("aria-expanded", "false");
  }

  protected pointerEnter(event: PointerEvent): void {
    if (event.pointerType === "touch") {
      return;
    }
    const { portal } = this;
    portal.pointerInside = true;
    portal.clearClose();
    portal.scheduleOpen(
      OPEN_DELAY_MS,
      () => {
        if (portal.held) {
          this.open();
        }
      },
      this.trigger()?.nativeElement,
    );
  }

  protected focus(): void {
    if (!this.portal.restoringFocus) {
      this.portal.focusInside = true;
      this.portal.clearClose();
      this.open();
    }
  }

  protected blur(): void {
    this.portal.focusInside = false;
    this.portal.scheduleClose();
  }

  protected click(): void {
    if (this.portal.explicitHold) {
      this.close();
    } else {
      this.portal.explicitHold = true;
      this.open();
    }
  }

  private open(): void {
    const { connection, context, host, injector, portal } = this;
    const trigger = this.trigger()?.nativeElement;
    if (!trigger || !this.profileId() || portal.card) {
      return;
    }
    active?.close();
    active = this;
    if (context) {
      connection.transition(context.gateway.snapshot);
    }
    const card = createPortaledHovercard(
      `openclaw-person-reference-${(instances += 1)}`,
      "session-progress-hovercard person-activity-hovercard",
    );
    this.isLoading.set(Boolean(context && connection.capture()));
    const status = this.container.createEmbeddedView(this.status());
    status.detectChanges();
    card.append(...(status.rootNodes as Node[]));
    card.setAttribute("aria-label", t("presence.card.ariaLabel", { name: this.label() }));
    portal.markTrigger(trigger);
    portal.mount(trigger, card, "vertical");
    if (portal.card !== card) {
      status.destroy();
      this.close();
      return;
    }
    this.card.set(card);
    const outside = (event: Event) => {
      if (!event.composedPath().some((target) => target === host || target === card)) {
        this.close();
      }
    };
    this.stops = [
      () => status.destroy(),
      listen(card, "pointerleave", () => portal.handleCardPointerLeave()),
      listen(document, "pointerdown", outside, true),
      listen(document, "focusin", outside, true),
      listen(document, "keydown", (event) => portal.handleEscape(event), true),
    ];
    if (context) {
      this.stops.push(
        context.router.subscribe(() => this.close()),
        context.gateway.subscribe(() => {
          if (connection.transition(context.gateway.snapshot)) {
            this.close();
          }
        }),
      );
    }
    const scope = connection.capture();
    this.code.load().then(
      ({ mountPersonReferenceCard }) => {
        if (portal.card !== card || (scope && !connection.isCurrent(scope))) {
          return;
        }
        status.destroy();
        this.unmount = mountPersonReferenceCard({
          host,
          card,
          context,
          connection,
          portal,
          injector,
          profileId: this.profileId,
          label: this.label,
          close: () => this.close(),
        });
      },
      () => {
        if (portal.card === card) {
          this.isLoading.set(false);
          portal.position();
        }
      },
    );
  }
}
