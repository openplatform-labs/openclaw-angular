import { ChangeDetectionStrategy, Component, computed, input } from "@angular/core";
import type { PluginsPageModel } from "../state/plugins-page-state";
import { PluginMcpDialog } from "./mcp-dialog";
import { PluginSkillDialog } from "./skill-dialog";
import { PluginToolDialog } from "./tool-dialog";

/** The dialog of the skill, tool or MCP server that was opened on the page of a plugin. */
@Component({
  selector: "app-plugin-previews",
  imports: [PluginMcpDialog, PluginSkillDialog, PluginToolDialog],
  template: `
    @if (state().skill; as skill) {
      <app-plugin-skill-dialog [skill]="skill" (closed)="close()" (retry)="preview().retry()" />
    }
    @if (state().capability; as capability) {
      @if (capability.kind === "tool") {
        <app-plugin-tool-dialog [tool]="capability.tool" (closed)="close()" />
      } @else {
        <app-plugin-mcp-dialog [server]="capability.server" (closed)="close()" />
      }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PluginPreviews {
  readonly preview = input.required<PluginsPageModel["skillPreview"]>();
  protected readonly state = computed(() => this.preview().read());

  protected close(): void {
    this.preview().close();
  }
}
