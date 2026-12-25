import { Directive, effect, ElementRef, inject, input } from "@angular/core";

/**
 * Puts a node of a plugin at its place: `<ng-container [appPluginNode]="content" />`. The plugin
 * owns the node, so nothing goes around it and nothing changes inside it.
 */
@Directive({ selector: "[appPluginNode]" })
export class PluginNode {
  readonly appPluginNode = input<string | Node>();

  constructor() {
    const place = inject<ElementRef<Comment>>(ElementRef).nativeElement;
    effect((onCleanup) => {
      const content = this.appPluginNode();
      if (content === undefined || content === "") {
        return;
      }
      const node = typeof content === "string" ? document.createTextNode(content) : content;
      place.parentNode?.insertBefore(node, place);
      onCleanup(() => {
        // It may stand somewhere else by now.
        if (node.parentNode === place.parentNode) {
          node.parentNode?.removeChild(node);
        }
      });
    });
  }
}
