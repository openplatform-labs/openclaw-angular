import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  input,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import type { NewSessionPageOwner } from "@ui/pages/new-session/new-session-page-owner.ts";
import { IconDirective } from "../../../shared/carbon/icon.directive";
import { iconFor } from "../../../shared/ui/icons";
import {
  type NewSessionComposerSurroundings,
  NewSessionComposerView,
  type NewSessionVoice,
} from "../composer/view/composer-view";
import { NewSessionAgentSelect } from "../pickers/agent-select";
import { CatalogBar } from "../pickers/catalog-bar";
import { NewSessionPlaceControls } from "../pickers/place-controls";
import type { NewSessionDraftPage } from "../submission/draft-page";
import type { NewSessionDraftPageView } from "../submission/draft-page-view";
import { DraftError } from "./draft-error";
import { NewSessionIncognitoNotice } from "./incognito-notice";

registerEnglishCatalog(registerNewSessionSetupEnglish);

/** The composer with everything around it: what it starts, where, and what stands in its way. */
@Component({
  selector: "app-draft-block",
  imports: [
    CatalogBar,
    DraftError,
    IconDirective,
    NewSessionAgentSelect,
    NewSessionComposerView,
    NewSessionIncognitoNotice,
    NewSessionPlaceControls,
  ],
  template: `
    @let view = this.view();
    @let bar = view.catalogBar();
    @let agents = page().owner().submission.completedSubmission ? view.agentSelect() : null;
    @let composer = view.composerOptions();
    <div
      #root
      class="new-session-page__draft"
      [attr.aria-busy]="page().submitting() ? 'true' : 'false'"
    >
      @if (bar.runtime || bar.unavailable || agents) {
        <app-catalog-bar [params]="bar">
          @if (agents) {
            <app-new-session-agent-select [params]="agents" />
          }
        </app-catalog-bar>
      }
      @for (problem of view.problems(); track problem.id) {
        <app-draft-error [message]="problem.message" [reset]="problem.reset" />
      }
      @for (textarea of [page().owner().submission.composerTextarea]; track textarea) {
        <app-new-session-composer
          [options]="composer"
          [textarea]="textarea"
          [permission]="view.permission()"
          [voice]="voice()"
          [surroundings]="surroundings"
        >
          <app-new-session-place-controls [params]="view.placeOptions()" />
        </app-new-session-composer>
      }
      @if (view.blockedSubmitNotice(); as notice) {
        <div
          class="new-session-page__blocked-submit agent-chat__composer-status"
          data-tone="info"
          role="status"
        >
          <div class="agent-chat__composer-status-band">
            <span class="agent-chat__composer-status-icon" aria-hidden="true">
              <svg [appIcon]="info"></svg>
            </span>
            <span class="agent-chat__composer-status-text">{{ notice }}</span>
          </div>
        </div>
      }
      @if (!composer.isCatalogTarget) {
        <app-new-session-incognito-notice [active]="view.visibility.visibility() === 'incognito'" />
      }
    </div>
  `,
  styleUrl: "./styles/draft.css",
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DraftBlock {
  readonly page = input.required<NewSessionDraftPage>();
  readonly view = input.required<NewSessionDraftPageView>();

  protected readonly info = iconFor("info");
  private readonly root = viewChild.required<ElementRef<HTMLElement>>("root");
  private readonly agent = viewChild(NewSessionAgentSelect);
  private readonly catalogBar = viewChild(CatalogBar);
  private readonly place = viewChild(NewSessionPlaceControls);
  private readonly notice = viewChild(NewSessionIncognitoNotice);

  protected readonly voice = computed((): NewSessionVoice => {
    const owner = this.page().owner();
    return {
      control: owner.dictation,
      ownerKey: owner.routeOwnerKey(),
      inputDeviceId: owner.context?.theme.settings.realtimeTalkInputDeviceId,
      recording: this.view().recording(),
    };
  });

  constructor() {
    effect((onCleanup) => {
      const agent = this.agent();
      if (agent) {
        onCleanup(bindAgentPicker(untracked(this.page).owner, agent));
      }
    });
  }

  protected readonly surroundings = (): NewSessionComposerSurroundings => {
    const incognito = this.view().visibility.visibility() === "incognito";
    return {
      root: this.root().nativeElement,
      obstacles: [
        this.agent()?.element,
        ...(this.catalogBar()?.elements() ?? []),
        ...(this.place()?.elements() ?? []),
        incognito ? this.notice()?.element : undefined,
      ].filter((element): element is HTMLElement => element?.isConnected === true),
    };
  };
}

/** The draft closes the list of agents when it starts anew. */
export function bindAgentPicker(
  owner: () => NewSessionPageOwner,
  { element }: NewSessionAgentSelect,
): () => void {
  const current = untracked(owner);
  // SAFETY: ui/src declares the span of its own select, and uses it as an element only.
  const picker = element as HTMLSpanElement;
  current.agentPicker = picker;
  return () => {
    if (current.agentPicker === picker) {
      current.agentPicker = undefined;
    }
  };
}
