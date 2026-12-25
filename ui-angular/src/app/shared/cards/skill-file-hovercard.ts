import {
  ApplicationRef,
  computed,
  createComponent,
  DestroyRef,
  Directive,
  effect,
  ElementRef,
  EnvironmentInjector,
  inject,
  Injector,
  input,
  inputBinding,
  output,
  outputBinding,
  untracked,
} from "@angular/core";
import type { SkillsFileGetResult } from "@openclaw/gateway-protocol";
import type { GatewayBrowserClient } from "@ui/api/gateway.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import { observeResize } from "@ui/lib/reactive/observers.ts";
import {
  createPortaledHovercard,
  createPortaledHovercardOwner,
} from "../floating/portaled-hovercard";
import { SkillFileCard } from "./skill-file-card";

export type SkillFileScope = {
  /** Without a client the links stay plain links. */
  readonly client: GatewayBrowserClient | null;
  readonly agentId?: string;
  readonly sessionKey: string;
};

export type SkillFileOpening = {
  readonly file: SkillsFileGetResult;
  /** The line that the link names. */
  readonly line: number | null;
};

const OPEN_DELAY_MS = 250;
const SKILL_FILE = /(?:^|[/\\])SKILL\.md$/iu;
let instances = 0;

/**
 * Previews the skill files that a conversation links to, on the element around its messages:
 *
 *     <div [appSkillFileHovercard]="{ client, agentId, sessionKey }"
 *       (skillFileOpened)="openFile($event)">…</div>
 *
 * It works for each `a[data-file-path]` that ends in `SKILL.md`. The card opens under the mouse or
 * the focus. A click, Enter and Space keep it open. It closes when the scope changes.
 */
@Directive({ selector: "[appSkillFileHovercard]" })
export class SkillFileHovercard {
  readonly scope = input.required<SkillFileScope>({ alias: "appSkillFileHovercard" });
  /** The full file was asked for. */
  readonly skillFileOpened = output<SkillFileOpening>();

  private readonly injector = inject(Injector);
  private readonly portal = createPortaledHovercardOwner(() => this.close());
  private anchor: HTMLAnchorElement | null = null;
  private pointerOpened = false;

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const current = computed(() => this.scope(), {
      equal: (previous, next) =>
        previous.client === next.client &&
        previous.agentId === next.agentId &&
        previous.sessionKey === next.sessionKey,
    });
    effect(() => {
      current();
      untracked(() => this.close());
    });
    // Before the listeners of the messages, which open files and links.
    const stops = [
      listen(host, "pointerover", (event) => this.pointerOver(event)),
      listen(host, "pointerout", (event) => this.pointerOut(event)),
      listen(host, "focusin", (event) => this.focusIn(event)),
      listen(host, "focusout", () => {
        this.portal.focusInside = false;
        this.portal.scheduleClose();
      }),
      listen(host, "keydown", (event) => this.keydown(event), true),
      listen(host, "click", (event) => this.hold(event), true),
    ];
    inject(DestroyRef).onDestroy(() => {
      stops.forEach((stop) => stop());
      this.close();
    });
  }

  close(): void {
    this.portal.reset();
    this.anchor = null;
    this.pointerOpened = false;
  }

  private pointerOver(event: PointerEvent): void {
    const target = skillAnchor(event);
    if (!target || event.pointerType === "touch") {
      return;
    }
    this.activate(target, OPEN_DELAY_MS);
    this.pointerOpened = true;
    this.portal.pointerInside = true;
    this.portal.clearClose();
  }

  private pointerOut(event: PointerEvent): void {
    const { anchor } = this;
    if (
      anchor &&
      skillAnchor(event) === anchor &&
      !(event.relatedTarget instanceof Node && anchor.contains(event.relatedTarget))
    ) {
      this.portal.schedulePointerExit(event);
    }
  }

  private focusIn(event: FocusEvent): void {
    const target = skillAnchor(event);
    if (target && !this.portal.restoringFocus) {
      this.activate(target, 0);
      this.portal.focusInside = true;
    }
  }

  private keydown(event: KeyboardEvent): void {
    if (event.key === "Enter" || event.key === " ") {
      this.hold(event);
    } else if (this.anchor) {
      this.portal.handleTriggerKeyDown(event);
    }
  }

  private hold(event: Event): void {
    const target = skillAnchor(event);
    if (target && this.scope().client) {
      event.preventDefault();
      event.stopPropagation();
      this.activate(target, 0);
      this.portal.explicitHold = true;
    }
  }

  private activate(anchor: HTMLAnchorElement, delay: number): void {
    const { client, agentId } = this.scope();
    const path = anchor.dataset["filePath"];
    if (!client || !path || anchor === this.anchor) {
      return;
    }
    this.close();
    this.anchor = anchor;
    this.portal.markTrigger(anchor);
    this.portal.scheduleOpen(delay, () => this.show(anchor, client, path, agentId));
  }

  private show(
    anchor: HTMLAnchorElement,
    client: GatewayBrowserClient,
    path: string,
    agentId: string | undefined,
  ): void {
    const { injector, portal } = this;
    const card = createPortaledHovercard(
      `skill-file-preview-${(instances += 1)}`,
      "skill-file-hovercard",
    );
    const hostElement = card.appendChild(document.createElement("app-skill-file-card"));
    const contents = createComponent(SkillFileCard, {
      environmentInjector: injector.get(EnvironmentInjector),
      elementInjector: injector,
      hostElement,
      bindings: [
        inputBinding("card", () => card),
        inputBinding("client", () => client),
        inputBinding("path", () => path),
        inputBinding("agentId", () => agentId),
        outputBinding<SkillsFileGetResult>("openFile", (file) => {
          const line = Number(anchor.dataset["fileLine"]) || null;
          this.skillFileOpened.emit({ file, line });
          this.close();
        }),
        outputBinding("dismiss", () => {
          this.close();
          portal.returnFocus(anchor);
        }),
      ],
    });
    injector.get(ApplicationRef).attachView(contents.hostView);
    contents.changeDetectorRef.detectChanges();
    const stops = [
      listen(card, "pointerleave", () => {
        if (this.pointerOpened) {
          portal.cardFocusInside = false;
        }
        portal.handleCardPointerLeave();
      }),
      listen(
        document,
        "pointerdown",
        ({ target }) => {
          if (target instanceof Node && !anchor.contains(target) && !card.contains(target)) {
            this.close();
          }
        },
        true,
      ),
      listen(document, "keydown", portal.handleEscape, true),
      observeResize([card], () => portal.position()),
    ];
    portal.mount(anchor, card, "vertical", true, () => {
      stops.forEach((stop) => stop());
      contents.destroy();
    });
  }
}

function skillAnchor({ target }: Event): HTMLAnchorElement | null {
  const anchor =
    target instanceof Element ? target.closest<HTMLAnchorElement>("a[data-file-path]") : null;
  return anchor && SKILL_FILE.test(anchor.dataset["filePath"] ?? "") ? anchor : null;
}
