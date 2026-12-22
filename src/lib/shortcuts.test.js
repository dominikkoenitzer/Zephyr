import { afterEach, describe, expect, it, vi } from 'vitest';
import { modKey, renderKeys } from './shortcuts';

const onPlatform = (platform) => vi.spyOn(navigator, 'platform', 'get').mockReturnValue(platform);

afterEach(() => vi.restoreAllMocks());

describe('modKey and renderKeys', () => {
  it('says Ctrl outside Apple devices', () => {
    onPlatform('Win32');
    expect(modKey()).toBe('Ctrl');
    expect(renderKeys(['mod', 'K'])).toEqual(['Ctrl', 'K']);
  });

  it('says ⌘ on a Mac and on an iPhone or iPad', () => {
    for (const platform of ['MacIntel', 'iPhone', 'iPad']) {
      onPlatform(platform);
      expect(renderKeys(['mod', 'Enter'])).toEqual(['⌘', 'Enter']);
    }
  });
});
