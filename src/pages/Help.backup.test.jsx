import { expect, it } from 'vitest';
import source from './Help.jsx?raw';

it('Help says that Safari can clear the data by itself', () => {
  const answer = source.slice(source.indexOf('Is my data backed up?')).split('icon:')[0];
  expect(answer).toContain('Safari can also clear it by itself after about a week without a visit.');
});
