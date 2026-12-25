import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  untracked,
  ViewEncapsulation,
} from "@angular/core";
import { registerNewSessionSetupEnglish } from "@ui/i18n/locales/en-new-session-setup.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { lazyComponent } from "../../shared/content-views/lazy-component";
import { ImageLightbox } from "../../shared/lightbox/image-lightbox";
import { SessionBackground } from "../../shared/session-view/background/session-background";
import { SessionBackgroundLayoutScope } from "../../shared/session-view/background/session-background-layout";
import { LazyViewError } from "../../shared/ui/lazy-view-error";
import { ChatDialogs } from "../chat/page-view/chat-dialogs";
import { ConnectMachineDialog } from "./pickers/connect-machine-dialog";
import { createNewSessionRoute } from "./places/new-session-route";
import { createNewSessionDraftPage } from "./submission/draft-page";
import { createNewSessionDraftPageView } from "./submission/draft-page-view";
import { NewSessionAttachmentPanel } from "./view/attachment-panel";
import { DraftBlock } from "./view/draft-block";
import { DraftMobileHeader } from "./view/draft-mobile-header";
import { DraftWelcome } from "./view/draft-welcome";
import { NewSessionBody, preloadNewSessionSubmission } from "./view/new-session-body";
import { NewSessionVisibilityToggles } from "./view/visibility-toggles";

registerEnglishCatalog(registerNewSessionSetupEnglish);

const creationComposer = lazyComponent(() =>
  import("./view/creation-composer").then((module) => module.CreationComposer),
);

/** Writes the first message of a session and chooses where it runs. */
@Component({
  selector: "openclaw-new-session-page",
  imports: [
    ConnectMachineDialog,
    DraftBlock,
    DraftMobileHeader,
    DraftWelcome,
    ImageLightbox,
    LazyViewError,
    NewSessionAttachmentPanel,
    NewSessionBody,
    NewSessionVisibilityToggles,
    NgComponentOutlet,
    SessionBackground,
    SessionBackgroundLayoutScope,
    TranslatePipe,
  ],
  templateUrl: "./new-session.page.html",
  styleUrls: ["./view/styles/page.css", "./view/styles/visibility.css"],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewSessionPage {
  readonly routeId = input.required<string>();

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly route = createNewSessionRoute();
  protected readonly page = createNewSessionDraftPage({
    data: this.route.data,
    element: this.element,
    preloadSubmission: () => {
      preloadNewSessionSubmission();
      creationComposer.load();
    },
  });
  protected readonly view = createNewSessionDraftPageView(this.page, this.element);
  protected readonly creation = creationComposer;
  protected readonly catalogTarget = computed(() => this.view.composerOptions().isCatalogTarget);
  protected readonly maxWidth = computed(
    () => this.view.composerOptions().chatMessageMaxWidth ?? "48rem",
  );
  protected readonly creationInputs = computed(() => ({
    composer: this.view.creationComposer(),
    openImage: this.page.owner().setImageLightbox,
    mobileComposer: this.view.mobileComposer(),
  }));

  constructor() {
    // The mention menu can invite somebody new.
    inject(ChatDialogs);
    const following = computed(() => Boolean(this.view.creationComposer()));
    effect(() => {
      if (following()) {
        untracked(creationComposer.load);
      }
    });
  }

  /** For the shell, which has the focus in its hands after a navigation. */
  focusComposer(): void {
    this.page.focusComposer();
  }
}
