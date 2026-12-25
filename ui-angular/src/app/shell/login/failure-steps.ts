import { ChangeDetectionStrategy, Component, input } from "@angular/core";
import type { LoginFailureFeedback, LoginFailureStep } from "@ui/components/login-gate-feedback.ts";
import { buildExternalLinkRel, EXTERNAL_LINK_TARGET } from "@ui/lib/external-link.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { CdsLink } from "../../shared/carbon/elements/link";
import { ConnectCommand } from "./connect-command";

export type StepPart = { readonly text: string } | { readonly command: string };

/** Cuts a sentence at its commands. Commands that are not in it follow at the end. */
export function splitStep({ text, commands }: LoginFailureStep): StepPart[] {
  const missing = new Set(commands);
  const found = [...missing]
    .map((command) => ({ command, index: text.indexOf(command) }))
    .toSorted(
      (left, right) => left.index - right.index || right.command.length - left.command.length,
    );
  const parts: StepPart[] = [];
  let end = 0;
  for (const { command, index } of found) {
    if (index < end) {
      continue;
    }
    parts.push({ text: text.slice(end, index) }, { command });
    missing.delete(command);
    end = index + command.length;
  }
  parts.push({ text: text.slice(end) });
  for (const command of missing) {
    parts.push({ text: " " }, { command });
  }
  return parts;
}

/** What to do about a failed sign-in, with the commands to copy. */
@Component({
  selector: "app-failure-steps",
  imports: [ConnectCommand],
  template: `
    @if (feedback().steps.length > 0) {
      <ol class="login-gate__failure-steps">
        @for (step of feedback().steps; track $index) {
          <li>
            @for (part of split(step); track $index) {
              @if ("command" in part) {
                <app-connect-command variant="text" [command]="part.command" />
              } @else {
                <span>{{ part.text }}</span>
              }
            }
          </li>
        }
      </ol>
    }
  `,
  styles: `
    :host {
      display: contents;
    }

    ol {
      margin: 0;
      padding-inline-start: 20px;
      color: var(--text);
      font-size: 13px;
      line-height: 1.55;
    }

    li {
      overflow-wrap: anywhere;

      & + li {
        margin-block-start: 6px;
      }

      &::marker {
        color: var(--muted);
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FailureSteps {
  readonly feedback = input.required<LoginFailureFeedback>();
  protected readonly split = splitStep;
}

/** The exact error, which the page above only explains, and the page of the manual about it. */
@Component({
  selector: "app-failure-footer",
  imports: [CdsLink, TranslatePipe],
  template: `
    <footer class="login-gate__foot">
      <details class="login-gate__failure-detail">
        <summary>{{ "login.failure.rawError" | t }}</summary>
        @for (detail of feedback().details; track $index) {
          <p>{{ detail }}</p>
        }
        <div class="login-gate__failure-raw">{{ feedback().rawError }}</div>
      </details>
      <cds-link
        class="login-gate__failure-docs"
        size="sm"
        [href]="feedback().docsHref"
        [target]="target"
        [rel]="rel"
        >{{ "common.learnMore" | t }}</cds-link
      >
    </footer>
  `,
  styles: `
    :host {
      display: contents;
    }

    .login-gate__foot {
      display: flex;
      align-items: baseline;
      justify-content: space-between;
      gap: 12px;
      font-size: 12px;
    }

    .login-gate__failure-detail {
      flex: 1;
      min-width: 0;
    }

    summary {
      width: fit-content;
      color: var(--muted);
      cursor: var(--cursor-action);
    }

    .login-gate__failure-raw {
      margin-block-start: 6px;
      overflow-wrap: anywhere;
      color: var(--muted);
      font-family: var(--mono);
    }

    .login-gate__failure-docs {
      flex: none;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FailureFooter {
  readonly feedback = input.required<LoginFailureFeedback>();
  protected readonly target = EXTERNAL_LINK_TARGET;
  protected readonly rel = buildExternalLinkRel();
}
