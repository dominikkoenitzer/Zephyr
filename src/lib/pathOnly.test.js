import { describe, expect, it } from 'vitest';
import { pathOnly } from './pathOnly';

describe('pathOnly', () => {
  it.each([
    ['https://zephyr.example/focus?taskId=1&title=Call%20the%20doctor&start=1', 'https://zephyr.example/focus'],
    ['https://zephyr.example/tasks#call-the-doctor', 'https://zephyr.example/tasks'],
    ['https://zephyr.example/tasks#a?title=b', 'https://zephyr.example/tasks'],
    ['https://zephyr.example/', 'https://zephyr.example/'],
  ])('sends %s as %s', (url, sent) => {
    expect(pathOnly({ type: 'pageview', url })).toEqual({ type: 'pageview', url: sent });
  });
});
