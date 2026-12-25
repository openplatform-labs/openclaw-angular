import {
  afterRenderEffect,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  viewChildren,
} from "@angular/core";
import type { FocusDashboardRouteState } from "@ui/app/app-root-focus.ts";
import { registerSessionNavigationEnglish } from "@ui/i18n/locales/en-session-navigation.ts";
import { I18nService } from "../../core/i18n/i18n.service";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { createSessionRouteChoices } from "../../pages/chat/route-page/route-choices";
import { Button } from "../../shared/ui/button";
import { FocusDocumentService } from "./focus-document.service";

type AmbiguousRoute = Extract<FocusDashboardRouteState, { kind: "ambiguous" }>["data"];

/** The short address of a dashboard fits several sessions: the person chooses one. */
@Component({
  selector: "app-focus-dashboard-choices",
  imports: [Button, TranslatePipe],
  template: `
    <h2>{{ "chat.sessionRoute.chooseTitle" | t }}</h2>
    <p>{{ explanation() }}</p>
    <ul role="list">
      @for (choice of sessions.choices(); track choice.href) {
        <li>
          <a #link [href]="choice.href" (click)="sessions.opened(choice, $event)">{{
            choice.displayName
          }}</a>
          <small>
            <span [title]="choice.sourceTitle">{{ choice.source }}</span>
            <span aria-hidden="true"> · </span>
            <span>{{ choice.idPrefix }}</span>
          </small>
        </li>
      }
    </ul>
    @if (route().truncated) {
      <p>
        <small>{{ "chat.sessionRoute.additionalMatches" | t }}</small>
      </p>
    }
    @if (document.offersClose) {
      <button appButton type="button" kind="ghost" size="md" (click)="document.close()">
        {{ "dashboardDocument.close" | t }}
      </button>
    }
  `,
  // .board-document__choices in ui/src/styles/board-document.css.
  styles: `
    :host {
      display: grid;
      grid: auto auto minmax(0, auto) / minmax(0, 28rem);
      gap: var(--space-3);
      place-content: safe center;
      justify-items: start;
      height: 100%;
      padding: 32px;
      overflow: auto;
      color: var(--muted);
      overflow-wrap: anywhere;
    }

    h2,
    p {
      margin: 0;
    }

    h2 {
      color: var(--text-strong);
      font-size: var(--control-ui-text-lg);
    }

    ul {
      display: grid;
      gap: var(--space-2);
      width: 100%;
      min-height: 0;
      margin: 0;
      padding: 0;
      overflow: auto;
      list-style: none;
    }

    a {
      display: grid;
      align-content: center;
      min-height: 44px;
      padding-block: var(--space-1);

      &:focus-visible {
        outline-offset: -2px;
      }
    }

    li small {
      display: flex;
      gap: 0.25em;
      align-items: baseline;

      span {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      :last-child {
        flex: none;
        max-width: 100%;
      }
    }

    button {
      margin-inline-start: calc(1px - 1.25rem);
    }

    @media (pointer: coarse) {
      /* Stronger than the size of the button. */
      button[data-size] {
        min-height: 44px;
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FocusDashboardChoices {
  private readonly i18n = inject(I18nService);
  protected readonly document = inject(FocusDocumentService);

  readonly route = input.required<AmbiguousRoute>();

  protected readonly sessions = createSessionRouteChoices(
    computed(() => this.route().candidates),
    { focusDocument: true },
  );
  protected readonly explanation = computed(() => {
    const { candidates, shortId } = this.route();
    return candidates.length > 1
      ? this.i18n.t("chat.sessionRoute.multipleMatches", { shortId })
      : this.i18n.t("chat.sessionRoute.additionalMatches");
  });
  private readonly links = viewChildren<ElementRef<HTMLElement>>("link");

  constructor() {
    this.i18n.registerEnglish(registerSessionNavigationEnglish);
    // Going back from a session puts the focus on the choice that led to it.
    afterRenderEffect((onCleanup) => {
      const choices = this.sessions.choices();
      const stops = this.links().flatMap(({ nativeElement }, index) => {
        const choice = choices[index];
        return choice ? [this.sessions.registerLink(choice, nativeElement)] : [];
      });
      onCleanup(() => stops.forEach((stop) => stop()));
    });
  }
}
