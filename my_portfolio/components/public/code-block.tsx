"use client";
import { useEffect, useState, useRef } from "react";
import { Copy, Check } from "lucide-react";
import { renderMermaid } from "@/lib/render-mermaid";

async function highlight(code: string, language: string) {
  try {
    const shiki = await import("shiki");
    return await shiki.codeToHtml(code, {
      lang: language,
      themes: { light: "github-light", dark: "github-dark" },
    });
  } catch {
    return "";
  }
}
// Keep the source and copy button in the initial HTML. Load the syntax
// engine or diagram renderer only as a reader approaches this block.
export function DeferredCodeBlock(props: {
  code: string;
  language: string;
  diagram: boolean;
}) {
  const [ready, setReady] = useState(false);
  function observeBlock(node: HTMLDivElement | null) {
    if (!node || ready) return;
    if (typeof IntersectionObserver === "undefined") {
      setReady(true);
      return;
    }
    let active = true;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!active || !entries.some((entry) => entry.isIntersecting)) return;
        observer.disconnect();
        setReady(true);
      },
      { rootMargin: "480px 0px" },
    );
    observer.observe(node);
    return () => {
      active = false;
      observer.disconnect();
    };
  }

  if (ready && props.diagram)
    return <MermaidBlock key={props.code} code={props.code} />;
  return (
    <CodeBlock
      onAttach={observeBlock}
      code={props.code}
      language={props.language}
      plain={!ready}
    />
  );
}

export function CodeBlock(props: {
  onAttach?: React.RefCallback<HTMLDivElement>;
  code: string;
  language: string;
  plain?: boolean;
  action?: React.ReactNode;
}) {
  const code = props.code;
  const language = props.language;
  const plain = props.plain || language === "text";
  const [rendered, setRendered] = useState({
    code: "",
    language: "",
    html: "",
  });
  const [copied, setCopied] = useState(false);
  const session = useRef({
    active: false,
    copyRequest: 0,
    timer: null as ReturnType<typeof setTimeout> | null,
  });
  useEffect(() => {
    const scope = {
      active: true,
      copyRequest: 0,
      timer: null as ReturnType<typeof setTimeout> | null,
    };
    session.current = scope;
    if (!plain)
      void highlight(code, language).then((html) => {
        if (scope.active) setRendered({ code, language, html });
      });
    return () => {
      scope.active = false;
      if (scope.timer !== null) clearTimeout(scope.timer);
      setCopied(false);
    };
  }, [code, language, plain]);
  async function copyCode() {
    const scope = session.current;
    const request = ++scope.copyRequest;
    try {
      await navigator.clipboard.writeText(code);
      if (!scope.active || request !== scope.copyRequest) return;
      if (scope.timer !== null) clearTimeout(scope.timer);
      setCopied(true);
      scope.timer = setTimeout(() => {
        scope.timer = null;
        if (scope.active) setCopied(false);
      }, 2000);
    } catch {
      if (scope.active && request === scope.copyRequest) setCopied(false);
    }
  }
  function attachBlock(node: HTMLDivElement | null) {
    return props.onAttach?.(node);
  }
  return (
    <div ref={attachBlock} className="code-block">
      <div className="code-toolbar">
        <span>{language}</span>
        <div className="code-actions">
          {props.action}
          <button type="button" aria-label="코드 복사" onClick={copyCode}>
            {copied ? <Check size={14} /> : <Copy size={14} />}{" "}
            {copied ? "복사됨" : "복사"}
          </button>
        </div>
      </div>
      {!plain &&
      rendered.html &&
      rendered.code === code &&
      rendered.language === language ? (
        <div dangerouslySetInnerHTML={{ __html: rendered.html }} />
      ) : (
        <pre>
          <code>{code}</code>
        </pre>
      )}
    </div>
  );
}

type Diagram =
  | { status: "pending" | "retrying" | "failed" }
  | { status: "rendered"; src: string };

export function MermaidBlock(props: { code: string }) {
  const [diagram, setDiagram] = useState<Diagram>({ status: "pending" });
  const status = diagram.status;
  const code = props.code;
  useEffect(() => {
    if (status !== "pending" && status !== "retrying") return;
    const controller = new AbortController();
    void renderMermaid(code, controller.signal).then(
      (src) => {
        if (!controller.signal.aborted) setDiagram({ status: "rendered", src });
      },
      () => {
        if (!controller.signal.aborted) setDiagram({ status: "failed" });
      },
    );
    return () => controller.abort();
  }, [code, status]);
  if (diagram.status === "rendered")
    return (
      // eslint-disable-next-line @next/next/no-img-element -- Mermaid SVG is a browser-generated image URL.
      <img
        className="mermaid-diagram"
        src={diagram.src}
        alt="Mermaid 다이어그램"
        onError={() => setDiagram({ status: "failed" })}
      />
    );
  return (
    <CodeBlock
      code={props.code}
      language="mermaid"
      plain
      action={
        (status === "failed" || status === "retrying") && (
          <button
            type="button"
            disabled={status === "retrying"}
            onClick={() =>
              setDiagram((previous) =>
                previous.status === "failed"
                  ? { status: "retrying" }
                  : previous,
              )
            }
          >
            다이어그램 다시 시도
          </button>
        )
      }
    />
  );
}
