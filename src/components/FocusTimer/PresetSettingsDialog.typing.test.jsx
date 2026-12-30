import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import PresetSettingsDialog from './PresetSettingsDialog';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let container;
let root;
let saved;

const start = { id: 'custom-1', name: 'Reading', workTime: 1500, shortBreak: 300, longBreak: 900, sessionsUntilLongBreak: 4, color: '#123456' };

function Editor({ initial = start }) {
  const [preset, setPreset] = useState(initial);
  return (
    <PresetSettingsDialog open onOpenChange={() => {}} preset={preset} onPresetChange={setPreset} name="Reading"
      onNameChange={() => {}} colorDraft="#123456" onColorDraftChange={() => {}} colorHex="#123456"
      onSave={() => { saved = preset; }} onCancel={() => {}} />
  );
}

const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
const field = (id) => document.getElementById(id);

// Focus, select the old text, then type one key at a time at the end; returns what the field showed after each key.
const typeKeys = (id, keys) => {
  act(() => field(id).focus());
  const shown = [];
  [...keys].forEach((key, i) => {
    act(() => {
      setValue.call(field(id), i === 0 ? key : field(id).value + key);
      field(id).dispatchEvent(new Event('input', { bubbles: true }));
    });
    shown.push(field(id).value);
  });
  return shown;
};

const empty = (id) => {
  act(() => field(id).focus());
  act(() => {
    setValue.call(field(id), '');
    field(id).dispatchEvent(new Event('input', { bubbles: true }));
  });
};

// Clicking Save takes focus from the field first, as a browser does.
const save = () => {
  act(() => field('preset-name').focus());
  const button = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Save preset'));
  act(() => button.click());
  return saved;
};

describe('typing into the preset lengths', () => {
  beforeEach(() => {
    saved = null;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root.render(<Editor />));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it.each([
    ['2.5', 'preset-work-time'],
    ['7,5', 'preset-work-time'],
    ['1.0', 'preset-work-time'],
    ['6 9', 'preset-work-time'],
    ['-5', 'preset-work-time'],
    ['2.5', 'preset-long-break'],
    ['7,5', 'preset-short-break'],
    ['1.0', 'preset-sessions'],
  ])('keeps %s in %s as typed and never joins its digits into another number', (keys, id) => {
    const shown = typeKeys(id, keys);
    expect(shown.at(-1)).toBe(keys);
    expect(field(id).getAttribute('aria-invalid')).toBe('true');
    const result = save();
    // What cannot be read as whole minutes puts back what the field held before.
    expect(result).toMatchObject({ workTime: 1500, shortBreak: 300, longBreak: 900, sessionsUntilLongBreak: 4 });
    expect(field(id).hasAttribute('aria-invalid')).toBe(false);
  });

  it('reads a leading zero as nothing, so 05 is 5', () => {
    const shown = typeKeys('preset-work-time', '05');
    expect(shown[0]).toBe('0');
    expect(field('preset-work-time').value).toBe('5');
    expect(save().workTime).toBe(300);
  });

  it('puts the old length back when a field is left empty', () => {
    empty('preset-short-break');
    expect(field('preset-short-break').value).toBe('');
    // An emptied field is not a mistake yet.
    expect(field('preset-short-break').hasAttribute('aria-invalid')).toBe(false);
    expect(save()).toMatchObject({ workTime: 1500, shortBreak: 300, longBreak: 900, sessionsUntilLongBreak: 4 });
    expect(field('preset-short-break').value).toBe('5');
  });

  it('still takes whole numbers and keeps each field to its limits', () => {
    typeKeys('preset-work-time', '45');
    typeKeys('preset-sessions', '12');
    expect(field('preset-sessions').value).toBe('10');
    typeKeys('preset-long-break', '0');
    expect(save()).toMatchObject({ workTime: 2700, shortBreak: 300, longBreak: 60, sessionsUntilLongBreak: 10 });
  });

  it('writes each field into its own length, in seconds, and the sessions as a count', () => {
    typeKeys('preset-short-break', '7');
    expect(save()).toEqual({ ...start, shortBreak: 420 });
    typeKeys('preset-long-break', '20');
    expect(save()).toEqual({ ...start, shortBreak: 420, longBreak: 1200 });
    typeKeys('preset-sessions', '6');
    expect(save()).toEqual({ ...start, shortBreak: 420, longBreak: 1200, sessionsUntilLongBreak: 6 });
    typeKeys('preset-work-time', '30');
    expect(save()).toEqual({ ...start, workTime: 1800, shortBreak: 420, longBreak: 1200, sessionsUntilLongBreak: 6 });
    expect(['preset-work-time', 'preset-short-break', 'preset-long-break', 'preset-sessions'].map((id) => field(id).value))
      .toEqual(['30', '7', '20', '6']);
  });

  it('reads a pasted number with spaces around it', () => {
    act(() => field('preset-work-time').focus());
    act(() => {
      setValue.call(field('preset-work-time'), ' 45 ');
      field('preset-work-time').dispatchEvent(new Event('input', { bubbles: true }));
    });
    expect(save().workTime).toBe(2700);
    expect(field('preset-work-time').value).toBe('45');
  });

  it.each([
    ['preset-work-time', 'Enter whole minutes.'],
    ['preset-short-break', 'Enter whole minutes.'],
    ['preset-long-break', 'Enter whole minutes.'],
    ['preset-sessions', 'Enter a whole number.'],
  ])('says under %s what it takes after a wrong entry, and keeps saying it once the old number is back', (id, sentence) => {
    const note = field(`${id}-error`);
    const notes = () => ['preset-work-time', 'preset-short-break', 'preset-long-break', 'preset-sessions'].map((other) => field(`${other}-error`).textContent).join('');
    // The live region is there before its text, or a screen reader stays silent.
    expect(note.getAttribute('aria-live')).toBe('polite');
    expect(notes()).toBe('');
    typeKeys(id, '2.5');
    expect(notes()).toBe(sentence);
    expect(field(id).getAttribute('aria-describedby')).toBe(note.id);
    const spoken = note.firstChild;
    act(() => field('preset-name').focus());
    expect(field(id).value).not.toBe('2.5');
    expect(notes()).toBe(sentence);
    // The same text node, so it is not read out a second time.
    expect(note.firstChild).toBe(spoken);
    expect(field(id).hasAttribute('aria-describedby')).toBe(false);
    typeKeys(id, '6');
    expect(notes()).toBe('');
  });

  it('says nothing for an emptied field or a zero, and a step button clears the sentence', () => {
    const note = field('preset-work-time-error');
    empty('preset-work-time');
    act(() => field('preset-name').focus());
    expect(note.textContent).toBe('');
    typeKeys('preset-work-time', '0');
    expect(note.textContent).toBe('');
    typeKeys('preset-work-time', 'x');
    expect(note.textContent).toBe('Enter whole minutes.');
    act(() => document.querySelector('[aria-label="Increase Focus time"]').click());
    expect(note.textContent).toBe('');
    typeKeys('preset-work-time', 'x');
    act(() => document.querySelector('[aria-label="Decrease Focus time"]').click());
    expect(note.textContent).toBe('');
  });

  it('puts the sentence in anew for a second wrong entry, or a screen reader stays silent', () => {
    const note = field('preset-work-time-error');
    typeKeys('preset-work-time', '-5');
    const first = note.firstChild;
    act(() => field('preset-name').focus());
    typeKeys('preset-work-time', '-');
    expect(note.textContent).toBe('Enter whole minutes.');
    expect(note.firstChild).not.toBe(first);
    const second = note.firstChild;
    typeKeys('preset-work-time', '-7');
    expect(note.firstChild).toBe(second);
  });

  it('leaves a length under a minute alone when the field is left with text that is not a number', () => {
    act(() => root.render(<Editor key="short" initial={{ ...start, workTime: 30 }} />));
    typeKeys('preset-work-time', 'x');
    expect(save().workTime).toBe(30);
    expect(field('preset-work-time').value).toBe('1');
  });
});
