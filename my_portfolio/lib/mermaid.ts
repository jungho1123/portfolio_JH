import { renderMermaid } from "@/lib/render-mermaid";
import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import { visit } from "unist-util-visit";
import { errorMessage } from "@/lib/error-message";

const markdownParser = unified().use(remarkParse).use(remarkGfm);
export function mermaidCodeBlocks(markdown: string) {
  const blocks: string[] = [];
  visit(markdownParser.parse(markdown), "code", (node) => {
    if (node.lang?.split(/\s+/, 1)[0] === "mermaid") blocks.push(node.value);
  });
  return blocks;
}

export async function validateMermaid(blocks: string[], signal: AbortSignal) {
  signal.throwIfAborted();
  let rejectValidation: (reason: unknown) => void;
  const onAbort = () => rejectValidation(signal.reason);
  const aborted = new Promise<never>((_, reject) => {
    rejectValidation = reject;
  });
  signal.addEventListener("abort", onAbort, { once: true });
  try {
    for (const [index, code] of blocks.entries()) {
      try {
        await Promise.race([renderMermaid(code, signal), aborted]);
      } catch (error) {
        signal.throwIfAborted();
        throw new Error(
          `Mermaid 블록 ${index + 1} 렌더링 실패. ${errorMessage(error, "다이어그램을 렌더링하지 못했습니다.")}`,
          { cause: error },
        );
      }
    }
  } finally {
    signal.removeEventListener("abort", onAbort);
  }
}
