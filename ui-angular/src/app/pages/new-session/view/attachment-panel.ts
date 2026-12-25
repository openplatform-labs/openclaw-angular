import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
  ViewEncapsulation,
} from "@angular/core";
import {
  cancelStaleChunkRecovery,
  retryStaleChunkReloadWhenReachable,
} from "@ui/app/stale-chunk-reload.ts";
import type { ImageLightboxItem } from "@ui/components/image-lightbox.types.ts";
import { listen } from "@ui/lib/reactive/listener.ts";
import type { NewSessionPageOwner } from "@ui/pages/new-session/new-session-page-owner.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import { lazyComponent } from "../../../shared/content-views/lazy-component";
import { LazyViewError } from "../../../shared/ui/lazy-view-error";

type AttachmentContent = NonNullable<NewSessionPageOwner["attachmentPanel"]>["content"];

/** An attachment of the draft, beside the page. */
@Component({
  selector: "app-new-session-attachment-panel",
  imports: [LazyViewError, NgComponentOutlet, TranslatePipe],
  template: `
    @if (panel.component(); as component) {
      <ng-container *ngComponentOutlet="component; inputs: inputs()" />
    } @else {
      @let failure = panel.failure();
      @if (failure && !retrying()) {
        <app-lazy-view-error
          closable
          [error]="failure.error"
          [stale]="failure.stale"
          (retry)="retry()"
          (dismiss)="closePanel()()"
        />
      } @else {
        <div class="new-session-attachment-panel__loading" role="status">
          {{ "common.loading" | t }}
        </div>
      }
    }
  `,
  styleUrl: "./styles/attachment-panel.css",
  encapsulation: ViewEncapsulation.None,
  host: { class: "new-session-attachment-panel", role: "complementary" },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NewSessionAttachmentPanel {
  readonly content = input.required<AttachmentContent>();
  readonly closePanel = input.required<() => void>();
  readonly openImage = input.required<(item: ImageLightboxItem) => void>();

  /** Its own, so that the next opening tries again after a failure. */
  protected readonly panel = lazyComponent(() =>
    import("../../../chat/side-panel/viewers/chat-detail-panel").then(
      (module) => module.ChatDetailPanel,
    ),
  );
  protected readonly retrying = signal(false);
  protected readonly inputs = computed(() => ({
    // The same object, because another one is another selection for the panel.
    content: this.content(),
    onOpenImage: this.openImage(),
  }));
  private active = true;

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    this.panel.load();
    inject(DestroyRef).onDestroy(() => {
      this.active = false;
      if (this.panel.failure()?.stale) {
        cancelStaleChunkRecovery();
      }
    });
    inject(DestroyRef).onDestroy(
      listen(host, "chat-detail-panel-close", () => this.closePanel()()),
    );
  }

  protected async retry(): Promise<void> {
    const canReload = () => this.active;
    this.retrying.set(true);
    if (this.panel.failure()?.stale && (await retryStaleChunkReloadWhenReachable({ canReload }))) {
      return;
    }
    if (canReload()) {
      this.retrying.set(false);
      this.panel.load();
    }
  }
}
