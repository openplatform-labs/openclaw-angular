import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  Injector,
  input,
  type OnInit,
  runInInjectionContext,
  signal,
} from "@angular/core";
import type { ChatComposerProps } from "@ui/pages/chat/components/chat-composer-types.ts";
import { APPLICATION_CONTEXT } from "../../../../core/runtime/application-context.token";
import { ChatPaneModelControl } from "../../../../pages/chat/session-features/substitutes/chat-pane-model-control";
import { layerProps } from "../../../transcript/view/layer-props";
import { createComposerEditor } from "../../editor";
import { ChatComposer } from "../composer/chat-composer";
import { createChatComposer, type ChatComposerView } from "../composer/chat-composer-state";
import type { ComposerViewProps } from "../composer/composer-view-props";
import { createFollowUpDictation } from "./follow-up-dictation";
import { createPropsComposerDraft, NO_GOAL_MODE } from "./props-composer-draft";

/** The props of ui/src with the controls as the Angular views take them. */
export function adaptComposerProps(props: ChatComposerProps): ComposerViewProps {
  const { capabilityMenu, composerControls } = props;
  return layerProps(props, {
    capabilityMenu: capabilityMenu?.read(),
    composerControls: composerControls && ChatPaneModelControl({ model: composerControls.model }),
    // The picker of ui/src has another shape, and no session that starts has one.
    permissionPicker: undefined,
  });
}

/**
 * The composer for messages that follow the first one while its session still starts. It has no pane:
 * `createCreationComposerView` gives the props, and the text goes back through them.
 *
 *     @for (paneId of [composer.paneId]; track paneId) {
 *       <app-follow-up-composer [props]="composer" />
 *     }
 *
 * Another `paneId` needs another element, as in the example. The slots are those of
 * `app-chat-composer`. `composer().editor` has the text field for `CreationComposerInput.textarea`.
 */
@Component({
  selector: "app-follow-up-composer",
  imports: [ChatComposer],
  template: `
    @if (composer(); as composer) {
      <app-chat-composer [composer]="composer">
        <ng-content select="[composerNotices]" ngProjectAs="[composerNotices]" />
      </app-chat-composer>
    }
  `,
  host: { "[style.display]": "'contents'" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FollowUpComposer implements OnInit {
  readonly props = input.required<ChatComposerProps>();

  private readonly view = signal<ChatComposerView | null>(null);
  /** Null until the element has its props. */
  readonly composer = this.view.asReadonly();

  private readonly injector = inject(Injector);
  private readonly context = inject(APPLICATION_CONTEXT);

  ngOnInit(): void {
    this.view.set(runInInjectionContext(this.injector, () => this.create()));
  }

  private create(): ChatComposerView {
    const source = this.props;
    const props = computed(() => adaptComposerProps(source()));
    const draft = createPropsComposerDraft(source);
    const dictation = createFollowUpDictation(source, draft);
    const editor = createComposerEditor({
      props,
      composer: draft,
      goal: NO_GOAL_MODE,
      dictation,
      paneId: computed(() => source().paneId),
      scopeKey: computed(() => source().sessionKey),
      basePath: this.context.basePath,
    });
    return createChatComposer({ editor: { ...editor, dictation }, props });
  }
}
