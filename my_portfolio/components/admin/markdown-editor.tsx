"use client";
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";
import CodeMirror, {
  type EditorView,
  type ReactCodeMirrorRef,
  type ViewUpdate,
} from "@uiw/react-codemirror";
import { markdown } from "@codemirror/lang-markdown";
import { useTheme } from "next-themes";
import { Markdown } from "@/components/public/markdown";
import { MediaField } from "@/components/admin/media-field";
import { errorMessage } from "@/lib/error-message";
import { allowedImages, IMAGE_LIMIT } from "@/lib/image-formats";
import { uploadFile, uploadMime } from "@/lib/media-upload";
import type { DataChange } from "@/lib/admin-types";

const emptySubscribe = () => () => {};
const imageMarkdown = (id: string) => `![이미지 설명](/media/${id})`;

export function MarkdownEditor(props: {
  value: string;
  onChange: DataChange<string>;
  mermaid?: boolean;
}) {
  const { resolvedTheme } = useTheme();
  // Match the server's theme during hydration before applying browser preferences.
  const hydrated = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false,
  );
  const [tab, setTab] = useState("write");
  const [showUpload, setShowUpload] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const editor = useRef<ReactCodeMirrorRef>(null);
  const pendingDrop = useRef<{ view: EditorView; position: number } | null>(
    null,
  );

  useLayoutEffect(() => {
    return () => {
      pendingDrop.current = null;
      setUploading(false);
    };
  }, []);

  function appendImage(id: string | null) {
    if (!id) return;
    const insert = `\n\n${imageMarkdown(id)}\n`;
    const view = editor.current?.view;
    if (view)
      view.dispatch({ changes: { from: view.state.doc.length, insert } });
    else props.onChange((current) => current + insert);
    setShowUpload(false);
  }

  async function uploadDroppedImages(
    files: File[],
    view: EditorView,
    position: number,
  ) {
    const request = { view, position };
    pendingDrop.current = request;
    setUploading(true);
    setUploadError("");
    const images: string[] = [];
    const errors: string[] = [];
    for (const file of files) {
      if (pendingDrop.current !== request) return;
      try {
        if (!allowedImages.includes(uploadMime(file)))
          throw new Error("JPEG·PNG·WebP·SVG 이미지만 업로드할 수 있습니다.");
        if (file.size === 0 || file.size > IMAGE_LIMIT)
          throw new Error("이미지 파일이 비어 있거나 4.5MB를 초과했습니다.");
        const image = await uploadFile(file);
        images.push(imageMarkdown(image.id));
      } catch (error) {
        errors.push(
          `${file.name} · ${errorMessage(error, "이미지 업로드에 실패했습니다.")}`,
        );
      }
    }
    if (pendingDrop.current !== request) return;
    if (images.length) {
      const from = view.state.doc.lineAt(request.position).to;
      view.dispatch({
        changes: {
          from,
          insert: `${from ? "\n\n" : ""}${images.join("\n\n")}\n`,
        },
        userEvent: "input.drop",
      });
    }
    pendingDrop.current = null;
    setUploadError(errors.join(" "));
    setUploading(false);
  }

  function trackDropPosition(update: ViewUpdate) {
    const request = pendingDrop.current;
    if (request?.view === update.view && update.docChanged)
      request.position = update.changes.mapPos(request.position, -1);
  }

  function handleDrop(event: React.DragEvent<HTMLDivElement>) {
    const files = Array.from(event.dataTransfer.files);
    if (!files.length) return;
    event.preventDefault();
    const view = editor.current?.view;
    if (!view || pendingDrop.current) return;
    const position = view.posAtCoords(
      { x: event.clientX, y: event.clientY },
      false,
    );
    void uploadDroppedImages(files, view, position);
  }

  return (
    <div className="markdown-editor">
      <div className="editor-tabs">
        <div className="editor-tab-buttons">
          <button
            className={tab === "write" ? "selected" : ""}
            aria-pressed={tab === "write"}
            onClick={() => setTab("write")}
          >
            입력
          </button>
          <button
            className={tab === "preview" ? "selected" : ""}
            aria-pressed={tab === "preview"}
            onClick={() => setTab("preview")}
          >
            미리보기
          </button>
        </div>
        <span className="muted small">Markdown · HTML 실행 안 함</span>
        <button
          className="text-link small"
          aria-expanded={showUpload}
          onClick={() => setShowUpload(!showUpload)}
        >
          이미지 삽입
        </button>
      </div>
      <p className="editor-drop-hint muted small" role="status">
        {uploading
          ? "이미지 업로드·검증 중…"
          : "이미지 파일을 입력창에 끌어다 놓으세요."}
      </p>
      {uploadError && (
        <p className="notice error-notice" role="alert">
          {uploadError}
        </p>
      )}
      {showUpload && (
        <MediaField label="본문 이미지" value={null} onChange={appendImage} />
      )}
      <div className={`editor-panes mode-${tab}`}>
        <div
          className="editor-input"
          onDragOver={(event) => {
            if (!event.dataTransfer.types.includes("Files")) return;
            event.preventDefault();
            event.dataTransfer.dropEffect = pendingDrop.current
              ? "none"
              : "copy";
          }}
          onDropCapture={handleDrop}
        >
          <CodeMirror
            ref={editor}
            value={props.value}
            height="540px"
            theme={hydrated && resolvedTheme === "dark" ? "dark" : "light"}
            extensions={[markdown()]}
            onChange={(value) => props.onChange(() => value)}
            onUpdate={trackDropPosition}
            basicSetup={{ lineNumbers: true, foldGutter: false }}
            aria-label="Markdown 본문 입력"
          />
        </div>
        <div className="editor-preview" aria-label="Markdown 미리보기">
          <Markdown source={props.value} mermaid={props.mermaid} />
        </div>
      </div>
    </div>
  );
}
