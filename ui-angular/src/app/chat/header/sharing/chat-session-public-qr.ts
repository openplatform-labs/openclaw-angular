import { NgComponentOutlet } from "@angular/common";
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
} from "@angular/core";
import { retryStaleChunkReloadWhenReachable } from "@ui/app/stale-chunk-reload.ts";
import { registerChatPublicQrEnglish } from "@ui/i18n/locales/en-chat-public-qr.ts";
import { registerEnglishCatalog } from "@ui/lib/reactive/i18n.ts";
import { TranslatePipe } from "../../../core/i18n/translate.pipe";
import {
  lazyComponent,
  type LazyComponentFailure,
} from "../../../shared/content-views/lazy-component";
import { Button } from "../../../shared/ui/button";

registerEnglishCatalog(registerChatPublicQrEnglish);

const picture = lazyComponent(() =>
  import("./public-qr-picture").then((module) => module.PublicQrPicture),
);

/**
 * The public link of a session as a QR code, with what to do with it. For the sharing dialog on a
 * desktop and on a phone, below the link:
 *
 *     @if (result()?.publicShare && state()?.publicUrl; as url) {
 *       <app-chat-session-public-qr [url]="url" />
 *     }
 *
 * The encoder loads with the first code. Its place has the same size meanwhile.
 *
 * Port of ui/src/pages/chat/components/chat-session-public-qr.tsx.
 */
@Component({
  selector: "app-chat-session-public-qr",
  imports: [Button, NgComponentOutlet, TranslatePipe],
  template: `
    <div class="slot">
      @if (picture.component(); as component) {
        <ng-container *ngComponentOutlet="component; inputs: inputs()" />
      } @else if (failure(); as failure) {
        <div class="problem" role="status">
          <strong id="chat-public-qr-problem">{{ "chat.publicQr.label" | t }}</strong>
          <span>{{ (failure.stale ? "lazyView.staleTitle" : "lazyView.errorTitle") | t }}</span>
          <button
            appButton
            type="button"
            kind="secondary"
            aria-describedby="chat-public-qr-problem"
            [busy]="recovering() || !picture.failure()"
            (click)="retry(failure.stale)"
          >
            {{ (failure.stale ? "common.reload" : "lazyView.retry") | t }}
          </button>
        </div>
      }
    </div>
    <span>{{ "chat.publicQr.scan" | t }}</span>
  `,
  host: { class: "chat-session-public-qr" },
  styles: `
    :host {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      gap: 8px;
      justify-items: center;
      margin: 8px 12px 12px;
      color: var(--muted);
      font-size: 12px;
      text-align: center;
    }

    .slot {
      width: min(240px, 100%);
      aspect-ratio: 1;
    }

    .problem {
      display: grid;
      gap: 8px;
      align-content: center;
      justify-items: center;
      box-sizing: border-box;
      height: 100%;
      padding: 12px;
      border: 1px solid var(--border);
      border-radius: 6px;
    }

    strong {
      color: var(--text);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ChatSessionPublicQr {
  /** The public address of the session, as the link beside the code shows it. */
  readonly url = input.required<string>();

  protected readonly picture = picture;
  protected readonly inputs = computed(() => ({ url: this.url() }));
  /** Stays during a retry, so that the button keeps the focus if that fails too. */
  protected readonly failure = linkedSignal<
    LazyComponentFailure | undefined,
    LazyComponentFailure | undefined
  >({
    source: picture.failure,
    computation: (failure, previous) => failure ?? previous?.value,
  });
  /** Waits until the gateway answers, to load the page again. */
  protected readonly recovering = signal(false);
  private readonly destroyRef = inject(DestroyRef);

  constructor() {
    effect(() => untracked(picture.load));
  }

  protected retry(stale: boolean): void {
    if (this.recovering()) {
      return;
    }
    if (!stale) {
      picture.load();
      return;
    }
    const canReload = () => !this.destroyRef.destroyed;
    this.recovering.set(true);
    void retryStaleChunkReloadWhenReachable({ canReload }).then((reloading) => {
      if (!reloading) {
        this.recovering.set(false);
        if (canReload()) {
          picture.load();
        }
      }
    });
  }
}
