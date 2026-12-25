import { DestroyRef, Directive, ElementRef, inject, input, type OnInit } from "@angular/core";
import type { NewSessionComposer } from "../new-session-composer";

/** Connects the text area to its composer for as long as it exists. */
@Directive({ selector: "textarea[appNewSessionComposerInput]" })
export class NewSessionComposerInput implements OnInit {
  readonly composer = input.required<Pick<NewSessionComposer, "attachInput">>({
    alias: "appNewSessionComposerInput",
  });

  private readonly element = inject<ElementRef<HTMLTextAreaElement>>(ElementRef).nativeElement;
  private readonly destroyRef = inject(DestroyRef);

  ngOnInit(): void {
    this.destroyRef.onDestroy(this.composer().attachInput(this.element));
  }
}
