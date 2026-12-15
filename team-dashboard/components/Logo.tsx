import { asset } from "@/lib/snap";
// 서비스 로고 '제때' + 파란 탑승권 마크(app/icon.png 파비콘과 같은 그림, public/logo-mark.png). 글씨는 잉크색(밝은 화면 남색, 어두운 화면 흰색)
export function LogoMark({ size = 34 }: { size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={asset("/logo-mark.png")} width={size} height={size} alt="" aria-hidden="true" className="flex-none" />;
}

export function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <LogoMark size={30} />
      <div className="hidden text-left leading-none sm:block">
        <div className="text-sub font-bold text-ink">제때</div>
        <div className="mt-0.5 text-cap text-ink-3">국내선 지연 정보</div>
      </div>
    </div>
  );
}
