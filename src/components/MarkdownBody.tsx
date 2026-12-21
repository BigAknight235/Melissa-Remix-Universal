import type { ReactNode } from 'react';

interface MarkdownBodyProps {
  text: string;
  invert?: boolean;
}

function isSafeHref(rawUrl: string): boolean {
  try {
    const trimmed = rawUrl.trim();
    if (/^mailto:/i.test(trimmed)) return true;
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function renderInline(line: string, keyPrefix: string, invert: boolean): ReactNode[] {
  const nodes: ReactNode[] = [];
  // Matches: [label](url), `code`, **bold**, __bold__, *italic*, _italic_, or bare https:// links
  const pattern =
    /(\[([^\]]+)\]\(([^)\s]+)\)|`([^`]+)`|\*\*([^*]+)\*\*|__([^_]+)__|(?<!\*)\*([^*\n]+)\*(?!\*)|(?<!_)_([^_\n]+)_(?!_)|(https?:\/\/[^\s<)]+))/g;

  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = pattern.exec(line)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(line.slice(lastIndex, match.index));
    }

    const tokenKey = `${keyPrefix}-${idx++}`;
    if (match[2] !== undefined && match[3] !== undefined) {
      const label = match[2];
      const href = match[3];
      if (isSafeHref(href)) {
        nodes.push(
          <a
            key={tokenKey}
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className={`underline underline-offset-2 break-words ${
              invert
                ? 'text-blue-100 hover:text-white'
                : 'text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300'
            }`}
          >
            {label}
          </a>
        );
      } else {
        nodes.push(label);
      }
    } else if (match[4] !== undefined) {
      nodes.push(
        <code
          key={tokenKey}
          className={`font-mono text-[0.85em] px-1.5 py-0.5 rounded ${
            invert
              ? 'bg-blue-700/70 text-white'
              : 'bg-slate-200/80 dark:bg-slate-700/80 text-slate-900 dark:text-slate-100'
          }`}
        >
          {match[4]}
        </code>
      );
    } else if (match[5] !== undefined || match[6] !== undefined) {
      nodes.push(
        <strong key={tokenKey} className="font-semibold">
          {match[5] ?? match[6]}
        </strong>
      );
    } else if (match[7] !== undefined || match[8] !== undefined) {
      nodes.push(
        <em key={tokenKey} className="italic">
          {match[7] ?? match[8]}
        </em>
      );
    } else if (match[9] !== undefined) {
      let url = match[9];
      let trailing = '';
      while (/[.,;:!?]$/.test(url)) {
        trailing = url.slice(-1) + trailing;
        url = url.slice(0, -1);
      }
      if (isSafeHref(url)) {
        nodes.push(
          <a
            key={tokenKey}
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className={`underline underline-offset-2 break-all ${
              invert
                ? 'text-blue-100 hover:text-white'
                : 'text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300'
            }`}
          >
            {url}
          </a>
        );
        if (trailing) nodes.push(trailing);
      } else {
        nodes.push(match[9]);
      }
    }

    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < line.length) {
    nodes.push(line.slice(lastIndex));
  }

  return nodes;
}

function renderMarkdownTextBlock(block: string, blockIdx: number, invert: boolean): ReactNode[] {
  const lines = block.replace(/\r\n/g, '\n').split('\n');
  const elements: ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      elements.push(
        <hr
          key={`hr-${blockIdx}-${i}`}
          className={`my-2 border-t ${invert ? 'border-blue-400/50' : 'border-slate-200 dark:border-slate-700'}`}
        />
      );
      i += 1;
      continue;
    }

    // Headings (# to ####)
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = renderInline(headingMatch[2], `h-${blockIdx}-${i}`, invert);
      const sizeClass =
        level === 1
          ? 'text-base font-display font-semibold mt-1'
          : level === 2
          ? 'text-[15px] font-display font-semibold mt-1'
          : 'text-sm font-semibold mt-0.5';
      elements.push(
        <div key={`h-${blockIdx}-${i}`} className={`${sizeClass} break-words`}>
          {content}
        </div>
      );
      i += 1;
      continue;
    }

    // Blockquote
    if (/^>\s?/.test(trimmed)) {
      const quoteLines: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      elements.push(
        <blockquote
          key={`bq-${blockIdx}-${i}`}
          className={`border-l-2 pl-3 py-0.5 space-y-1 ${
            invert
              ? 'border-blue-200/80 text-blue-50'
              : 'border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300'
          }`}
        >
          {quoteLines.map((ql, qi) => (
            <p key={qi} className="break-words">
              {renderInline(ql, `bq-${blockIdx}-${i}-${qi}`, invert)}
            </p>
          ))}
        </blockquote>
      );
      continue;
    }

    // Unordered list
    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*+]\s+/, ''));
        i += 1;
      }
      elements.push(
        <ul key={`ul-${blockIdx}-${i}`} className="list-disc pl-5 space-y-1">
          {items.map((item, ii) => (
            <li key={ii} className="break-words">
              {renderInline(item, `ul-${blockIdx}-${i}-${ii}`, invert)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      elements.push(
        <ol key={`ol-${blockIdx}-${i}`} className="list-decimal pl-5 space-y-1">
          {items.map((item, ii) => (
            <li key={ii} className="break-words">
              {renderInline(item, `ol-${blockIdx}-${i}-${ii}`, invert)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph (gather contiguous non-special lines)
    const paraLines: string[] = [];
    while (i < lines.length) {
      const candidate = lines[i].trim();
      if (
        !candidate ||
        /^(#{1,4})\s+/.test(candidate) ||
        /^>\s?/.test(candidate) ||
        /^[-*+]\s+/.test(candidate) ||
        /^\d+\.\s+/.test(candidate) ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(candidate)
      ) {
        break;
      }
      paraLines.push(lines[i]);
      i += 1;
    }
    elements.push(
      <p key={`p-${blockIdx}-${i}`} className="whitespace-pre-wrap break-words">
        {paraLines.map((pl, pi) => (
          <span key={pi}>
            {pi > 0 && '\n'}
            {renderInline(pl, `p-${blockIdx}-${i}-${pi}`, invert)}
          </span>
        ))}
      </p>
    );
  }

  return elements;
}

export function MarkdownBody({ text, invert = false }: MarkdownBodyProps) {
  const blocks = text.split(/(```[\s\S]*?```)/g);
  return (
    <div className="space-y-2 text-sm leading-relaxed">
      {blocks.map((block, idx) => {
        if (block.startsWith('```') && block.endsWith('```')) {
          const inner = block.slice(3, -3).replace(/^[a-zA-Z0-9_-]+\n/, '');
          return (
            <pre
              key={idx}
              className="font-mono text-xs bg-slate-900 text-slate-100 dark:bg-slate-950 border border-slate-800 rounded-lg p-3 overflow-x-auto"
            >
              <code>{inner}</code>
            </pre>
          );
        }
        const rendered = renderMarkdownTextBlock(block, idx, invert);
        if (rendered.length === 0) return null;
        return (
          <div key={idx} className="space-y-2">
            {rendered}
          </div>
        );
      })}
    </div>
  );
}
