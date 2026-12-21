import { IS_IG } from '@/core/platform';
/**
 * 로고: 먹색 네모 안의 명단 세 줄, 가운데 줄만 형광펜.
 * "명단에서 추려낸다"는 제품 한 줄 설명을 그대로 그림으로. 확장 아이콘(public/icon)도 같은 모양 (dev/make-icons.mjs).
 */
export const BRAND = { ink: '#171717', paper: '#ffffff', mark: '#cdf24a' };
/** 가운데 줄 색: 스레드 추출기는 형광 연두, 인스타 추출기는 분홍 (툴바에서 둘을 구분) */
export const MARK_LINE = IS_IG ? '#ff5c8a' : BRAND.mark;

export function BrandMark({ size = 28, className }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="8" fill={BRAND.ink} />
      <rect x="8" y="8.6" width="16" height="2.6" rx="1.3" fill={BRAND.paper} opacity="0.55" />
      <rect x="6.5" y="13.2" width="19" height="5.6" rx="1.6" fill={MARK_LINE} />
      <rect x="8" y="14.7" width="12" height="2.6" rx="1.3" fill={BRAND.ink} />
      <rect x="8" y="20.8" width="11" height="2.6" rx="1.3" fill={BRAND.paper} opacity="0.55" />
    </svg>
  );
}
