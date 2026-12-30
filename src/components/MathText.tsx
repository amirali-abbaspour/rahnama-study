import { Fragment, type ReactNode } from 'react';
import katex from 'katex';

// Renders text with LaTeX segments (\(...\), \[...\], $...$, $$...$$) via
// KaTeX and **bold** spans. Everything else is plain React text, so exam
// statements can never inject raw HTML into the page.
const MATH_PATTERN = /(\\\([\s\S]*?\\\)|\\\[[\s\S]*?\\\]|\$\$[\s\S]*?\$\$|\$[^$\n]+?\$)/g;

function renderBold(text: string, keyPrefix: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return <strong key={`${keyPrefix}-${index}`}>{part.slice(2, -2)}</strong>;
    }
    return <Fragment key={`${keyPrefix}-${index}`}>{part}</Fragment>;
  });
}

function mathHtml(segment: string): { html: string; display: boolean } {
  let tex = segment;
  let display = false;
  if (segment.startsWith('\\(')) tex = segment.slice(2, -2);
  else if (segment.startsWith('\\[')) { tex = segment.slice(2, -2); display = true; }
  else if (segment.startsWith('$$')) { tex = segment.slice(2, -2); display = true; }
  else if (segment.startsWith('$')) tex = segment.slice(1, -1);
  try {
    return {
      html: katex.renderToString(tex.trim(), {
        displayMode: display,
        throwOnError: false,
        trust: false,
        strict: false,
      }),
      display,
    };
  } catch {
    return { html: '', display };
  }
}

export default function MathText({ text, className }: { text: string; className?: string }) {
  const parts = text.split(MATH_PATTERN).filter((part) => part !== '');
  return (
    <span className={className ? `math-text ${className}` : 'math-text'}>
      {parts.map((part, index) => {
        if (/^(\\\(|\\\[|\$\$|\$)/.test(part) && part.length > 2) {
          const { html, display } = mathHtml(part);
          if (html) {
            return (
              <span
                key={index}
                className={display ? 'math-display' : 'math-inline'}
                dir="ltr"
                // KaTeX output with trust:false contains no user HTML.
                dangerouslySetInnerHTML={{ __html: html }}
              />
            );
          }
          return <Fragment key={index}>{part}</Fragment>;
        }
        return <Fragment key={index}>{renderBold(part, `b${index}`)}</Fragment>;
      })}
    </span>
  );
}
