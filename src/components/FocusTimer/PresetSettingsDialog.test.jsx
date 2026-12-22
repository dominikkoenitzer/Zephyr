import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import PresetSettingsDialog from './PresetSettingsDialog';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;

const preset = { id: 'custom-1', name: '', workTime: 1500, shortBreak: 300, longBreak: 900, sessionsUntilLongBreak: 4, color: '#123456' };
const noop = () => {};

describe('PresetSettingsDialog copy', () => {
  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => {
      root.render(
        <PresetSettingsDialog
          open
          onOpenChange={noop}
          preset={preset}
          onPresetChange={noop}
          name=""
          onNameChange={noop}
          colorDraft=""
          onColorDraftChange={noop}
          colorHex="#123456"
          onSave={noop}
          onCancel={noop}
        />
      );
    });
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it('shows the labels and the wheel without placeholders or a hint line', () => {
    const dialog = document.querySelector('[role="dialog"]');
    expect(dialog.textContent).toContain('Preset name');
    expect(dialog.textContent).toContain('Hex value');
    expect(dialog.querySelector('input[type="color"]')).not.toBeNull();
    expect(document.getElementById('preset-name').hasAttribute('placeholder')).toBe(false);
    expect(document.getElementById('preset-hex').hasAttribute('placeholder')).toBe(false);
    expect(dialog.textContent).not.toContain('Pick any color from the wheel or paste a hex value.');
  });
});
