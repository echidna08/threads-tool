import Dexie, { type EntityTable } from 'dexie';
import type { Job, Row, Thumb, Watch } from './types';

export class ToolDB extends Dexie {
  jobs!: EntityTable<Job, 'id'>;
  rows!: EntityTable<Row, 'id'>;
  watches!: EntityTable<Watch, 'id'>;
  thumbs!: EntityTable<Thumb, 'u'>;

  constructor() {
    super('threads-tool');
    this.version(1).stores({
      jobs: '++id, platform, kind, createdAt, status',
      rows: '++id, jobId, &[jobId+key]',
    });
    this.version(2).stores({
      jobs: '++id, platform, kind, createdAt, status',
      rows: '++id, jobId, &[jobId+key]',
      watches: '++id, enabled, createdAt',
    });
    // 프로필 사진 작은 사본 (아이디 → data URL)
    this.version(3).stores({
      jobs: '++id, platform, kind, createdAt, status',
      rows: '++id, jobId, &[jobId+key]',
      watches: '++id, enabled, createdAt',
      thumbs: '&u',
    });
  }
}

export const db = new ToolDB();

/** 중복 키는 조용히 무시하고 새로 들어간 행 수를 돌려준다 */
export async function addRows(jobId: number, rows: { key: string; data: Record<string, unknown> }[]) {
  if (!rows.length) return 0;
  const items: Row[] = rows.map((r) => ({ jobId, key: r.key, data: r.data }));
  try {
    await db.rows.bulkAdd(items);
    return items.length;
  } catch (e: any) {
    // Dexie.BulkError: 실패한 것(중복)만 제외
    const failed = e?.failures ? Object.keys(e.failures).length : 0;
    return items.length - failed;
  }
}

export async function deleteJob(jobId: number) {
  await db.transaction('rw', db.jobs, db.rows, async () => {
    await db.rows.where('jobId').equals(jobId).delete();
    await db.jobs.delete(jobId);
  });
}

export async function clearAll() {
  await db.transaction('rw', [db.jobs, db.rows, db.watches, db.thumbs], async () => {
    await db.rows.clear();
    await db.jobs.clear();
    await db.watches.clear();
    await db.thumbs.clear();
  });
}

export async function jobKeys(jobId: number): Promise<Set<string>> {
  const rows = await db.rows.where('jobId').equals(jobId).toArray();
  return new Set(rows.map((r) => r.key));
}
