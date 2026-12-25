import { NgComponentOutlet } from "@angular/common";
import { ChangeDetectionStrategy, Component, computed, input, type OnInit } from "@angular/core";
import { registerMcpAppEnglish } from "@ui/i18n/locales/en-mcp-app.ts";
import { formatUiError } from "@ui/lib/format-error.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import type { LazyComponent } from "../content-views/lazy-component";
import { Button } from "../ui/button";

registerEnglishCatalog(registerMcpAppEnglish);

/** A small part of the MCP apps whose code loads on request: one line until then, and on errors. */
@Component({
  selector: "app-mcp-app-lazy-part",
  imports: [Button, NgComponentOutlet, TranslatePipe],
  template: `
    @if (source().component(); as component) {
      <ng-container *ngComponentOutlet="component; inputs: inputs()" />
    } @else if (message(); as message) {
      <p role="alert">
        {{ message }}
        <button appButton type="button" kind="tertiary" (click)="source().load()">
          {{ "common.retry" | t }}
        </button>
      </p>
    } @else {
      <p role="status">{{ "mcpApp.loading" | t }}</p>
    }
  `,
  host: { style: "display: contents" },
  styles: `
    p {
      margin: 0;
      padding: 4px 0;
      color: var(--muted);

      &[role="alert"] {
        color: var(--danger);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class McpAppLazyPart implements OnInit {
  readonly source = input.required<LazyComponent<unknown>>();
  readonly inputs = input<Record<string, unknown>>();
  protected readonly message = computed(() => {
    const failure = this.source().failure();
    return failure ? formatUiError(failure.error) : undefined;
  });

  ngOnInit(): void {
    if (!this.source().component()) {
      this.source().load();
    }
  }
}
