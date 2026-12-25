import {
  booleanAttribute,
  ChangeDetectionStrategy,
  Component,
  input,
  ViewEncapsulation,
} from "@angular/core";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { AgentSelect } from "../../shared/identity/agent-select";
import type { SettingsAgentChoice } from "./settings-agent-choice";

/** Chooses the agent whose settings are shown. In the header it is only a picture with an arrow. */
@Component({
  selector: "app-settings-agent-select",
  imports: [AgentSelect, TranslatePipe],
  template: `
    @let agents = choice();
    <openclaw-agent-select
      [label]="'agentScope.label' | t"
      [menuLabel]="'agentScope.label' | t"
      [options]="agents.options()"
      [value]="agents.selected()"
      [identities]="agents.identities()"
      [loading]="agents.loading()"
      [disabled]="agents.options().length <= 1 && !agents.loading()"
      (valueChange)="agents.choose($event)"
      (shownAgents)="agents.show($event)"
    />
  `,
  host: {
    class: "settings-sidebar__agent",
    "[class.settings-sidebar__agent--header]": "header()",
  },
  styles: `
    /* From settings.css of the original UI. */
    .settings-sidebar__agent {
      display: block;

      .picker-select__trigger {
        min-width: 0;
        padding: 0 9px;
        border-color: transparent;
        background: transparent;
        font-size: 14px;

        &:hover:not(:disabled),
        &[aria-expanded="true"] {
          background: var(--bg-hover);
        }

        &:disabled {
          background: transparent;
          color: var(--text);
          cursor: default;
        }
      }
    }

    .settings-sidebar__agent--header {
      .picker-select {
        width: auto;
        min-width: 0;
      }

      .picker-select__trigger {
        --agent-avatar-size: 24px;

        gap: 4px;
        justify-content: flex-end;
        width: 54px;
        height: 32px;
        min-height: 32px;
        padding: 0 6px 0 4px;
        border-radius: var(--radius-full);

        @media (pointer: coarse) {
          width: 62px;
          height: 40px;
          min-height: 40px;
        }

        .picker-select__copy {
          display: none;
        }

        .picker-select__chevron {
          margin-inline-start: 0;
          color: var(--muted);
        }
      }
    }
  `,
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SettingsAgentSelect {
  readonly choice = input.required<SettingsAgentChoice>();
  readonly header = input(false, { transform: booleanAttribute });
}
