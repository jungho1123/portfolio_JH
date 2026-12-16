import type { Metadata } from "next";
import { ListPage, type Search } from "@/components/public/list-page";
export async function generateMetadata(props: {
  searchParams: Search;
}): Promise<Metadata> {
  const p = await props.searchParams;
  return {
    title: "프로젝트",
    alternates: { canonical: "/projects" + (p.page ? `?page=${p.page}` : "") },
    robots: { index: !p.sort && !p.category && !p.tag },
  };
}
export default function Page(props: { searchParams: Search }) {
  return <ListPage kind="PROJECT" searchParams={props.searchParams} />;
}

export const instant = false;
