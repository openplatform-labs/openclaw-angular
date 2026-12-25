import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  type TemplateRef,
  untracked,
  viewChild,
  ViewEncapsulation,
} from "@angular/core";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { i18nRevision, registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { normalizeAgentId, resolveUiSelectedGlobalAgentId } from "@ui/lib/sessions/session-key.ts";
import {
  prepareWelcomeRecentSessions,
  resolveAssistantDisplayAvatar,
} from "@ui/pages/chat/components/chat-welcome.ts";
import type { NewSessionPageOwner } from "@ui/pages/new-session/new-session-page-owner.ts";
import { ChatWelcome } from "../../../chat/messages/notices";
import { sameScope } from "../../../core/adapters/owner-context";
import { ownerSignal, parkedSignal } from "../../../core/adapters/owner-signal";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { APPLICATION_CONTEXT } from "../../../core/runtime/application-context.token";
import { AgentIdentityAvatar } from "../../../shared/identity/agent-identity-avatar";
import { createMemberWelcomeSlot } from "../member-welcome/slot";
import { MemberWelcomeStep } from "../member-welcome/member-welcome-step";
import { NewSessionAgentSelect } from "../pickers/agent-select";
import type { NewSessionDraftPageView } from "../submission/draft-page-view";
import { DraftAgentArc } from "./agent-arc";
import { bindAgentPicker } from "./draft-block";
import { DraftWelcomeHint } from "./incognito-notice";

registerEnglishCatalog(registerNewSessionSetupEnglish);

/**
 * The start of the page: the agent, the composer, and suggestions or recent sessions. Port of
 * ui/src/pages/new-session/draft-welcome.tsx and of the welcome in new-session-page.tsx.
 */
@Component({
  selector: "app-draft-welcome",
  imports: [
    AgentIdentityAvatar,
    ChatWelcome,
    DraftAgentArc,
    DraftWelcomeHint,
    MemberWelcomeStep,
    NewSessionAgentSelect,
    TranslatePipe,
  ],
  template: `
    @let agents = agentSelect();
    <app-chat-welcome
      [options]="options()"
      [preparedRecents]="recents()"
      [assistantNameControl]="agents ? nameControl : undefined"
      [assistantAvatarControl]="agents && knownAgent() ? avatarControl : undefined"
      [hint]="
        memberWelcome.active()
          ? undefined
          : catalogTarget()
            ? view().welcomeHint()
            : hintShown()
              ? hint
              : undefined
      "
      [composer]="memberWelcome.active() ? welcomeStep : composer()"
    />
    <ng-template #welcomeStep>
      @if (memberWelcome.due(); as due) {
        @defer (on immediate) {
          @for (welcome of [due]; track welcome) {
            <app-member-welcome-step [due]="welcome" [answer]="memberWelcome.answer" />
          }
        }
      }
    </ng-template>
    <ng-template #nameControl>
      @if (agentSelect(); as params) {
        <app-new-session-agent-select [params]="params" />
      }
    </ng-template>
    <ng-template #avatarControl>
      @if (agentSelect(); as params) {
        @defer (on immediate) {
          <app-draft-agent-arc
            [params]="params"
            [picker]="select()"
            [nameElement]="nameElement()"
          />
        } @placeholder {
          <div class="agent-chat__welcome-avatar agent-arc">
            <button
              type="button"
              class="agent-arc__face"
              tabindex="-1"
              aria-haspopup="listbox"
              [attr.aria-label]="('newSession.agent' | t) + ': ' + options().assistantName"
              [disabled]="!select() || params.disabled"
              (click)="toggleAgents()"
            >
              <openclaw-agent-identity-avatar [agent]="avatar()" />
            </button>
          </div>
        } @error {
          <span
            class="agent-chat__welcome-avatar"
            role="img"
            [attr.aria-label]="options().assistantName"
          >
            <openclaw-agent-identity-avatar [agent]="avatar()" />
          </span>
        }
      }
    </ng-template>
    <ng-template #hint>
      <app-draft-welcome-hint [hint]="view().welcomeHint()" [control]="view().visibility" />
    </ng-template>
  `,
  styleUrls: ["./styles/welcome.css", "./styles/welcome-phone.css"],
  encapsulation: ViewEncapsulation.None,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DraftWelcome {
  readonly owner = input.required<NewSessionPageOwner>();
  readonly view = input.required<NewSessionDraftPageView>();
  readonly composer = input.required<TemplateRef<unknown>>();

  protected readonly select = viewChild(NewSessionAgentSelect);
  private readonly welcome = viewChild.required(ChatWelcome);
  protected readonly nameElement = computed(
    () => this.welcome().assistantNameElement()?.nativeElement,
  );
  /** Whoever was invited says who they are before there is a composer. */
  protected readonly memberWelcome = createMemberWelcomeSlot(inject(APPLICATION_CONTEXT));
  protected readonly options = computed(() => {
    const welcome = this.view().welcome();
    return this.memberWelcome.active() ? { ...welcome, hideSecondaryContent: true } : welcome;
  });
  protected readonly catalogTarget = computed(() => this.view().composerOptions().isCatalogTarget);
  protected readonly agentSelect = computed(() =>
    this.catalogTarget() ? null : this.view().agentSelect(),
  );
  protected readonly knownAgent = computed(() => {
    const select = this.agentSelect();
    return select?.agents.some(
      (agent) => normalizeAgentId(agent.id) === normalizeAgentId(select.agentId),
    );
  });
  protected readonly hintShown = computed(
    () => Boolean(this.view().welcomeHint()) || this.view().visibility.visibility() === "incognito",
  );
  protected readonly avatar = computed(() => resolveAssistantDisplayAvatar(this.options()));

  private readonly excluded = computed(() =>
    Boolean(this.options().hideSecondaryContent || this.options().modelSetupRequired),
  );
  /** Nobody sees the list while it fades: it stays as it was, and follows nothing. */
  private readonly seen = computed(() => !this.excluded() && !this.options().fadeSecondaryContent);
  private readonly roster = computed(
    () => ({ sessions: this.owner().context?.sessions, followed: this.seen() }),
    { equal: sameScope },
  );
  private readonly list = ownerSignal(this.roster, {
    read: ({ sessions }) => sessions?.listSnapshot({}).result,
    subscribe: ({ sessions, followed }, notify) =>
      followed ? sessions?.subscribeList({}, notify) : undefined,
  });
  private readonly scope = computed(
    () => ({
      sessionKey: this.options().sessionKey,
      agentId: resolveUiSelectedGlobalAgentId(this.options().sessionHost ?? {}),
    }),
    { equal: sameScope },
  );
  protected readonly recents = parkedSignal(() => {
    if (this.excluded()) {
      return [];
    }
    i18nRevision();
    const { sessionKey, agentId } = this.scope();
    return prepareWelcomeRecentSessions(this.list(), sessionKey, agentId);
  }, this.seen);

  constructor() {
    effect((onCleanup) => {
      const select = this.select();
      if (select) {
        onCleanup(bindAgentPicker(() => untracked(this.owner), select));
      }
    });
  }

  protected toggleAgents(): void {
    const select = this.select()?.select();
    if (select?.isOpen()) {
      select.close();
    } else {
      select?.open();
    }
  }
}
