import { DestroyRef, inject, Injectable } from "@angular/core";
import { createSessionDetailReveal } from "@ui/pages/usage/session-detail-reveal.ts";

/**
 * Leads to the details of a session and back to its row: they are below the list, which on a phone
 * is out of sight. SessionsGrid provides it.
 */
@Injectable()
export class SessionReveal {
  private readonly reveal = createSessionDetailReveal();
  readonly bindDetail = this.reveal.bindDetail;
  readonly rowMounted = this.reveal.rowMounted;
  readonly rowSelected = this.reveal.rowSelected;
  readonly closing = this.reveal.closing;
  readonly settle = this.reveal.settle;

  constructor() {
    inject(DestroyRef).onDestroy(this.reveal.dispose);
  }
}
