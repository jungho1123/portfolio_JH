import { isValidElement } from "react";
import { CodeBlock, MermaidBlock } from "@/components/public/code-block";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSlug from "rehype-slug";
import { safeHref, readingMinutes } from "@/lib/schemas";
import { markdownHeadings } from "@/lib/markdown-toc";
import { ZoomImage } from "@/components/public/actions";

function CodePre(props: { children?: React.ReactNode; mermaid?: boolean }) {
  const child = isValidElement<{ className?: string; children?: string }>(
    props.children,
  )
    ? props.children
    : null;
  const code = String(child?.props.children ?? "").replace(/\n$/, "");
  const className = child?.props.className || "";
  if (props.mermaid && className === "language-mermaid")
    return <MermaidBlock key={code} code={code} />;
  const language = /language-([\w+-]+)/.exec(className)?.[1] || "text";
  return <CodeBlock code={code} language={language} />;
}

function BlogCodePre(props: { children?: React.ReactNode }) {
  return <CodePre mermaid>{props.children}</CodePre>;
}

export function Markdown(props: { source: string; mermaid?: boolean }) {
  return (
    <div className="prose">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        rehypePlugins={[[rehypeSlug, { prefix: "heading-" }]]}
        skipHtml
        components={{
          a: (props: { href?: string; children?: React.ReactNode }) => {
            const safe = safeHref(props.href);
            return (
              <a
                href={safe}
                {...(safe?.startsWith("http")
                  ? { target: "_blank", rel: "noopener noreferrer" }
                  : {})}
              >
                {props.children}
              </a>
            );
          },
          img: (props: { src?: string | Blob; alt?: string }) =>
            typeof props.src === "string" &&
            /^\/media\/[a-zA-Z0-9_-]+(?:\?.*)?$/.test(props.src) ? (
              <ZoomImage src={props.src} alt={props.alt || ""} />
            ) : (
              <span className="muted">
                [이미지는 관리자에서 가져온 뒤 삽입하세요: {props.alt}]
              </span>
            ),
          pre: props.mermaid ? BlogCodePre : CodePre,
          table: (props: { children?: React.ReactNode }) => (
            <div
              className="table-scroll"
              tabIndex={0}
              role="region"
              aria-label="표 가로 스크롤"
            >
              <table>{props.children}</table>
            </div>
          ),
        }}
      >
        {props.source}
      </ReactMarkdown>
    </div>
  );
}
export function TableOfContents(props: { source: string }) {
  const headings = markdownHeadings(props.source);
  if (!headings.length) return null;
  return (
    <nav className="toc" aria-label="본문 목차">
      <p className="eyebrow">ON THIS PAGE</p>
      <ol>
        {headings.map((h) => (
          <li
            key={h.id}
            style={{ paddingLeft: `${Math.max(0, h.level - 2) * 12}px` }}
          >
            <a href={`#${h.id}`}>{h.label}</a>
          </li>
        ))}
      </ol>
    </nav>
  );
}
export function ReadingTime(props: { markdown: string }) {
  return <span>{readingMinutes(props.markdown)}분 읽기</span>;
}
