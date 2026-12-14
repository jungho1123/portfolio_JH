const maxTextSize = 50_000;
let nextDiagramId = 0;
let renderer: Promise<typeof import("mermaid").default> | undefined;

function loadMermaid() {
  renderer ??= import("mermaid")
    .then(({ default: mermaid }) => {
      mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        theme: "default",
        suppressErrorRendering: true,
        maxTextSize,
      });
      return mermaid;
    })
    .catch((error: unknown) => {
      renderer = undefined;
      throw new Error("Mermaid 라이브러리를 불러오지 못했습니다.", {
        cause: error,
      });
    });
  return renderer;
}

export async function renderMermaid(code: string, signal: AbortSignal) {
  signal.throwIfAborted();
  // Mermaid replaces oversized input with a placeholder diagram.
  if (code.length > maxTextSize)
    throw new Error(
      `다이어그램 원본이 ${maxTextSize.toLocaleString("ko-KR")}자를 초과합니다.`,
    );
  const mermaid = await loadMermaid();
  signal.throwIfAborted();

  const container = document.createElement("div");
  container.style.position = "fixed";
  container.style.visibility = "hidden";
  container.setAttribute("aria-hidden", "true");
  document.body.append(container);
  let svg: string;
  try {
    const result = await mermaid.render(
      `mermaid-diagram-${++nextDiagramId}`,
      code,
      container,
    );
    if (result.diagramType === "error")
      throw new Error("다이어그램 유형을 확인할 수 없습니다.");
    svg = result.svg;
  } finally {
    container.remove();
  }
  signal.throwIfAborted();

  const src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
  const image = new Image();
  image.src = src;
  try {
    await image.decode();
  } catch (error) {
    throw new Error("생성된 SVG를 이미지로 열 수 없습니다.", { cause: error });
  }
  signal.throwIfAborted();
  return src;
}
