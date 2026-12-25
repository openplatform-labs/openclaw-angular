import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  createEnvironmentInjector,
  DestroyRef,
  ElementRef,
  EnvironmentInjector,
  inject,
  signal,
  viewChild,
} from "@angular/core";
import { MermaidTransientError, renderMermaidSvg } from "@openclaw/mermaid-renderer";
import { toStreamingMarkdownDomParts } from "@ui/components/markdown-live.ts";
import { MarkdownView } from "../../app/shared/content-views/markdown-view";
import { provideContentViews } from "../../app/shared/content-views/provide-content-views";
import { markdownBlocksRef } from "../../app/shared/content/markdown-blocks-ref";
import { createMarkdownRef } from "../../app/shared/content/markdown-dom-ref";
import type { MermaidRenderer } from "../../app/shared/content/mermaid-diagram";
import { Button } from "../../app/shared/ui/button";
import { GalleryState } from "../gallery-state";

/** The real renderer, except for the states that cannot be had on request. */
const RENDERER: MermaidRenderer = {
  renderMermaidSvg: (source, theme) => {
    if (source.startsWith("%% never ends")) {
      return new Promise(() => undefined);
    }
    if (source.startsWith("%% the renderer fails")) {
      return Promise.reject(new MermaidTransientError("Mermaid renderer could not be loaded."));
    }
    if (source.startsWith("%% not a picture")) {
      return Promise.resolve("<svg");
    }
    return renderMermaidSvg(source, theme);
  },
  MermaidTransientError,
};

const FLOWCHART = `flowchart LR
  accTitle: From idea to system
  accDescr: An idea is tried in a small experiment, and becomes a system when it proves its value.
  A[Idea] --> B{Worth pursuing?}
  B -- No --> C[Park it]
  B -- Yes --> D[Small experiment]
  D --> E{Evidence of value?}
  E -- No --> F[Learn & adjust]
  F --> D
  E -- Yes --> G[Build a repeatable system]`;

const fence = (source: string) => `\`\`\`mermaid\n${source}\n\`\`\``;

const edges = Array.from({ length: 201 }, (_, index) => `  A${index} --> A${index + 1}`);

const STREAM = `The gateway asks the runtime:\n\n${fence("flowchart LR\n  Gateway --> Runtime\n  Runtime --> Store")}\n\nThen it stores the result.`;

@Component({
  selector: "gallery-diagrams",
  imports: [Button, GalleryState, MarkdownView],
  template: `
    @for (state of states; track state.id) {
      <gallery-state [label]="state.label">
        <app-markdown-view [id]="state.id" [source]="state.markdown" />
      </gallery-state>
    }
    <gallery-state label="A message that is still arriving">
      <button appButton id="stream" type="button" (click)="stream()">Send it again</button>
      <div #streamed id="streamed" class="chat-text"></div>
    </gallery-state>
  `,
  styles: `
    #stream {
      margin-block-end: var(--space-3);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export default class DiagramsSection {
  protected readonly states = [
    { id: "flowchart", label: "Flowchart with a title and a description", source: FLOWCHART },
    {
      id: "sequence",
      label: "Sequence",
      source:
        "sequenceDiagram\n  participant U as User\n  participant G as Gateway\n  U->>G: Send message\n  G-->>U: Accepted\n  Note over U,G: The run continues",
    },
    {
      id: "pie",
      label: "Pie",
      source: 'pie title Requests\n  "Approved" : 70\n  "Rejected" : 30',
    },
    {
      id: "state",
      label: "States, taller than the frame",
      source:
        "stateDiagram-v2\n  [*] --> Ready\n  Ready --> Running\n  Running --> Waiting\n  Waiting --> Running\n  Running --> Done\n  Done --> [*]",
    },
    { id: "rendering", label: "Rendering", source: `%% never ends\n${FLOWCHART}` },
    { id: "invalid", label: "Source with a mistake", source: "flowchart LR\n  Inbox -->" },
    {
      id: "large",
      label: "More than 200 connections",
      source: `flowchart LR\n${edges.join("\n")}`,
    },
    {
      id: "renderer-error",
      label: "The renderer could not be loaded",
      source: "%% the renderer fails\nflowchart LR\n  Inbox --> Digest",
    },
    {
      id: "image-error",
      label: "The browser cannot show the picture",
      source: "%% not a picture\nflowchart LR\n  Inbox --> Digest",
    },
  ].map(({ source, ...state }) => ({ ...state, markdown: fence(source) }));

  private readonly text = signal(STREAM);
  private readonly message = viewChild.required<ElementRef<HTMLElement>>("streamed");

  constructor() {
    const show = createMarkdownRef(() => {
      const source = this.text();
      return {
        content: {
          messageKey: "gallery",
          source,
          parts: () => toStreamingMarkdownDomParts(source, {}, "gallery"),
        },
      };
    });
    const enhance = markdownBlocksRef(() => true);
    afterNextRender(() => {
      show(this.message().nativeElement);
      enhance(this.message().nativeElement);
    });
    const injector = createEnvironmentInjector(
      [provideContentViews({ mermaidRenderer: async () => RENDERER })],
      inject(EnvironmentInjector),
    );
    inject(DestroyRef).onDestroy(() => injector.destroy());
  }

  protected stream(): void {
    let end = 0;
    const timer = setInterval(() => {
      end += 6;
      this.text.set(STREAM.slice(0, end));
      if (end >= STREAM.length) {
        clearInterval(timer);
      }
    }, 40);
  }
}
