/**
 * Encrypted Temporary Credential Vault (Super Admin Exclusive Visibility)
 *
 * Security Guarantees:
 * - Temporary passwords issued on application approval or Super Admin reset are NEVER stored in plaintext.
 * - Each record is encrypted with AES-256-GCM using a unique random 12-byte IV and authenticated tag.
 * - Encryption key is read from APON_TEMP_CREDENTIAL_KEY (hashed to 32 bytes) or lazily generated as a
 *   cryptographically random 32-byte key saved with 0600 permissions alongside the gitignored `.data/` vault.
 * - Entries are automatically revoked/deleted as soon as the user sets their own password or their account is removed.
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import type { ApprovedRole } from '../types';

export interface EncryptedTempCredentialRecord {
  userId: string;
  loginId: string;
  roleUniqueId: string;
  fullName: string;
  primaryRole: ApprovedRole | string;
  appliedPosition?: string;
  applicationId?: string;
  iv: string;
  authTag: string;
  encryptedPassword: string;
  issuedAt: string;
  issuedBy: string;
}

export interface DecryptedTempCredentialRecord {
  userId: string;
  loginId: string;
  roleUniqueId: string;
  fullName: string;
  primaryRole: ApprovedRole | string;
  appliedPosition?: string;
  applicationId?: string;
  temporaryPassword: string;
  issuedAt: string;
  issuedBy: string;
}

interface TempVaultPayload {
  version: number;
  updatedAt: string;
  records: EncryptedTempCredentialRecord[];
}

export function createTempCredentialVault(customVaultPath?: string) {
  const vaultPath =
    customVaultPath || path.join(process.cwd(), '.data', 'temp-credentials-vault.json');
  const keyFilePath = path.join(path.dirname(vaultPath), '.temp-vault.key');
  const lockFilePath = `${vaultPath}.lock`;

  let mutexTail: Promise<unknown> = Promise.resolve();

  function ensureDir() {
    const dir = path.dirname(vaultPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  function resolveCipherKey(): Buffer {
    const envSecret = (process.env.APON_TEMP_CREDENTIAL_KEY || '').trim();
    if (envSecret) {
      return crypto.createHash('sha256').update(envSecret, 'utf8').digest();
    }
    ensureDir();
    if (fs.existsSync(keyFilePath)) {
      const hex = fs.readFileSync(keyFilePath, 'utf8').trim();
      if (/^[0-9a-fA-F]{64}$/.test(hex)) {
        return Buffer.from(hex, 'hex');
      }
    }
    const freshKey = crypto.randomBytes(32);
    fs.writeFileSync(keyFilePath, freshKey.toString('hex'), { encoding: 'utf8', mode: 0o600 });
    return freshKey;
  }

  function runWithLock<T>(task: () => Promise<T> | T): Promise<T> {
    const run = mutexTail.then(async () => {
      ensureDir();
      const deadline = Date.now() + 5000;
      let acquired = false;
      while (!acquired) {
        try {
          const fd = fs.openSync(lockFilePath, 'wx');
          fs.closeSync(fd);
          acquired = true;
        } catch (err: any) {
          if (err?.code === 'EEXIST') {
            try {
              const stat = fs.statSync(lockFilePath);
              if (Date.now() - stat.mtimeMs > 15000) {
                fs.unlinkSync(lockFilePath);
                continue;
              }
            } catch {
              // ignore stale check race
            }
            if (Date.now() > deadline) {
              throw new Error('Timed out acquiring temporary credential vault lock.');
            }
            await new Promise((r) => setTimeout(r, 15));
          } else {
            throw err;
          }
        }
      }
      try {
        return await task();
      } finally {
        try {
          if (fs.existsSync(lockFilePath)) fs.unlinkSync(lockFilePath);
        } catch {
          // ignore
        }
      }
    });
    mutexTail = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  function readPayloadUnsafe(): TempVaultPayload {
    if (fs.existsSync(vaultPath)) {
      try {
        const raw = fs.readFileSync(vaultPath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<TempVaultPayload>;
        if (Array.isArray(parsed?.records)) {
          return {
            version: Number(parsed.version) || 1,
            updatedAt: String(parsed.updatedAt || new Date().toISOString()),
            records: parsed.records
          };
        }
      } catch (err) {
        console.error('[TempCredentialVault] Failed reading vault, starting clean:', err);
      }
    }
    return {
      version: 1,
      updatedAt: new Date().toISOString(),
      records: []
    };
  }

  function writeAtomicUnsafe(payload: TempVaultPayload): void {
    ensureDir();
    const tmp = `${vaultPath}.tmp.${process.pid}.${Date.now()}`;
    fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), { encoding: 'utf8', mode: 0o600 });
    fs.renameSync(tmp, vaultPath);
  }

  function encryptPassword(plain: string): { iv: string; authTag: string; encryptedPassword: string } {
    const key = resolveCipherKey();
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
    const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    const authTag = cipher.getAuthTag();
    return {
      iv: iv.toString('hex'),
      authTag: authTag.toString('hex'),
      encryptedPassword: encrypted.toString('hex')
    };
  }

  function decryptPassword(rec: EncryptedTempCredentialRecord): string | null {
    try {
      const key = resolveCipherKey();
      const decipher = crypto.createDecipheriv(
        'aes-256-gcm',
        key,
        Buffer.from(rec.iv, 'hex')
      );
      decipher.setAuthTag(Buffer.from(rec.authTag, 'hex'));
      const plain = Buffer.concat([
        decipher.update(Buffer.from(rec.encryptedPassword, 'hex')),
        decipher.final()
      ]);
      return plain.toString('utf8');
    } catch {
      return null;
    }
  }

  function matchesRecord(rec: EncryptedTempCredentialRecord, cleanLower: string): boolean {
    return (
      rec.userId.trim().toLowerCase() === cleanLower ||
      rec.loginId.trim().toLowerCase() === cleanLower ||
      rec.roleUniqueId.trim().toLowerCase() === cleanLower
    );
  }

  return {
    getVaultPath: () => vaultPath,

    issueTempCredential: async (params: {
      userId: string;
      loginId: string;
      roleUniqueId: string;
      fullName: string;
      primaryRole: ApprovedRole | string;
      appliedPosition?: string;
      applicationId?: string;
      temporaryPassword: string;
      issuedBy: string;
    }): Promise<DecryptedTempCredentialRecord> => {
      return runWithLock(() => {
        const payload = readPayloadUnsafe();
        const nowIso = new Date().toISOString();
        const sealed = encryptPassword(params.temporaryPassword);
        const userId = params.userId.trim();
        const loginId = params.loginId.trim();
        const roleUniqueId = params.roleUniqueId.trim();

        const record: EncryptedTempCredentialRecord = {
          userId,
          loginId,
          roleUniqueId,
          fullName: params.fullName.trim(),
          primaryRole: params.primaryRole,
          appliedPosition: params.appliedPosition,
          applicationId: params.applicationId,
          iv: sealed.iv,
          authTag: sealed.authTag,
          encryptedPassword: sealed.encryptedPassword,
          issuedAt: nowIso,
          issuedBy: params.issuedBy
        };

        const filtered = payload.records.filter(
          (r) => r.userId.trim().toLowerCase() !== userId.toLowerCase()
        );
        filtered.unshift(record);
        writeAtomicUnsafe({
          version: payload.version,
          updatedAt: nowIso,
          records: filtered
        });

        return {
          userId: record.userId,
          loginId: record.loginId,
          roleUniqueId: record.roleUniqueId,
          fullName: record.fullName,
          primaryRole: record.primaryRole,
          appliedPosition: record.appliedPosition,
          applicationId: record.applicationId,
          temporaryPassword: params.temporaryPassword,
          issuedAt: record.issuedAt,
          issuedBy: record.issuedBy
        };
      });
    },

    getTempCredentialForSuperAdmin: async (
      identifier: string
    ): Promise<DecryptedTempCredentialRecord | null> => {
      return runWithLock(() => {
        const cleanLower = String(identifier || '').trim().toLowerCase();
        if (!cleanLower) return null;
        const payload = readPayloadUnsafe();
        const found = payload.records.find((r) => matchesRecord(r, cleanLower));
        if (!found) return null;
        const plain = decryptPassword(found);
        if (!plain) return null;
        return {
          userId: found.userId,
          loginId: found.loginId,
          roleUniqueId: found.roleUniqueId,
          fullName: found.fullName,
          primaryRole: found.primaryRole,
          appliedPosition: found.appliedPosition,
          applicationId: found.applicationId,
          temporaryPassword: plain,
          issuedAt: found.issuedAt,
          issuedBy: found.issuedBy
        };
      });
    },

    listTempCredentialsMapForSuperAdmin: async (): Promise<
      Record<string, DecryptedTempCredentialRecord>
    > => {
      return runWithLock(() => {
        const payload = readPayloadUnsafe();
        const map: Record<string, DecryptedTempCredentialRecord> = {};
        for (const rec of payload.records) {
          const plain = decryptPassword(rec);
          if (!plain) continue;
          map[rec.userId] = {
            userId: rec.userId,
            loginId: rec.loginId,
            roleUniqueId: rec.roleUniqueId,
            fullName: rec.fullName,
            primaryRole: rec.primaryRole,
            appliedPosition: rec.appliedPosition,
            applicationId: rec.applicationId,
            temporaryPassword: plain,
            issuedAt: rec.issuedAt,
            issuedBy: rec.issuedBy
          };
        }
        return map;
      });
    },

    revokeByUserId: async (identifierOrIds: string | string[]): Promise<boolean> => {
      return runWithLock(() => {
        const candidates = (Array.isArray(identifierOrIds) ? identifierOrIds : [identifierOrIds])
          .map((x) => String(x || '').trim().toLowerCase())
          .filter(Boolean);
        if (candidates.length === 0) return false;
        const payload = readPayloadUnsafe();
        const next = payload.records.filter(
          (r) => !candidates.some((c) => matchesRecord(r, c))
        );
        if (next.length === payload.records.length) return false;
        writeAtomicUnsafe({
          version: payload.version,
          updatedAt: new Date().toISOString(),
          records: next
        });
        return true;
      });
    }
  };
}

export const defaultTempCredentialVault = createTempCredentialVault();
