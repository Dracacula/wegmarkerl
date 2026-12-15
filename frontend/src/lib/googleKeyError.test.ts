import { describe, expect, it } from 'vitest';
import { ApiError } from '@/lib/api';
import { keyErrorMessage, keySaveWarning } from './googleKeyError';

const t = (key: string, opts?: Record<string, unknown>) =>
  opts?.api ? `${key}|${String(opts.api)}` : key;

const keyError = (code: string, api: string | null) =>
  new ApiError(400, 'Google rejected the API key', undefined, { code, field: 'googleApiKey', api });

describe('keyErrorMessage', () => {
  it('translates each refusal reason, naming the API where Google named one', () => {
    expect(keyErrorMessage(keyError('serviceDisabled', 'Routes API'), t)).toBe(
      'admin.googleKeyErrors.serviceDisabled|Routes API'
    );
    expect(keyErrorMessage(keyError('rejected', 'Places API (New)'), t)).toBe(
      'admin.googleKeyErrors.rejected|Places API (New)'
    );
    expect(keyErrorMessage(keyError('invalidKey', 'Map Tiles API'), t)).toBe(
      'admin.googleKeyErrors.invalidKey|Map Tiles API'
    );
    expect(keyErrorMessage(keyError('unreachable', null), t)).toBe('admin.googleKeyErrors.unreachable');
  });

  it('leaves every other error to the toast', () => {
    expect(keyErrorMessage(new ApiError(400, 'TileMaxZoom must be between 1 and 22.'), t)).toBeNull();
    expect(keyErrorMessage(new ApiError(400, 'x', undefined, { code: 'other', field: 'googleApiKey' }), t)).toBeNull();
    expect(keyErrorMessage(new Error('network'), t)).toBeNull();
  });
});

describe('keySaveWarning', () => {
  it('explains a used-up Google quota after a save that still went through', () => {
    expect(keySaveWarning({ googleKeyWarning: 'quota' }, t)).toBe('admin.googleKeyWarnings.quota');
  });

  it('says nothing after a normal save', () => {
    expect(keySaveWarning({ googleKeyWarning: null }, t)).toBeNull();
    expect(keySaveWarning({}, t)).toBeNull();
    expect(keySaveWarning({ googleKeyWarning: 'somethingNew' }, t)).toBeNull();
  });
});
