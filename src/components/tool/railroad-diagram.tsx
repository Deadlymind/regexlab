"use client";

import type { Span } from "@/lib/regex/ast";
import type { Diagram, Shape } from "@/lib/regex/railroad";
import { cn } from "@/lib/utils";
import { groupColor } from "./pattern-code";
import { lab, useLab } from "./store";

function same(a: Span | null, b: Span | undefined): boolean {
  return a !== null && b !== undefined && a.start === b.start && a.end === b.end;
}

/** The railroad diagram, drawn as SVG. Every path from the left dot to the right dot is one way the pattern can match. */
export function RailroadDiagram({ diagram }: { diagram: Diagram }) {
  const hover = useLab((s) => s.hover);

  const draw = (shape: Shape, i: number) => {
    switch (shape.type) {
      case "path":
        return <path key={i} d={shape.d} className={shape.style === "rail" ? "rr-rail" : "rr-arrow"} />;
      case "dot":
        return <circle key={i} cx={shape.x} cy={shape.y} r={4} className="rr-dot" />;
      case "rect":
        return (
          <rect
            key={i}
            x={shape.x}
            y={shape.y}
            width={shape.width}
            height={shape.height}
            rx={shape.style === "group" || shape.style === "lookaround" ? 8 : shape.style === "literal" ? 13 : 5}
            className={cn("rr-box", `rr-${shape.style}`, same(hover, shape.span) && "rr-active")}
            style={shape.group !== undefined ? groupColor(shape.group) : undefined}
            onMouseEnter={() => lab.setHover(shape.span)}
            onMouseLeave={() => lab.setHover(null)}
          />
        );
      case "text": {
        // Keep the rail geometry left-to-right while allowing Arabic and Urdu labels
        // to place Latin group names and punctuation in the correct reading order.
        const rightToLeft = /\p{Script=Arabic}/u.test(shape.text);
        return (
          <text
            key={i}
            x={shape.x}
            y={shape.y}
            direction={rightToLeft ? "rtl" : "ltr"}
            textAnchor={rightToLeft && shape.anchor === "start" ? "end" : shape.anchor}
            className={shape.style === "label" ? "rr-label" : shape.style === "group-label" ? "rr-group-label" : "rr-text"}
            style={shape.group !== undefined ? groupColor(shape.group) : undefined}
          >
            {shape.text}
          </text>
        );
      }
    }
  };

  // Groups are drawn first so the boxes inside them stay on top and can be pointed at.
  const order = (s: Shape) => (s.type === "rect" && (s.style === "group" || s.style === "lookaround") ? 0 : s.type === "path" ? 1 : 2);
  const shapes = diagram.shapes.map((shape, i) => ({ shape, i })).sort((a, b) => order(a.shape) - order(b.shape) || a.i - b.i);

  return (
    <div className="overflow-x-auto rounded-lg border bg-background">
      <svg direction="ltr"
        className="rr mx-auto block"
        width={diagram.width}
        height={diagram.height}
        viewBox={`0 0 ${diagram.width} ${diagram.height}`}
        role="img"
        aria-label="Railroad diagram of the regular expression. The Explain tab describes the same structure in words."
      >
        {shapes.map(({ shape, i }) => draw(shape, i))}
      </svg>
    </div>
  );
}
