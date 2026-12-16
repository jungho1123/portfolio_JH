"use client";
import { Header, type SectionLink } from "@/components/public/header";
import type { PublicSections } from "@/lib/public-data";

function sectionLinks(sections: PublicSections): SectionLink[] {
  return [
    { id: "about", label: "About me", show: sections.hasAbout },
    { id: "education", label: "Education", show: sections.hasEducation },
    { id: "stack", label: "Stack", show: sections.hasStack },
    { id: "experience", label: "Experience", show: sections.hasExperience },
    { id: "projects", label: "Projects", show: sections.hasProjects },
    { id: "blog", label: "Blog", show: sections.hasBlogs },
  ]
    .filter((s) => s.show)
    .map(({ id, label }) => ({ id, label }));
}

// Activity leaves hidden pages in the DOM. Keep #main on the active one
// so both the skip link and the footer target the visible content.
function attachMain(element: HTMLElement | null) {
  if (!element) return;
  element.id = "main";
  return () => element.removeAttribute("id");
}

// The page query already knows which sections are public. Rendering them
// together keeps the header and content on the same publication snapshot.
export function PublicPage(props: {
  sections: PublicSections | null;
  children: React.ReactNode;
}) {
  return (
    <>
      {props.sections && (
        <Header
          name={props.sections.name}
          sections={sectionLinks(props.sections)}
        />
      )}
      <main ref={attachMain} id="main" className="site-main">
        {props.children}
      </main>
    </>
  );
}
