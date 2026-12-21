/**
 * 수집 중 얼굴 줄: 방금 모은 사람이 왼쪽에서 하나씩 붙는다 (팝업).
 * 사진은 스레드 탭이 만들어 넘긴 작은 사본(thumbs)을 쓰고, 아직 없으면 아이디 첫 글자.
 */
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, motion } from 'framer-motion';
import { db } from '@/core/db';

export function LiveFaces({ jobId, count = 9 }: { jobId: number | null; count?: number }) {
  const faces = useLiveQuery(async () => {
    if (!jobId) return [];
    const rows = await db.rows.where('jobId').equals(jobId).reverse().limit(count * 3).toArray();
    const ids: string[] = [];
    for (const r of rows) {
      const u = String(r.data.username ?? '');
      if (u && !ids.includes(u)) ids.push(u);
      if (ids.length >= count) break;
    }
    const thumbs = await db.thumbs.bulkGet(ids);
    return ids.map((u, i) => ({ u, d: thumbs[i]?.d }));
  }, [jobId, count]);

  if (!faces?.length) return null;
  return (
    <div className="flex h-8 items-center gap-1 overflow-hidden" aria-label="방금 모은 사람">
      <AnimatePresence initial={false}>
        {faces.map((f) => (
          <motion.span
            key={f.u}
            layout
            initial={{ opacity: 0, scale: 0.4 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            transition={{ type: 'spring', stiffness: 500, damping: 30 }}
            title={`@${f.u}`}
            className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted text-xs font-bold uppercase text-muted-foreground"
          >
            {f.d ? <img src={f.d} alt="" className="size-full object-cover" /> : f.u.replace(/[^a-z0-9]/gi, '').charAt(0) || '@'}
          </motion.span>
        ))}
      </AnimatePresence>
    </div>
  );
}
