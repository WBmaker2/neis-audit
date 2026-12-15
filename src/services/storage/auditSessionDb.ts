import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { AuditCheckpointState, CustomForbiddenTerm } from '../../types/neisAudit';

interface NeisAuditDbSchema extends DBSchema {
  checkpoints: {
    key: string;
    value: AuditCheckpointState;
  };
  customRules: {
    key: string;
    value: CustomForbiddenTerm;
  };
}

const DB_NAME = 'neis-audit-db';
const DB_VERSION = 1;
const DEFAULT_CHECKPOINT_KEY = 'latest-audit-checkpoint';

const API_KEY_STORAGE_KEY = 'neis_audit_api_key_v1';
const TIER_ACK_STORAGE_KEY = 'neis_audit_tier_notice_ack_v1';
const PAID_TIER_FLAG_KEY = 'neis_audit_paid_tier_v1';

let dbPromise: Promise<IDBPDatabase<NeisAuditDbSchema>> | null = null;

async function getDb(): Promise<IDBPDatabase<NeisAuditDbSchema> | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    if (!dbPromise) {
      dbPromise = openDB<NeisAuditDbSchema>(DB_NAME, DB_VERSION, {
        upgrade(db) {
          if (!db.objectStoreNames.contains('checkpoints')) {
            db.createObjectStore('checkpoints', { keyPath: 'sessionId' });
          }
          if (!db.objectStoreNames.contains('customRules')) {
            db.createObjectStore('customRules', { keyPath: 'id' });
          }
        },
      });
    }
    return await dbPromise;
  } catch {
    return null;
  }
}

/**
 * 익명 감사 배치 체크포인트 저장 (실명·학번 정보는 절대 저장하지 않음)
 */
export async function saveAuditCheckpoint(
  checkpoint: Omit<AuditCheckpointState, 'sessionId'>
): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.put('checkpoints', {
    ...checkpoint,
    sessionId: DEFAULT_CHECKPOINT_KEY,
  });
}

export async function loadAuditCheckpoint(): Promise<AuditCheckpointState | null> {
  const db = await getDb();
  if (!db) return null;
  const found = await db.get('checkpoints', DEFAULT_CHECKPOINT_KEY);
  return found ?? null;
}

export async function clearAuditCheckpoint(): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.delete('checkpoints', DEFAULT_CHECKPOINT_KEY);
}

/**
 * 교내 커스텀 금지어 사전 관리
 */
export async function listCustomForbiddenTerms(): Promise<CustomForbiddenTerm[]> {
  const db = await getDb();
  if (!db) return [];
  const list = await db.getAll('customRules');
  return list.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export async function saveCustomForbiddenTerm(term: CustomForbiddenTerm): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.put('customRules', term);
}

export async function deleteCustomForbiddenTerm(id: string): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.delete('customRules', id);
}

/**
 * API 키 및 티어 정책 확인 상태 (localStorage)
 */
export function loadStoredApiKey(): string {
  try {
    return localStorage.getItem(API_KEY_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function persistApiKey(apiKey: string, remember: boolean): void {
  try {
    if (remember && apiKey.trim()) {
      localStorage.setItem(API_KEY_STORAGE_KEY, apiKey.trim());
    } else {
      localStorage.removeItem(API_KEY_STORAGE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function loadTierNoticeState(): { acknowledged: boolean; isPaidTier: boolean } {
  try {
    return {
      acknowledged: localStorage.getItem(TIER_ACK_STORAGE_KEY) === '1',
      isPaidTier: localStorage.getItem(PAID_TIER_FLAG_KEY) === '1',
    };
  } catch {
    return { acknowledged: false, isPaidTier: false };
  }
}

export function saveTierNoticeState(acknowledged: boolean, isPaidTier: boolean): void {
  try {
    localStorage.setItem(TIER_ACK_STORAGE_KEY, acknowledged ? '1' : '0');
    localStorage.setItem(PAID_TIER_FLAG_KEY, isPaidTier ? '1' : '0');
  } catch {
    // ignore
  }
}
