// 서비스 로고 '제때' + 귤 껍질 활주로 마크(app/icon.svg 파비콘과 같은 모양). 글씨는 잉크색(밝은 화면 남색, 어두운 화면 흰색)
// 마크 = 귤 + 꼭지 잎 + 가운데 점선이 그려진 껍질 띠(귤 껍질을 펼치면 활주로)
export function LogoMark({ size = 34, onDark = false }: { size?: number; onDark?: boolean }) {
  return (
    <svg width={size * 1.1} height={size} viewBox="0 0 110 100" aria-hidden="true">
      <circle cx="40" cy="42" r="29" fill="#F28C28" />
      <path d="M40 13c3-8 12-10 17-8-2 8-10 11-17 8z" fill={onDark ? "#A8D08D" : "#2F6B2A"} />
      <path d="M60 64 C70 74 84 78 104 76" fill="none" stroke="#F7B267" strokeWidth="12" strokeLinecap="round" />
      <path d="M68 70 C76 75 86 77 100 76" fill="none" stroke="#FFF7E8" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="5 6" />
    </svg>
  );
}

export function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <LogoMark />
      <div className="leading-none">
        <div className="text-[19px] font-bold tracking-[-0.02em] text-ink">제때</div>
        <div className="mt-0.5 text-[12px] text-ink-3">국내선 지연 정보</div>
      </div>
    </div>
  );
}
