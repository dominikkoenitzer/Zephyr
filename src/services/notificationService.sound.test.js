import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { notificationService } from './notificationService';

describe('the sound opened on the Start click', () => {
  let made;
  beforeEach(() => {
    localStorage.clear();
    made = [];
    notificationService.audioContext = null;
    vi.stubGlobal('AudioContext', class { constructor() { this.state = 'suspended'; this.resume = vi.fn(() => Promise.resolve()); made.push(this); } });
  });
  afterEach(() => { vi.unstubAllGlobals(); notificationService.audioContext = null; });

  it('makes one context and resumes it', () => {
    notificationService.unlockSound();
    notificationService.unlockSound();
    expect(made).toHaveLength(1);
    expect(made[0].resume).toHaveBeenCalled();
    expect(notificationService.audioContext).toBe(made[0]);
  });

  it('makes none while sounds are off', () => {
    vi.spyOn(notificationService, 'getSettings').mockReturnValue({ ...notificationService.getSettings(), soundEnabled: false });
    notificationService.unlockSound();
    vi.restoreAllMocks();
    expect(made).toHaveLength(0);
  });
});
