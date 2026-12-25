import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  signal,
  viewChild,
} from "@angular/core";
import chevronDown from "@carbon/icons/es/chevron--down/16.js";
import chevronRight from "@carbon/icons/es/chevron--right/16.js";
import { formatByteSize } from "@openclaw/normalization-core";
import type { McpAppConfirm } from "@ui/components/mcp-app-confirm.ts";
import { registerMcpAppEnglish } from "@ui/i18n/locales/en-mcp-app.ts";
import { confirmationPages } from "@ui/lib/mcp-app-confirm-text.ts";
import { registerEnglishCatalog, t } from "@ui/lib/reactive/i18n.ts";
import { subscribableSignal } from "../../../core/adapters/owner-signal";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { IconDirective } from "../../carbon/icon.directive";
import { Button } from "../../ui/button";

registerEnglishCatalog(registerMcpAppEnglish);

type McpAppDecision = NonNullable<ReturnType<McpAppConfirm["read"]>>;

/** One question. It takes the focus once; the answer gives it back to the frame of the app. */
@Component({
  selector: "app-mcp-app-decision",
  imports: [Button, IconDirective, TranslatePipe],
  templateUrl: "./mcp-app-confirmation.html",
  styleUrl: "./mcp-app-confirmation.css",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class McpAppDecisionStrip {
  readonly confirmation = input.required<McpAppConfirm>();
  readonly decision = input.required<McpAppDecision>();

  protected readonly opened = chevronDown;
  protected readonly closed = chevronRight;
  private readonly injector = inject(Injector);
  private readonly strip = viewChild.required<ElementRef<HTMLElement>>("strip");
  private readonly preview = viewChild<ElementRef<HTMLElement>>("preview");

  protected readonly question = computed(() =>
    this.decision().kind === "message" ? "mcpApp.confirmMessage" : "mcpApp.confirmFile",
  );
  /** The whole text, in pieces that a browser can draw. Nothing of it is left out. */
  protected readonly pages = computed(() => {
    const { messageSummary, text } = this.decision();
    return confirmationPages(messageSummary ? text : JSON.stringify(text));
  });
  protected readonly expanded = linkedSignal(() => !this.decision().messageSummary);
  protected readonly page = signal(0);
  protected readonly text = computed(() => this.pages().read(this.page()));

  constructor() {
    this.focusAfterRender(this.strip, { preventScroll: true });
  }

  protected press(event: KeyboardEvent): void {
    if (event.key !== "Escape" && event.key !== "Enter") {
      return;
    }
    event.stopPropagation();
    if (event.key === "Escape" || event.target === event.currentTarget) {
      event.preventDefault();
      this.confirmation().finish(event.key === "Enter");
    }
  }

  protected show(page: number): void {
    const next = Math.min(Math.max(page, 0), this.pages().count - 1);
    if (next !== this.page()) {
      this.page.set(next);
      this.focusAfterRender(this.preview);
    }
  }

  protected attachments(count: number): string {
    return t(count === 1 ? "mcpApp.oneAttachment" : "mcpApp.attachments", { count: String(count) });
  }

  protected size(bytes: number): string {
    return formatByteSize(bytes, {
      style: "legacy-binary",
      maxUnit: "tera",
      separator: " ",
      fractionDigits: (value, unit) => (unit === "byte" ? null : value < 10 ? 1 : 0),
    });
  }

  private focusAfterRender(
    target: () => ElementRef<HTMLElement> | undefined,
    options?: FocusOptions,
  ): void {
    afterNextRender(
      () => {
        const element = target()?.nativeElement;
        if (element?.isConnected && this.confirmation().read() === this.decision()) {
          element.scrollTop = 0;
          element.focus(options);
        }
      },
      { injector: this.injector },
    );
  }
}

/** What an app asks the person before it sends a message or opens a file, above its frame. */
@Component({
  selector: "app-mcp-app-confirmation",
  imports: [McpAppDecisionStrip],
  template: `
    @if (pending(); as pending) {
      @for (decision of [pending]; track decision) {
        <app-mcp-app-decision [confirmation]="confirmation()" [decision]="decision" />
      }
    }
  `,
  styles: ":host { display: contents; }",
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class McpAppConfirmation {
  readonly confirmation = input.required<McpAppConfirm>();
  protected readonly pending = subscribableSignal(
    () => this.confirmation(),
    (confirmation) => confirmation.read(),
  );
}
