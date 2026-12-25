import {
  ApplicationRef,
  ChangeDetectionStrategy,
  Component,
  computed,
  createComponent,
  effect,
  EnvironmentInjector,
  type Injector,
  input,
  inputBinding,
  ViewEncapsulation,
} from "@angular/core";
import { presenceUserLabel } from "@ui/lib/presence-users.ts";
import { i18nRevision, t } from "@ui/lib/reactive/i18n.ts";
import { observeResize } from "@ui/lib/reactive/observers.ts";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { PersonActivityCard, type PersonCardInput } from "./person-activity-card";

/** The person, or why there is nobody to show yet. */
export type PersonCardState =
  PersonCardInput | { readonly status: "loading" | "unavailable"; readonly name: string };

/** Fills a hover card and names it. */
@Component({
  selector: "openclaw-person-card-contents",
  imports: [PersonActivityCard, TranslatePipe],
  template: `
    @if (person(); as person) {
      <openclaw-person-activity-card [input]="person" />
    } @else {
      <div class="person-reference__status" role="status">
        {{ (isLoading() ? "common.loading" : "chat.mentions.unavailable") | t }}
      </div>
    }
  `,
  styleUrl: "./styles/person-activity-card.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
class PersonCardContents {
  readonly card = input.required<HTMLElement>();
  readonly state = input.required<PersonCardState>();

  protected readonly person = computed(() => {
    const state = this.state();
    return "status" in state ? undefined : state;
  });
  protected readonly isLoading = computed(() => {
    const state = this.state();
    return "status" in state && state.status === "loading";
  });

  constructor() {
    effect(() => {
      i18nRevision();
      const state = this.state();
      const name =
        "status" in state
          ? state.name
          : (state.ariaName ?? presenceUserLabel(state.user, t("presence.card.person")).name);
      this.card().setAttribute("aria-label", t("presence.card.ariaLabel", { name }));
    });
  }
}

/**
 * Shows a person in a card of `createPortaledHovercard()`, for owners that open the card
 * themselves, such as the list of people in the sidebar. The class "person-activity-hovercard"
 * gives the card its size. `injector` is that of the owner, and `resized` runs when the content
 * changed its size.
 */
export function mountPersonActivityCard(
  card: HTMLElement,
  state: () => PersonCardState,
  injector: Injector,
  resized?: () => void,
): () => void {
  const hostElement = card.appendChild(document.createElement("openclaw-person-card-contents"));
  const contents = createComponent(PersonCardContents, {
    environmentInjector: injector.get(EnvironmentInjector),
    elementInjector: injector,
    hostElement,
    bindings: [inputBinding("card", () => card), inputBinding("state", state)],
  });
  injector.get(ApplicationRef).attachView(contents.hostView);
  contents.changeDetectorRef.detectChanges();
  const stopResize = resized && observeResize([card], resized);
  return () => {
    stopResize?.();
    contents.destroy();
    hostElement.remove();
  };
}
