import { ChangeDetectionStrategy, Component, computed, input, output } from "@angular/core";
import type { MascotMood } from "@ui/components/mascot-pose.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { OpenclawMascot } from "../../shared/brand/openclaw-mascot";
import { Button } from "../../shared/ui/button";
import type { FirstConnectionView } from "../frame/connection-view";

/** Takes the place of the page until the gateway answers for the first time. */
@Component({
  selector: "app-first-connection",
  imports: [Button, OpenclawMascot, TranslatePipe],
  template: `
    @let shown = connection();
    <section [attr.aria-labelledby]="headingId" [attr.data-connection-state]="shown.state">
      <openclaw-mascot [mood]="mood()" />
      <h1 [id]="headingId">{{ shown.title }}</h1>
      <p role="status" aria-live="polite">{{ shown.description }}</p>
      <div class="actions">
        @if (shown.canRetry) {
          <button appButton type="button" size="md" (click)="retry.emit()">
            {{ "connection.workspace.tryAgain" | t }}
          </button>
        } @else if (shown.state === "reload") {
          <button appButton type="button" size="md" (click)="reload.emit()">
            {{ "connection.workspace.reloadAction" | t }}
          </button>
        }
      </div>
    </section>
  `,
  // .gateway-connection-view in ui/src/styles/layout.css.
  styles: `
    :host {
      position: relative;
      display: block;
      min-height: max(100%, 360px);
    }

    /* Hangs from its upper edge, so that a button that appears moves nothing above it. */
    section {
      position: absolute;
      inset-block-start: 18%;
      inset-inline: 24px;
      max-width: 460px;
      margin-inline: auto;
      text-align: center;
    }

    h1 {
      margin: var(--space-3) 0 0;
      color: var(--text-strong);
      font-size: 22px;
      font-weight: 600;
      line-height: 28px;
      letter-spacing: -0.01em;
      text-wrap: balance;
    }

    p {
      margin: 6px 0 0;
      color: var(--muted);
      font-size: var(--control-ui-text-md);
      line-height: 1.5;
      text-wrap: pretty;
    }

    .actions {
      display: flex;
      justify-content: center;
      min-height: 40px;
      margin-block-start: 20px;
    }

    @media (max-width: 768px) {
      h1 {
        font-size: 20px;
        line-height: 26px;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FirstConnection {
  readonly connection = input.required<FirstConnectionView>();
  readonly retry = output();
  readonly reload = output();

  protected readonly headingId = "app-first-connection-title";
  protected readonly mood = computed<MascotMood>(() => {
    const { busy, state } = this.connection();
    if (busy) {
      return "working";
    }
    return state === "offline" ? "sad" : state === "reload" ? "attentive" : "sleepy";
  });
}
