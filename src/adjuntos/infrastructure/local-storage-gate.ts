import { constants } from 'node:fs';
import type { PrivateObjectStorage } from '../application/ports';

/** No adapter is returned until the OS/filesystem security protocol is verified.
 * In particular lstat/realpath followed by open is NOT a race-safe protocol.
 * No filesystem side effects, fallback, DI registration or absence evidence. */
export function createPrivateLocalStorage(config: {
  environment: string; root: string; repositoryRoot: string;
}): PrivateObjectStorage {
  if (config.environment !== 'development') throw new Error('LOCAL_STORAGE_DEVELOPMENT_ONLY');
  if (!config.root || !config.repositoryRoot) throw new Error('LOCAL_STORAGE_CONFIGURATION_INVALID');
  if (process.platform !== 'linux' ||
      typeof constants.O_NOFOLLOW !== 'number' || typeof constants.O_DIRECTORY !== 'number') {
    throw new Error('LOCAL_STORAGE_PLATFORM_UNSUPPORTED');
  }
  // Linux constants alone do not establish ownership, exclusive ancestor control,
  // same-volume durable publication, or barriers for ALL writers.
  throw new Error('LOCAL_STORAGE_SECURITY_PROTOCOL_NOT_VERIFIED');
}
