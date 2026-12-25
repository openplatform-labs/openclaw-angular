import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  untracked,
} from "@angular/core";
import { TranslatePipe } from "../../core/i18n/translate.pipe";
import { BROWSER_PANEL } from "./browser-panel";

/** The place that the web view of a native app covers. The owner tells the app where it is. */
@Component({
  selector: "app-browser-native-stage",
  imports: [TranslatePipe],
  template: `
    @if (loading()) {
      <span class="bp-native-loading" role="status">{{ "browser.loading" | t }}</span>
    }
  `,
  host: { class: "bp-stage bp-stage--native", "[attr.aria-busy]": "loading()" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BrowserNativeStage {
  private readonly panel = inject(BROWSER_PANEL);
  protected readonly loading = computed(
    () => this.panel.browser().native.activeTab?.loading === true,
  );

  constructor() {
    const stage = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const { native } = untracked(this.panel.browser);
      destroyRef.onDestroy(native.presentation.mountStage(stage));
    });
  }
}
