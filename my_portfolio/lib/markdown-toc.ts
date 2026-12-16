import type { Element, ElementContent, Root } from "hast";
import { visit } from "unist-util-visit";

// react-markdown passes each element's node to its renderer. Give the detail
// renderer one root containing the already parsed and slugged document.
export function rehypeArticle() {
  return (tree: Root) => {
    tree.children = [
      {
        type: "element",
        tagName: "article",
        properties: {},
        children: tree.children.filter((node) => node.type !== "doctype"),
      },
    ];
  };
}

function headingText(node: ElementContent): string {
  if (node.type === "text") return node.value;
  if (node.type !== "element") return "";
  if (node.tagName === "img") return String(node.properties.alt ?? "");
  return node.children.map(headingText).join("");
}

export function markdownHeadings(article: Element) {
  const headings: { label: string; id: string; level: number }[] = [];
  visit(article, "element", (node) => {
    const id = node.properties.id;
    if (
      typeof id === "string" &&
      id.startsWith("heading-") &&
      /^h[1-6]$/.test(node.tagName)
    )
      headings.push({
        label: headingText(node),
        id,
        level: Number(node.tagName[1]),
      });
  });
  return headings;
}
