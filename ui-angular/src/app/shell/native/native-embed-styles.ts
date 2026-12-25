import { ChangeDetectionStrategy, Component, ViewEncapsulation } from "@angular/core";

/** Draws nothing. Its style sheet fits the shell into the window of an app. */
@Component({
  selector: "app-native-embed-styles",
  template: "",
  styleUrl: "./native-embed.css",
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class NativeEmbedStyles {}
