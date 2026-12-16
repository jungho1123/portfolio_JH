import { test } from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Markdown } from "../components/public/markdown";

test("detail contents follow rendered GFM headings and their duplicate IDs", () => {
  const source = [
    "## **기록**과 ~~취소~~",
    "> ### 기록과 취소",
    "## `코드` [링크](/blog)",
    "```text\n## 본문 코드\n```",
    "<script>unsafe()</script>",
  ].join("\n\n");
  const html = renderToStaticMarkup(
    createElement(Markdown, { source, toc: true }),
  );
  const ids = Array.from(html.matchAll(/<h[1-6] id="([^"]+)"/g), (m) => m[1]);
  assert.deepEqual(ids, [
    "heading-기록과-취소",
    "heading-기록과-취소-1",
    "heading-코드-링크",
  ]);
  const links = Array.from(html.matchAll(/href="#([^"]+)"/g), (m) => m[1]);
  assert.deepEqual(links, ids);
  assert.match(html, />코드 링크<\/a>/);
  assert.doesNotMatch(html, /unsafe\(\)/);
  const inline = renderToStaticMarkup(createElement(Markdown, { source }));
  assert.doesNotMatch(inline, /class="toc"/);
});

test("deferred code and diagrams are readable in server HTML before JavaScript loads", () => {
  const source = [
    "```typescript\nconst answer = 42;\n```",
    "```mermaid\nflowchart LR\nA-->B\n```",
    "![사진](/media/photo)",
    "![외부](https://example.com/image.jpg)",
  ].join("\n\n");
  const html = renderToStaticMarkup(
    createElement(Markdown, {
      source,
      toc: true,
      mermaid: true,
      deferCode: true,
    }),
  );
  assert.match(html, /<code>const answer = 42;<\/code>/);
  assert.match(html, /<code>flowchart LR\nA--&gt;B<\/code>/);
  assert.equal(html.match(/aria-label="코드 복사"/g)?.length, 2);
  assert.match(html, /src="\/media\/photo\?w=1400"/);
  assert.doesNotMatch(html, /example\.com|class="toc"/);
});
