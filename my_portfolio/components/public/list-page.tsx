import { connection } from "next/server";
import Link from "next/link";
import {
  publicListing,
  publicSections,
  filtersFromRecord,
} from "@/lib/public-data";
import type { PostKind } from "@/lib/schemas";
import { PublicPage } from "@/components/public/public-page";
import { Listing } from "@/components/public/listing";

export type Search = Promise<Record<string, string | string[] | undefined>>;
export async function ListPage(props: {
  kind: PostKind;
  searchParams: Search;
}) {
  await connection();
  let filters;
  try {
    filters = filtersFromRecord(await props.searchParams);
  } catch {
    return (
      <PublicPage sections={await publicSections()}>
        <div className="empty-state">
          <h1>목록 조건을 확인해 주세요.</h1>
          <p>유효하지 않은 정렬 또는 필터입니다.</p>
          <Link
            prefetch={false}
            className="button"
            href={props.kind === "PROJECT" ? "/projects" : "/blog"}
          >
            필터 초기화
          </Link>
        </div>
      </PublicPage>
    );
  }
  const { initial, taxons, sections } = await publicListing(
    props.kind,
    filters,
  );
  return (
    <PublicPage sections={sections}>
      <div className="page-intro">
        <p className="eyebrow">
          {props.kind === "PROJECT"
            ? "SELECTED WORK & EXPERIMENTS"
            : "NOTES & THOUGHTS"}
        </p>
        <h1>
          {props.kind === "PROJECT" ? "Projects" : "Blog"}
          <span className="accent">.</span>
        </h1>
        <p>
          {props.kind === "PROJECT"
            ? "문제를 발견하고, 해결해 나간 과정입니다."
            : "개발하며 배우고 생각한 것을 기록합니다."}
        </p>
      </div>
      <Listing
        key={JSON.stringify(filters)}
        kind={props.kind}
        initial={initial}
        filters={filters}
        taxons={taxons}
      />
    </PublicPage>
  );
}
