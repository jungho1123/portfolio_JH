import { Suspense } from "react";
import { connection } from "next/server";
import { publicSections } from "@/lib/public-data";
import { sectionLinks } from "@/components/public/home";
import { Header } from "@/components/public/header";
import { BackToTop } from "@/components/public/actions";

async function Navigation() {
  await connection();
  const { home, hasProjects, hasBlogs } = await publicSections();
  return (
    <Header
      name={home.name}
      sections={sectionLinks(home, hasProjects, hasBlogs)}
    />
  );
}
export default function PublicLayout(props: { children: React.ReactNode }) {
  return (
    <>
      <Suspense
        fallback={
          <header className="site-header" aria-busy="true">
            <div className="header-inner">
              <span className="wordmark">PORTFOLIO</span>
            </div>
          </header>
        }
      >
        <Navigation />
      </Suspense>
      {/* Pages render their main content in the first HTML. Only secondary
          sections like the header and related links stream separately. */}
      <main id="main" className="site-main">
        {props.children}
      </main>
      <footer className="site-footer">
        <span>프로젝트와 배움의 기록.</span>
        <a href="#main" className="mono">
          BACK TO TOP ↑
        </a>
      </footer>
      <BackToTop />
    </>
  );
}
