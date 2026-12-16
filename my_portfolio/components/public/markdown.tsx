import type { Element } from "hast";
import { isValidElement } from "react";
import {
  CodeBlock,
  DeferredCodeBlock,
  MermaidBlock,
} from "@/components/public/code-block";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeSlug from "rehype-slug";
import { safeHref } from "@/lib/schemas";
import { markdownHeadings, rehypeArticle } from "@/lib/markdown-toc";
import { ZoomImage } from "@/components/public/actions";

function CodePre(props: {
  children?: React.ReactNode;
  mermaid?: boolean;
  defer?: boolean;
}) {
  const child = isValidElement<{ className?: string; children?: string }>(
    props.children,
  )
    ? props.children
    : null;
  const code = String(child?.props.children ?? "").replace(/\n$/, "");
  const className = child?.props.className || "";
  const diagram = !!props.mermaid && className === "language-mermaid";
  const language = /language-([\w+-]+)/.exec(className)?.[1] || "text";
  if (props.defer && language !== "text")
    return (
      <DeferredCodeBlock code={code} language={language} diagram={diagram} />
    );
  if (diagram) return <MermaidBlock key={code} code={code} />;
  return <CodeBlock code={code} language={language} />;
}

function BlogCodePre(props: { children?: React.ReactNode }) {
  return <CodePre mermaid>{props.children}</CodePre>;
}

export function Markdown(props: {
  source: string;
  mermaid?: boolean;
  toc?: boolean;
  deferCode?: boolean;
}) {
  const mermaid = props.mermaid;
  const content = (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      rehypePlugins={[
        [rehypeSlug, { prefix: "heading-" }],
        ...(props.toc ? [rehypeArticle] : []),
      ]}
      skipHtml
      components={{
        article: ArticleWithContents,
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
        pre: props.deferCode
          ? (props: { children?: React.ReactNode }) => (
              <CodePre defer mermaid={mermaid}>
                {props.children}
              </CodePre>
            )
          : mermaid
            ? BlogCodePre
            : CodePre,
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
  );
  return props.toc ? content : <div className="prose">{content}</div>;
}

function ArticleWithContents(props: {
  node?: Element;
  children?: React.ReactNode;
}) {
  const headings = props.node ? markdownHeadings(props.node) : [];
  return (
    <>
      <div className="prose">{props.children}</div>
      {headings.length > 0 && (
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
      )}
    </>
  );
}
