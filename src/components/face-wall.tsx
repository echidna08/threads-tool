/**
 * 얼굴 벽: 지금까지 모은 사람들의 프로필 사진 모자이크.
 * 전체는 흑백, 셀러·브랜드로 잡힌 사람만 컬러 + 형광펜 테두리 → "명단에서 추려낸 사람"이 눈에 바로 보인다.
 */
import { profileUrl } from '@/core/platform';
import { useState } from 'react';
import { cn } from '@/lib/utils';

export interface Face {
  id: string;
  image?: string;
  lead: boolean;
  /** 지금 필터에 안 맞는 사람: 거의 지운다 */
  dim?: boolean;
}

/**
 * 벽 순서: 진짜 사진 → 그 밖(사진 없음·기본 아바타·못 불러온 사진).
 * 기본 아바타(회색 사람)는 여러 계정이 똑같은 사진이라, 같은 사본이 3명 이상이면 기본으로 본다.
 * keyFirst 가 있으면 그 기준이 먼저 (예: 필터에 맞는 사람 먼저).
 */
export function sortFaces(faces: Face[], keyFirst?: (f: Face) => boolean): Face[] {
  const count = new Map<string, number>();
  for (const f of faces) if (f.image) count.set(f.image, (count.get(f.image) ?? 0) + 1);
  const real = (f: Face) => !!f.image && f.image.startsWith('data:') && (count.get(f.image) ?? 0) < 3;
  return faces
    .map((f, i) => ({ f, i }))
    .sort((a, b) => {
      if (keyFirst) {
        const k = Number(keyFirst(b.f)) - Number(keyFirst(a.f));
        if (k) return k;
      }
      return Number(real(b.f)) - Number(real(a.f)) || a.i - b.i;
    })
    .map((x) => x.f);
}

export function FaceWall({ faces, className }: { faces: Face[]; className?: string }) {
  return (
    <div className={cn('grid auto-rows-[36px] grid-cols-[repeat(auto-fill,36px)] gap-1.5 overflow-hidden', className)}>
      {faces.map((f) => (
        <FaceTile key={f.id} face={f} />
      ))}
    </div>
  );
}

function FaceTile({ face }: { face: Face }) {
  // 깨진 주소를 기억: 나중에 저장된 사진으로 바뀌면 다시 보여 준다
  const [broken, setBroken] = useState<string | null>(null);
  const showImg = !!face.image && broken !== face.image;
  return (
    <a
      href={profileUrl(face.id)}
      target="_blank"
      rel="noreferrer"
      title={`@${face.id}${face.lead ? ' · 셀러·브랜드' : ''}`}
      className={cn(
        'group/face relative block size-9 overflow-hidden rounded-md bg-muted transition-[transform,opacity] duration-300 hover:z-10 hover:scale-125',
        face.lead && 'ring-2 ring-mark',
        face.dim && 'opacity-15 hover:opacity-100',
      )}
    >
      {showImg ? (
        <img
          src={face.image}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setBroken(face.image ?? null)}
          className={cn('size-full object-cover transition-[filter,opacity]', !face.lead && 'opacity-55 grayscale group-hover/face:opacity-100 group-hover/face:grayscale-0')}
        />
      ) : (
        // 사진이 없거나 만료된 계정: 아이디 첫 글자
        <span className={cn('flex size-full items-center justify-center text-xs font-bold uppercase', face.lead ? 'text-foreground' : 'text-muted-foreground/70')}>
          {face.id.replace(/[^a-z0-9가-힣]/gi, '').charAt(0) || '@'}
        </span>
      )}
    </a>
  );
}

/** 데이터가 없을 때 벽 자리를 채우는 빈 칸 */
export function EmptyWall({ count = 60, className }: { count?: number; className?: string }) {
  return (
    <div className={cn('grid auto-rows-[36px] grid-cols-[repeat(auto-fill,36px)] gap-1.5 overflow-hidden', className)}>
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className="size-9 rounded-md border border-dashed border-border" />
      ))}
    </div>
  );
}
