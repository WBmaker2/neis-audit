import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type {
  AuditCheckpointState,
  CustomForbiddenTerm,
  DraftAutoSaveSnapshot,
} from '../../types/neisAudit';

interface NeisAuditDbSchema extends DBSchema {
  checkpoints: {
    key: string;
    value: AuditCheckpointState;
  };
  customRules: {
    key: string;
    value: CustomForbiddenTerm;
  };
  draftSnapshots: {
    key: string;
    value: DraftAutoSaveSnapshot;
  };
}

const DB_NAME = 'neis-audit-db';
const DB_VERSION = 2;
const DEFAULT_CHECKPOINT_KEY = 'latest-audit-checkpoint';
const DEFAULT_DRAFT_SNAPSHOT_KEY = 'latest-anonymized-draft';

const API_KEY_STORAGE_KEY = 'neis_audit_api_key_v1';
const PUBLIC_PC_STORAGE = 'neis_audit_public_pc_v1';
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
          if (!db.objectStoreNames.contains('draftSnapshots')) {
            db.createObjectStore('draftSnapshots', { keyPath: 'sessionId' });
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
 * Zero-PII 익명 편집본 자동 임시저장 (본안 유지: 실명·학번 매핑은 절대 저장하지 않음)
 */
export async function saveDraftAutoSave(
  snapshot: Omit<DraftAutoSaveSnapshot, 'sessionId'>
): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.put('draftSnapshots', {
    ...snapshot,
    sessionId: DEFAULT_DRAFT_SNAPSHOT_KEY,
  });
}

export async function loadDraftAutoSave(): Promise<DraftAutoSaveSnapshot | null> {
  const db = await getDb();
  if (!db) return null;
  const found = await db.get('draftSnapshots', DEFAULT_DRAFT_SNAPSHOT_KEY);
  return found ?? null;
}

export async function clearDraftAutoSave(): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.delete('draftSnapshots', DEFAULT_DRAFT_SNAPSHOT_KEY);
}

/**
 * Zero-PII 멀티 과목·학급 워크스페이스 관리 (IndexedDB draftSnapshots 스토어 재활용)
 * - 실명·학번은 절대 저장하지 않으며 익명 번호 기준 편집본·설정·교차의견만 보관합니다.
 */
export async function listSavedWorkspaces(): Promise<DraftAutoSaveSnapshot[]> {
  const db = await getDb();
  if (!db) return [];
  const all = await db.getAll('draftSnapshots');
  return all
    .filter((item) => item.sessionId !== DEFAULT_DRAFT_SNAPSHOT_KEY)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export async function saveNamedWorkspace(
  snapshot: Omit<DraftAutoSaveSnapshot, 'sessionId'>,
  existingSessionId?: string
): Promise<DraftAutoSaveSnapshot> {
  const sessionId =
    existingSessionId || `ws-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const full: DraftAutoSaveSnapshot = {
    ...snapshot,
    sessionId,
  };
  const db = await getDb();
  if (db) {
    await db.put('draftSnapshots', full);
  }
  return full;
}

export async function deleteSavedWorkspace(sessionId: string): Promise<void> {
  const db = await getDb();
  if (!db) return;
  await db.delete('draftSnapshots', sessionId);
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
 * API 키 및 티어 정책 확인 상태
 */
/** 공용 PC를 체크하면 창을 닫을 때 키를 지우고, 아니면 이 브라우저에 계속 기억한다. */
export function loadPublicPcMode(): boolean {
  try {
    return localStorage.getItem(PUBLIC_PC_STORAGE) === 'true';
  } catch {
    return false;
  }
}

export function loadStoredApiKey(): string {
  try {
    const sessionKey = sessionStorage.getItem(API_KEY_STORAGE_KEY);
    if (sessionKey) return sessionKey;
    return localStorage.getItem(API_KEY_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

export function persistApiKey(apiKey: string, publicPc: boolean): void {
  try {
    const trimmed = apiKey.trim();
    localStorage.setItem(PUBLIC_PC_STORAGE, publicPc ? 'true' : 'false');
    localStorage.removeItem(API_KEY_STORAGE_KEY);
    sessionStorage.removeItem(API_KEY_STORAGE_KEY);
    if (trimmed) (publicPc ? sessionStorage : localStorage).setItem(API_KEY_STORAGE_KEY, trimmed);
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

/**
 * 공용 교무실 PC 퇴근 전 1클릭 완전 흔적 파기(Zero-Trace Purge):
 * 저장된 API 키/정책 + IndexedDB 임시저장본·배치 체크포인트를 모두 삭제합니다.
 * (교내 커스텀 금지어 사전은 옵션에 따라 보존 또는 함께 삭제)
 */
export async function clearAllLocalTraces(options: { includeCustomRules?: boolean } = {}): Promise<void> {
  try {
    localStorage.removeItem(API_KEY_STORAGE_KEY);
    sessionStorage.removeItem(API_KEY_STORAGE_KEY);
    localStorage.removeItem(TIER_ACK_STORAGE_KEY);
    localStorage.removeItem(PAID_TIER_FLAG_KEY);
  } catch {
    // ignore storage errors
  }

  const db = await getDb();
  if (!db) return;

  await db.clear('checkpoints');
  await db.clear('draftSnapshots');
  if (options.includeCustomRules) {
    await db.clear('customRules');
  }
}
