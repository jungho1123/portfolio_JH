import { fileTypeFromBuffer } from "file-type";
import { SaxesParser } from "saxes";
import sharp from "sharp";
import ipaddr from "ipaddr.js";
import { fail } from "@/lib/errors";
import { allowedImages, IMAGE_LIMIT, SVG_MIME } from "@/lib/image-formats";

export { allowedImages, IMAGE_LIMIT } from "@/lib/image-formats";

const configuredPdfLimit = Number(process.env.RESUME_MAX_BYTES || 10_000_000);
export const PDF_LIMIT =
  Number.isSafeInteger(configuredPdfLimit) && configuredPdfLimit > 0
    ? configuredPdfLimit
    : 10_000_000;

function validateSvg(bytes: Uint8Array) {
  let source: string;
  try {
    source = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    fail(400, "UTF-8로 인코딩한 SVG 파일을 업로드하세요.");
  }
  const invalidSvg = () => fail(400, "올바른 UTF-8 SVG 파일을 업로드하세요.");
  const unsafeSvg = () =>
    fail(400, "SVG의 스크립트·HTML·외부 참조·문서 유형 선언을 제거하세요.");
  const parser = new SaxesParser({ xmlns: true });
  parser.on("error", invalidSvg);
  parser.on("doctype", unsafeSvg);
  parser.on("processinginstruction", unsafeSvg);
  parser.on("xmldecl", ({ encoding }) => {
    if (encoding && !/^utf-?8$/i.test(encoding)) invalidSvg();
  });
  let seenRoot = false;
  parser.on("opentag", (tag) => {
    if (!seenRoot) {
      if (tag.local !== "svg" || tag.uri !== "http://www.w3.org/2000/svg")
        invalidSvg();
      seenRoot = true;
    }
    const element = tag.local.toLowerCase();
    if (
      element === "script" ||
      element === "foreignobject" ||
      tag.uri === "http://www.w3.org/2001/XInclude"
    )
      unsafeSvg();

    for (const attribute of Object.values(tag.attributes)) {
      const name = attribute.local.toLowerCase();
      if (
        name.startsWith("on") ||
        (name === "base" && attribute.prefix === "xml")
      )
        unsafeSvg();
      if (name !== "href" && name !== "src") continue;
      const reference = attribute.value.trim();
      if (
        !reference.startsWith("#") &&
        !/^data:image\/(png|jpeg|webp);base64,/i.test(reference)
      )
        unsafeSvg();
    }
  });
  parser.write(source).close();
}

export async function validateFile(bytes: Uint8Array, declaredMime: string) {
  if (
    bytes.length >
      (declaredMime === "application/pdf" ? PDF_LIMIT : IMAGE_LIMIT) ||
    !bytes.length
  )
    fail(400, "파일 크기 제한을 초과했습니다.");
  if (declaredMime === SVG_MIME) {
    validateSvg(bytes);
  } else {
    const type = await fileTypeFromBuffer(bytes);
    if (
      type?.mime !== declaredMime ||
      ![...allowedImages, "application/pdf"].includes(declaredMime)
    )
      fail(400, "실제 파일 유형과 업로드 형식이 일치하지 않습니다.");
  }
  if (declaredMime.startsWith("image/")) {
    try {
      await sharp(bytes, {
        limitInputPixels: 40_000_000,
        animated: false,
      }).stats();
    } catch {
      fail(400, "손상되었거나 너무 큰 이미지입니다.");
    }
  }
  return declaredMime;
}
export function isPublicAddress(address: string) {
  try {
    return ipaddr.process(address).range() === "unicast";
  } catch {
    return false;
  }
}
