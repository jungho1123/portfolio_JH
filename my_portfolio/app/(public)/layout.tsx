import { BackToTop } from "@/components/public/actions";

export default function PublicLayout(props: { children: React.ReactNode }) {
  return (
    <>
      {props.children}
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
