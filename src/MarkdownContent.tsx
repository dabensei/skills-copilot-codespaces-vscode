import type { ReactNode } from "react";

function inline(text: string, onPin: (word: string) => void, keyPrefix: string): ReactNode[] {
  const pieces = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return pieces.map((piece, index) => {
    if (piece.startsWith("**") && piece.endsWith("**")) {
      const word = piece.slice(2, -2);
      return (
        <button className="pin-word" key={`${keyPrefix}-${index}`} onClick={() => onPin(word)} title={`Pin “${word}”`}>
          {word}
        </button>
      );
    }
    if (piece.startsWith("`") && piece.endsWith("`")) {
      return <code key={`${keyPrefix}-${index}`}>{piece.slice(1, -1)}</code>;
    }
    return piece;
  });
}

export default function MarkdownContent({ content, onPin }: { content: string; onPin: (word: string) => void }) {
  const lines = content.split(/\r?\n/);
  const output: ReactNode[] = [];
  let list: string[] = [];
  let code: string[] = [];
  let codeLanguage = "";
  let table: string[] = [];
  const flushList = () => {
    if (!list.length) return;
    output.push(<ul key={`list-${output.length}`}>{list.map((line, i) => <li key={i}>{inline(line, onPin, `li-${output.length}-${i}`)}</li>)}</ul>);
    list = [];
  };
  const flushTable = () => {
    if (table.length < 2) {
      table.forEach((line) => output.push(<p key={`table-text-${output.length}`}>{inline(line, onPin, `table-text-${output.length}`)}</p>));
      table = [];
      return;
    }
    const cells = (line: string) => line.trim().replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim());
    const rows = table.filter((line) => !/^\|?[\s:|-]+\|?$/.test(line));
    output.push(
      <div className="table-scroll" key={`table-${output.length}`}>
        <table>
          <thead><tr>{cells(rows[0] || "").map((cell, i) => <th key={i}>{inline(cell, onPin, `th-${i}`)}</th>)}</tr></thead>
          <tbody>{rows.slice(1).map((row, rowIndex) => <tr key={rowIndex}>{cells(row).map((cell, i) => <td key={i}>{inline(cell, onPin, `td-${rowIndex}-${i}`)}</td>)}</tr>)}</tbody>
        </table>
      </div>,
    );
    table = [];
  };
  const flushParagraph = (line: string, index: number) => {
    if (!line.trim()) return;
    const heading = /^(#{1,4})\s+(.+)$/.exec(line);
    if (heading) {
      const Tag = `h${heading[1].length}` as "h1" | "h2" | "h3" | "h4";
      output.push(<Tag key={`heading-${index}`}>{inline(heading[2], onPin, `heading-${index}`)}</Tag>);
    } else if (/^>\s?/.test(line)) {
      output.push(<blockquote key={`quote-${index}`}>{inline(line.replace(/^>\s?/, ""), onPin, `quote-${index}`)}</blockquote>);
    } else {
      output.push(<p key={`paragraph-${index}`}>{inline(line, onPin, `paragraph-${index}`)}</p>);
    }
  };

  lines.forEach((line, index) => {
    if (code.length || line.startsWith("```")) {
      if (line.startsWith("```")) {
        if (code.length) {
          output.push(<pre key={`code-${index}`} data-language={codeLanguage}><code>{code.join("\n")}</code></pre>);
          code = [];
          codeLanguage = "";
        } else {
          flushList();
          flushTable();
          codeLanguage = line.slice(3).trim();
        }
      } else {
        code.push(line);
      }
      return;
    }
    if (/^\s*\|/.test(line)) {
      flushList();
      table.push(line);
      return;
    }
    flushTable();
    if (/^\s*[-*]\s+/.test(line)) {
      list.push(line.replace(/^\s*[-*]\s+/, ""));
      return;
    }
    flushList();
    flushParagraph(line, index);
  });
  flushList();
  flushTable();
  if (code.length) output.push(<pre key="code-final" data-language={codeLanguage}><code>{code.join("\n")}</code></pre>);
  return <div className="markdown-content">{output}</div>;
}
