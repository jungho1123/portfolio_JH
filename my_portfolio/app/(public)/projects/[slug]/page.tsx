import { DetailPage } from "@/components/public/detail-page";
import { postMetadata } from "@/lib/public-metadata";
export async function generateMetadata(props: {
  params: Promise<{ slug: string }>;
}) {
  return postMetadata("PROJECT", (await props.params).slug);
}
export default async function Page(props: {
  params: Promise<{ slug: string }>;
}) {
  return <DetailPage kind="PROJECT" slug={(await props.params).slug} />;
}

export const instant = false;
