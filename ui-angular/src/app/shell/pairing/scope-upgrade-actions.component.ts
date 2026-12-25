import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
} from "@angular/core";
import type { ScopeUpgradeState } from "@ui/app/device-scope-upgrade-availability.ts";
import { registerSidebarAttentionEnglish } from "@ui/i18n/locales/en-sidebar-attention.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { Button } from "../../shared/ui/button";
import { restoreLostFocus } from "../updates/lost-focus";

registerEnglishCatalog(registerSidebarAttentionEnglish);

/**
 * The buttons for asking an admin for more access. The owner shows `scopeUpgradeText(state)` next
 * to them. Port of ScopeUpgradeActions in ui/src/components/scope-upgrade-actions.tsx.
 */
@Component({
  selector: "app-scope-upgrade-actions",
  imports: [Button, TranslatePipe],
  template: `
    @if (asks()) {
      <button
        appButton
        type="button"
        [busy]="requesting()"
        [attr.aria-disabled]="requesting() || null"
        (click)="requestAccess.emit()"
      >
        {{
          (requesting()
            ? "connection.scopeUpgrade.requestingAction"
            : "connection.scopeUpgrade.request"
          ) | t
        }}
      </button>
    }
    @if (retryable()) {
      <button appButton type="button" (click)="retryRequest.emit()">
        {{ "connection.scopeUpgrade.retry" | t }}
      </button>
    }
    @if (cancellable()) {
      <button appButton type="button" kind="secondary" (click)="cancelRequest.emit()">
        {{ "connection.scopeUpgrade.cancel" | t }}
      </button>
    }
  `,
  styles: `
    :host {
      display: inline-flex;
      flex-wrap: wrap;
      gap: var(--space-2);
      min-width: 0;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ScopeUpgradeActions {
  readonly state = input.required<ScopeUpgradeState>();
  readonly requestAccess = output();
  readonly retryRequest = output();
  readonly cancelRequest = output();

  protected readonly requesting = computed(() => this.state().phase === "requesting");
  protected readonly asks = computed(() => this.requesting() || this.state().phase === "available");
  protected readonly retryable = computed(() => {
    const state = this.state();
    return state.phase === "error"
      ? state.retryable
      : state.phase === "pending" || state.phase === "rejected";
  });
  protected readonly cancellable = computed(
    () => this.retryable() || this.state().phase === "error",
  );

  constructor() {
    const { nativeElement } = inject<ElementRef<HTMLElement>>(ElementRef);
    restoreLostFocus(this.state, () => nativeElement.querySelector("button")?.focus());
  }
}
