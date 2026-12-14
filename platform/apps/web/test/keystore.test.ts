import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { saveIdentity, loadIdentity, saveCategoryKeys, loadCategoryKeys, clearAll, storageKind } from '../lib/keystore';

const keys = { signPublic: 'sp', signSecret: 'ss', boxPublic: 'bp', boxSecret: 'bs' };

describe('keystore', () => {
  it('save/load identity round-trips via fake-indexeddb; missing returns null', async () => {
    expect(storageKind()).toBe('indexeddb');
    await saveIdentity('usr_1', keys);
    expect(await loadIdentity('usr_1')).toEqual(keys);
    expect(await loadIdentity('usr_missing')).toBeNull();
  });

  it('category keys merge per patient', async () => {
    await saveCategoryKeys('pat_1', { LAB: 'k1' });
    await saveCategoryKeys('pat_1', { MED: 'k2' });
    expect(await loadCategoryKeys('pat_1')).toEqual({ LAB: 'k1', MED: 'k2' });
    expect(await loadCategoryKeys('pat_2')).toEqual({});
  });

  it('clearAll forgets everything on this device', async () => {
    await saveIdentity('usr_2', keys);
    await clearAll();
    expect(await loadIdentity('usr_2')).toBeNull();
  });
});
