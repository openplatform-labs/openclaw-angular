// Written by ../generate.mjs from @carbon/web-components. Do not edit.
import "@carbon/web-components/es/components/interstitial-screen/index.js";
import { Directive, Input } from "@angular/core";
import type CDSInterstitialScreen from "@carbon/web-components/es/components/interstitial-screen/interstitial-screen.js";
import type CDSInterstitialScreenBody from "@carbon/web-components/es/components/interstitial-screen/interstitial-screen-body.js";
import type CDSInterstitialScreenBodyItem from "@carbon/web-components/es/components/interstitial-screen/interstitial-screen-body-item.js";
import type CDSInterstitialScreenFooter from "@carbon/web-components/es/components/interstitial-screen/interstitial-screen-footer.js";
import type CDSInterstitialScreenHeader from "@carbon/web-components/es/components/interstitial-screen/interstitial-screen-header.js";
import { CarbonElement, flag, type KnownEvents } from "../carbon-element";

/** Events: cds-interstitial-opened, cds-interstitial-closed, cds-interstitial-beingclosed. */
@Directive({
  selector: "cds-interstitial-screen",
})
export class CdsInterstitialScreen extends CarbonElement<CDSInterstitialScreen> {
  @Input({ transform: flag }) set isFullScreen(value: boolean) {
    this.set("isFullScreen", value);
  }
  @Input({ transform: flag }) set open(value: boolean) {
    this.set("open", value);
  }
  @Input() set stepDetails(value: { stepTitle: string; name?: string | undefined }[]) {
    this.set("stepDetails", value);
  }
}

/** Events: cds-on-before-step-change, cds-on-after-step-change. */
@Directive({
  selector: "cds-interstitial-screen-body",
})
export class CdsInterstitialScreenBody extends CarbonElement<CDSInterstitialScreenBody> {
  @Input() set stepType(value: "single" | "multi") {
    this.set("stepType", value);
  }
}

@Directive({
  selector: "cds-interstitial-screen-body-item",
})
export class CdsInterstitialScreenBodyItem extends CarbonElement<CDSInterstitialScreenBodyItem> {
  @Input() set stepTitle(value: string) {
    this.set("stepTitle", value);
  }
}

/** Events: cds-on-action, cds-request-close. */
@Directive({
  selector: "cds-interstitial-screen-footer",
})
export class CdsInterstitialScreenFooter extends CarbonElement<CDSInterstitialScreenFooter> {
  @Input({ transform: flag }) set asyncAction(value: boolean) {
    this.set("asyncAction", value);
  }
  @Input({ transform: flag }) set hasThreeButtons(value: boolean) {
    this.set("hasThreeButtons", value);
  }
  @Input() set loadingAction(value: unknown) {
    this.set("loadingAction", value);
  }
  @Input() set nextButtonLabel(value: string) {
    this.set("nextButtonLabel", value);
  }
  @Input() set previousButtonLabel(value: string) {
    this.set("previousButtonLabel", value);
  }
  @Input() set skipButtonLabel(value: string) {
    this.set("skipButtonLabel", value);
  }
  @Input() set startButtonLabel(value: string) {
    this.set("startButtonLabel", value);
  }
}

/** Events: cds-request-close. */
@Directive({
  selector: "cds-interstitial-screen-header",
})
export class CdsInterstitialScreenHeader extends CarbonElement<CDSInterstitialScreenHeader> {
  @Input() set closeIconDescription(value: string) {
    this.set("closeIconDescription", value);
  }
  @Input() set getElementForAriaLive(value: unknown) {
    this.set("getElementForAriaLive", value);
  }
  @Input() set headerSubTitle(value: string) {
    this.set("headerSubTitle", value);
  }
  @Input() set headerTitle(value: string) {
    this.set("headerTitle", value);
  }
  @Input({ transform: flag }) set hideProgressIndicator(value: boolean) {
    this.set("hideProgressIndicator", value);
  }
}

interface CdsInterstitialScreenDom extends CDSInterstitialScreen {
  addEventListener: KnownEvents;
}
interface CdsInterstitialScreenBodyDom extends CDSInterstitialScreenBody {
  addEventListener: KnownEvents;
}
interface CdsInterstitialScreenBodyItemDom extends CDSInterstitialScreenBodyItem {
  addEventListener: KnownEvents;
}
interface CdsInterstitialScreenFooterDom extends CDSInterstitialScreenFooter {
  addEventListener: KnownEvents;
}
interface CdsInterstitialScreenHeaderDom extends CDSInterstitialScreenHeader {
  addEventListener: KnownEvents;
}

declare global {
  interface HTMLElementTagNameMap {
    "cds-interstitial-screen": CdsInterstitialScreenDom;
    "cds-interstitial-screen-body": CdsInterstitialScreenBodyDom;
    "cds-interstitial-screen-body-item": CdsInterstitialScreenBodyItemDom;
    "cds-interstitial-screen-footer": CdsInterstitialScreenFooterDom;
    "cds-interstitial-screen-header": CdsInterstitialScreenHeaderDom;
  }
  interface HTMLElementEventMap {
    "cds-interstitial-beingclosed": CustomEvent<unknown>;
    "cds-interstitial-closed": CustomEvent<unknown>;
    "cds-interstitial-opened": CustomEvent<unknown>;
    "cds-on-action": CustomEvent<unknown>;
    "cds-on-after-step-change": CustomEvent<unknown>;
    "cds-on-before-step-change": CustomEvent<unknown>;
    "cds-request-close": CustomEvent<unknown>;
  }
}
