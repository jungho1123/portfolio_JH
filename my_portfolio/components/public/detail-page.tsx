import { connection } from "next/server";
import { notFound, permanentRedirect } from "next/navigation";
import { publicPost } from "@/lib/public-data";
import type { PostKind } from "@/lib/schemas";
import { PublicPage } from "@/components/public/public-page";
import { DetailView } from "@/components/public/detail-view";

export async function DetailPage(props: { kind: PostKind; slug: string }) {
  // Resolve the document status before any loading/Suspense boundary.
  // Metadata shares this read, but only the page triggers a redirect.
  await connection();
  const post = await publicPost(props.kind, props.slug);
  if (!post) notFound();
  const base = props.kind === "PROJECT" ? "/projects" : "/blog";
  if (post.data.slug !== props.slug)
    permanentRedirect(`${base}/${post.data.slug}`);
  return (
    <PublicPage sections={post.sections}>
      <DetailView post={post} base={base} preview={false} />
    </PublicPage>
  );
}
