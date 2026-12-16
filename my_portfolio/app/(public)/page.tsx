import { connection, after } from "next/server";
import { publicHomePage } from "@/lib/public-data";
import { HomeView } from "@/components/public/home";
import { PublicPage } from "@/components/public/public-page";
import type { Metadata } from "next";
export async function generateMetadata(): Promise<Metadata> {
  await connection();
  const { home: h } = await publicHomePage();
  return {
    title: h.name ? `${h.name} · ${h.job}` : "포트폴리오",
    description: h.intro || "프로젝트와 배움의 기록",
    alternates: { canonical: "/" },
    openGraph: {
      title: h.name ? `${h.name} · ${h.job}` : "포트폴리오",
      description: h.intro || "프로젝트와 배움의 기록",
      images: ["/og/home"],
    },
  };
}
export default async function Page() {
  await connection();
  const { home, sections, projects, blogs, activity, refreshDue } =
    await publicHomePage();
  if (refreshDue) {
    after(async () => {
      const { refreshGithub } = await import("@/lib/github-refresh");
      await refreshGithub(home.github);
    });
  }
  return (
    <PublicPage sections={sections}>
      <HomeView
        home={home}
        projects={projects}
        blogs={blogs}
        activity={activity}
      />
    </PublicPage>
  );
}

export const instant = false;
