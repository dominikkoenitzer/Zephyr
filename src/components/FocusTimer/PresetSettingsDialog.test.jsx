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

  it('names the two text fields by their labels and gives them no other text', () => {
    const fields = { 'preset-name': 'Preset name', 'preset-hex': 'Hex value' };
    for (const [id, label] of Object.entries(fields)) {
      const field = document.getElementById(id);
      expect([...field.labels].map((l) => l.textContent)).toEqual([label]);
      for (const attr of ['aria-label', 'aria-labelledby', 'aria-placeholder', 'aria-description', 'aria-describedby', 'title']) {
        expect(field.hasAttribute(attr), `${id} ${attr}`).toBe(false);
      }
    }
  });

  it('says nothing in the colour panel beyond its labels', () => {
    const heading = [...document.querySelectorAll('[role="dialog"] label')].find((l) => l.textContent === 'Color');
    let panel = document.getElementById('preset-hex');
    while (!panel.contains(heading)) panel = panel.parentElement;
    expect(panel.textContent).toBe('ColorLive previewHex value');
  });

  it('names the color input by its Color label', () => {
    const input = [...document.querySelectorAll('[role="dialog"] label')].find((l) => l.textContent === 'Color')?.control;
    expect(input?.type).toBe('color');
    // An aria-label would be read in place of the label.
    expect(input.hasAttribute('aria-label')).toBe(false);
  });

  it('marks a hex value that is not whole, until it is', () => {
    const show = (colorDraft) => act(() => {
      root.render(
        <PresetSettingsDialog open onOpenChange={noop} preset={preset} onPresetChange={noop} name="" onNameChange={noop}
          colorDraft={colorDraft} onColorDraftChange={noop} colorHex="#123456" onSave={noop} onCancel={noop} />
      );
    });
    const field = document.getElementById('preset-hex');
    show('#12345');
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(document.getElementById(field.getAttribute('aria-describedby')).textContent).toBe('Enter # and six characters from 0 to 9 and A to F.');
    show('#12345a');
    expect(field.hasAttribute('aria-invalid')).toBe(false);
    expect(document.getElementById('preset-hex-error').textContent).toBe('');
  });
});
