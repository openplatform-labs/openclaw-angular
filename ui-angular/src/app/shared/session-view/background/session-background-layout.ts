import {
  DestroyRef,
  Directive,
  ElementRef,
  inject,
  Injectable,
  input,
  type OnInit,
  signal,
} from "@angular/core";

export type SessionBackgroundLayoutTarget = {
  readonly kind: "composer" | "welcome" | "scroll";
  readonly element: HTMLElement;
};

/** The elements around which a background fades out: those of one page, not of one inside it. */
@Injectable()
export class SessionBackgroundLayout {
  private readonly registered = signal<readonly SessionBackgroundLayoutTarget[]>([]);
  readonly targets = this.registered.asReadonly();

  register(target: SessionBackgroundLayoutTarget): () => void {
    this.registered.update((targets) => [...targets, target]);
    return () =>
      this.registered.update((targets) => targets.filter((entry) => entry !== target));
  }
}

/** Around a page that has a background and the elements it adapts to. */
@Directive({ selector: "[appSessionBackgroundLayout]", providers: [SessionBackgroundLayout] })
export class SessionBackgroundLayoutScope {}

/** `<div appSessionBackgroundTarget="composer">`. Without a scope around it, it does nothing. */
@Directive({ selector: "[appSessionBackgroundTarget]" })
export class SessionBackgroundTarget implements OnInit {
  readonly kind = input.required<SessionBackgroundLayoutTarget["kind"]>({
    alias: "appSessionBackgroundTarget",
  });

  private readonly layout = inject(SessionBackgroundLayout, { optional: true });
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    const release = this.layout?.register({ kind: this.kind(), element: this.element });
    this.destroyRef.onDestroy(() => release?.());
  }
}
