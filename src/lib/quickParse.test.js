import { afterEach, describe, it, expect, vi } from 'vitest';
import { parseQuickTask } from './quickParse';

const pad = (n) => String(n).padStart(2, '0');
const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const todayStart = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};
const addDays = (n) => {
  const d = todayStart();
  d.setDate(d.getDate() + n);
  return toISO(d);
};

describe('parseQuickTask', () => {
  it('handles empty / invalid input', () => {
    expect(parseQuickTask('')).toEqual({ title: '', dueDate: null, priority: null, tags: [] });
    expect(parseQuickTask(null).title).toBe('');
    expect(parseQuickTask(undefined).tags).toEqual([]);
  });

  it('keeps a plain title untouched', () => {
    const r = parseQuickTask('Buy milk');
    expect(r).toEqual({ title: 'Buy milk', dueDate: null, priority: null, tags: [] });
  });

  it('extracts #tags (lowercased, de-duplicated) and strips them from the title', () => {
    const r = parseQuickTask('Call mom #Family #family');
    expect(r.tags).toEqual(['family']);
    expect(r.title).toBe('Call mom');
  });

  it('parses priority tokens', () => {
    expect(parseQuickTask('Ship it !high').priority).toBe('high');
    expect(parseQuickTask('Ship it !h').priority).toBe('high');
    expect(parseQuickTask('Ship it p1').priority).toBe('high');
    expect(parseQuickTask('Ship it !med').priority).toBe('medium');
    expect(parseQuickTask('Ship it !low').priority).toBe('low');
    expect(parseQuickTask('Ship it p3').priority).toBe('low');
  });

  it('reads p1, p2 and p3 as a priority only at the end, where nothing else needs them', () => {
    expect(parseQuickTask('Read p1 of the contract')).toEqual({ title: 'Read p1 of the contract', dueDate: null, priority: null, tags: [] });
    expect(parseQuickTask('Fix p2 then p3 bugs').priority).toBeNull();
    expect(parseQuickTask('p1 call Bob')).toMatchObject({ title: 'call Bob', priority: 'high' });
    expect(parseQuickTask('p1 of the contract')).toMatchObject({ title: 'p1 of the contract', priority: null });
    expect(parseQuickTask('Ship it p1 #work')).toMatchObject({ title: 'Ship it', priority: 'high', tags: ['work'] });
    expect(parseQuickTask('Ship it p2 tomorrow')).toMatchObject({ title: 'Ship it', priority: 'medium', dueDate: addDays(1) });
    expect(parseQuickTask('Read p1 of the contract !low')).toMatchObject({ title: 'Read p1 of the contract', priority: 'low' });
    expect(parseQuickTask('Ship p1 !low')).toMatchObject({ title: 'Ship', priority: 'low' });
    expect(parseQuickTask('Ship p1 tomorrow.')).toMatchObject({ title: 'Ship.', priority: 'high', dueDate: addDays(1) });
    expect(parseQuickTask('Ship p2 tomorrow #work!')).toMatchObject({ title: 'Ship!', priority: 'medium', tags: ['work'] });
    expect(parseQuickTask('Ship p1 tomorrow !low')).toMatchObject({ title: 'Ship', priority: 'low', dueDate: addDays(1) });
    expect(parseQuickTask('Ship !low p1 tomorrow')).toMatchObject({ title: 'Ship', priority: 'high', dueDate: addDays(1) });
    expect(parseQuickTask('Ship p1 tomorrow p2')).toMatchObject({ title: 'Ship', priority: 'medium', dueDate: addDays(1) });
    expect(parseQuickTask('Call Bob p1 !high.')).toMatchObject({ title: 'Call Bob !high.', priority: 'high' });
    expect(parseQuickTask('Fix login p2 !urgent!')).toMatchObject({ title: 'Fix login !urgent!', priority: 'medium' });
    expect(parseQuickTask('Read p2 !low p1 tomorrow')).toMatchObject({ title: 'Read', priority: 'high', dueDate: addDays(1) });
    expect(parseQuickTask('Review p3 of the contract !low p1 tomorrow')).toMatchObject({ title: 'Review p3 of the contract', priority: 'high' });
  });

  it('does not treat an unknown !word as a priority', () => {
    const r = parseQuickTask('Read !chapter');
    expect(r.priority).toBeNull();
    expect(r.title).toBe('Read !chapter');
  });

  it('parses relative dates', () => {
    expect(parseQuickTask('Submit today').dueDate).toBe(addDays(0));
    expect(parseQuickTask('Submit tonight').dueDate).toBe(addDays(0));
    expect(parseQuickTask('Submit tomorrow').dueDate).toBe(addDays(1));
    expect(parseQuickTask('Submit tmr').dueDate).toBe(addDays(1));
    expect(parseQuickTask('Submit in 3 days').dueDate).toBe(addDays(3));
    expect(parseQuickTask('Submit in 2 weeks').dueDate).toBe(addDays(14));
  });

  it('parses an absolute ISO date exactly', () => {
    const r = parseQuickTask('Launch 2030-08-05');
    expect(r.dueDate).toBe('2030-08-05');
    expect(r.title).toBe('Launch');
  });

  it('parses month-name and M/D dates (month-day match)', () => {
    expect(parseQuickTask('Dentist Aug 5').dueDate).toMatch(/-08-05$/);
    expect(parseQuickTask('Trip 12/25').dueDate).toMatch(/-12-25$/);
  });

  it('leaves days that do not exist in the title instead of rolling them over', () => {
    expect(parseQuickTask('Pay 2/30')).toMatchObject({ dueDate: null, title: 'Pay 2/30' });
    expect(parseQuickTask('Party 25/12').dueDate).toBeNull();
    expect(parseQuickTask('Ship 2030-02-30').dueDate).toBeNull();
    expect(parseQuickTask('Call feb 31').dueDate).toBeNull();
  });

  it('moves a yearless M/D that has passed to next year, like a month name', () => {
    const past = todayStart();
    past.setDate(past.getDate() - 3);
    const r = parseQuickTask(`Renew ${past.getMonth() + 1}/${past.getDate()}`);
    expect(r.dueDate).toBe(`${past.getFullYear() + 1}-${pad(past.getMonth() + 1)}-${pad(past.getDate())}`);
  });

  it('parses a combined quick-add string', () => {
    const r = parseQuickTask('Email Sam tomorrow !high #work');
    expect(r.title).toBe('Email Sam');
    expect(r.dueDate).toBe(addDays(1));
    expect(r.priority).toBe('high');
    expect(r.tags).toEqual(['work']);
  });

  it('never returns an empty title (falls back to original text)', () => {
    const r = parseQuickTask('tomorrow');
    expect(r.title.length).toBeGreaterThan(0);
  });
});

describe('parseQuickTask: times of day', () => {
  const at = (h, m = 0) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 8, 29, h, m));
  };

  afterEach(() => vi.useRealTimers());

  it('gives a time still ahead today the day of today, and keeps it in the title', () => {
    at(10);
    expect(parseQuickTask('Call the dentist at 3pm')).toEqual({
      title: 'Call the dentist at 3pm', dueDate: '2026-09-29', priority: null, tags: [],
    });
    expect(parseQuickTask('Standup 15:30').dueDate).toBe('2026-09-29');
    expect(parseQuickTask('Pick up at 11:45 am').dueDate).toBe('2026-09-29');
  });

  it('moves a time that has passed to tomorrow', () => {
    at(16);
    expect(parseQuickTask('Call the dentist at 3pm').dueDate).toBe('2026-09-30');
    expect(parseQuickTask('Standup 15:30').dueDate).toBe('2026-09-30');
    expect(parseQuickTask('Call at 4pm').dueDate).toBe('2026-09-30');
  });

  it('reads noon and midnight on the 12-hour clock', () => {
    at(11, 30);
    expect(parseQuickTask('Lunch 12pm').dueDate).toBe('2026-09-29');
    expect(parseQuickTask('Backup 12am').dueDate).toBe('2026-09-30');
  });

  it('lets a date win and leaves its time in the title', () => {
    at(10);
    const r = parseQuickTask('Gym tomorrow at 9');
    expect(r.dueDate).toBe('2026-09-30');
    expect(r.title).toBe('Gym at 9');
    expect(parseQuickTask('Review fri 15:30').title).toBe('Review 15:30');
  });

  it('picks no day for an hour without am, pm or minutes, or for a time that does not exist', () => {
    at(10);
    expect(parseQuickTask('Meet at 9').dueDate).toBeNull();
    expect(parseQuickTask('Score 25:10').dueDate).toBeNull();
    expect(parseQuickTask('Call at 13pm').dueDate).toBeNull();
    expect(parseQuickTask('Chapter 3:5').dueDate).toBeNull();
  });
});

describe('parseQuickTask: words that lead into the date', () => {
  it('takes "by", "on", "due" and "until" away with the date they introduce', () => {
    expect(parseQuickTask('Submit report by tomorrow').title).toBe('Submit report');
    expect(parseQuickTask('Do thing on 2031-10-05')).toMatchObject({ title: 'Do thing', dueDate: '2031-10-05' });
    expect(parseQuickTask('Report due tomorrow').title).toBe('Report');
    expect(parseQuickTask('Hold the room until tomorrow').title).toBe('Hold the room');
  });

  it('leaves those words alone when no date follows them', () => {
    expect(parseQuickTask('Pay rent on the 1st').title).toBe('Pay rent on the 1st');
    expect(parseQuickTask('Stand by me').title).toBe('Stand by me');
  });
});

describe('parseQuickTask: day before month', () => {
  it('reads "5 oct" and "5th October" like "oct 5"', () => {
    const year = new Date().getFullYear();
    const expected = parseQuickTask('Dentist oct 5').dueDate;
    expect(parseQuickTask('Dentist 5 oct')).toMatchObject({ title: 'Dentist', dueDate: expected });
    expect(parseQuickTask('Dentist 5th October').dueDate).toBe(expected);
    expect(expected.startsWith(String(year)) || expected.startsWith(String(year + 1))).toBe(true);
  });

  it('refuses a day the month does not have', () => {
    expect(parseQuickTask('Party 31 feb').dueDate).toBeNull();
  });
});

describe('parseQuickTask: month names', () => {
  it('reads only real month names, never a word that starts like one', () => {
    expect(parseQuickTask('Buy 2 mars bars')).toMatchObject({ title: 'Buy 2 mars bars', dueDate: null });
    expect(parseQuickTask('Mayday 5 drill').dueDate).toBeNull();
    expect(parseQuickTask('Trip sept 3').dueDate).not.toBeNull();
    expect(parseQuickTask('Trip september 3rd').dueDate).toBe(parseQuickTask('Trip sep 3').dueDate);
  });
});

describe('parseQuickTask: a typed year', () => {
  it('reads the year after a month name, with or without a comma', () => {
    expect(parseQuickTask('renew passport dec 5 2027')).toMatchObject({ title: 'renew passport', dueDate: '2027-12-05' });
    expect(parseQuickTask('Trip 5 oct 2027')).toMatchObject({ title: 'Trip', dueDate: '2027-10-05' });
    expect(parseQuickTask('Trip october 5, 2027')).toMatchObject({ title: 'Trip', dueDate: '2027-10-05' });
    expect(parseQuickTask('Pay jan 15, 2027')).toMatchObject({ title: 'Pay', dueDate: '2027-01-15' });
    expect(parseQuickTask('Trip 5th october, 2027').dueDate).toBe('2027-10-05');
  });

  it('refuses a day that year does not have', () => {
    expect(parseQuickTask('Party feb 29 2027').dueDate).toBeNull();
    expect(parseQuickTask('Party feb 29 2028').dueDate).toBe('2028-02-29');
  });

  it('reads a slash date with a two- or four-digit year', () => {
    expect(parseQuickTask('Trip 1/2/27')).toMatchObject({ title: 'Trip', dueDate: '2027-01-02' });
    expect(parseQuickTask('Trip 1/2/2027')).toMatchObject({ title: 'Trip', dueDate: '2027-01-02' });
  });

  it('keeps a slash date with a three-digit year as text', () => {
    expect(parseQuickTask('Trip 1/2/202')).toMatchObject({ title: 'Trip 1/2/202', dueDate: null });
  });

  it('saves every typed year as a YYYY-MM-DD due date or not at all', () => {
    const years = ['5', '27', '202', '2027', '0999', '20271'];
    const typed = years.flatMap((y) => [`Trip 1/2/${y}`, `Trip ${y.padStart(4, '0')}-01-02`, `Trip jan 2 ${y}`, `Trip 2 jan ${y}`]);
    for (const text of typed) {
      const { dueDate } = parseQuickTask(text);
      if (dueDate !== null) expect(dueDate, text).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
    expect(parseQuickTask('Trip 0999-01-02').dueDate).toBe('0999-01-02');
  });
});

describe('parseQuickTask: short words that look like dates', () => {
  it('leaves a short weekday inside a sentence alone', () => {
    expect(parseQuickTask('buy sun cream')).toMatchObject({ title: 'buy sun cream', dueDate: null });
    expect(parseQuickTask('sat exam results')).toMatchObject({ title: 'sat exam results', dueDate: null });
    expect(parseQuickTask('get wed in june')).toMatchObject({ title: 'get wed in june', dueDate: null });
  });

  it('leaves sun alone at the end, unless a date word leads it, and reads the other short weekdays there', () => {
    // Wednesday 30 December 2026.
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 30, 10, 0));
    try {
      expect(parseQuickTask('Sit in the sun')).toMatchObject({ title: 'Sit in the sun', dueDate: null });
      expect(parseQuickTask('Brunch sat')).toMatchObject({ title: 'Brunch', dueDate: '2027-01-02' });
      expect(parseQuickTask('Haircut wed')).toMatchObject({ title: 'Haircut' });
      expect(parseQuickTask('Haircut wed').dueDate).not.toBeNull();
      expect(parseQuickTask('Study for the SAT')).toMatchObject({ title: 'Study for the SAT', dueDate: null });
      expect(parseQuickTask('Take the SAT 9am')).toMatchObject({ title: 'Take the SAT 9am', dueDate: null });
      expect(parseQuickTask('Sit in the sun on sat')).toMatchObject({ title: 'Sit in the sun', dueDate: '2027-01-02' });
      expect(parseQuickTask('Picnic this sun')).toMatchObject({ title: 'Picnic', dueDate: '2027-01-03' });
      expect(parseQuickTask('Review thu')).toMatchObject({ title: 'Review', dueDate: '2026-12-31' });
      expect(parseQuickTask('Party sat 3pm')).toMatchObject({ title: 'Party 3pm', dueDate: '2027-01-02' });
      expect(parseQuickTask('Call at 3pm sat')).toMatchObject({ title: 'Call at 3pm', dueDate: '2027-01-02' });
      expect(parseQuickTask('Sit in the sun 3pm')).toMatchObject({ title: 'Sit in the sun 3pm', dueDate: null });
    } finally {
      vi.useRealTimers();
    }
  });

  it('still reads a short weekday after a date word or at the end', () => {
    const fri = parseQuickTask('Review friday').dueDate;
    expect(parseQuickTask('Review on fri')).toMatchObject({ title: 'Review', dueDate: fri });
    expect(parseQuickTask('Review by fri !high')).toMatchObject({ title: 'Review', dueDate: fri });
    expect(parseQuickTask('Review this fri')).toMatchObject({ title: 'Review', dueDate: fri });
    expect(parseQuickTask('Review fri #work')).toMatchObject({ title: 'Review', dueDate: fri });
    expect(parseQuickTask('Review friday with sam')).toMatchObject({ title: 'Review with sam', dueDate: fri });
  });

  it('never reads an amount as a day of the month', () => {
    expect(parseQuickTask('buy 1/2 kg flour')).toMatchObject({ title: 'buy 1/2 kg flour', dueDate: null });
    expect(parseQuickTask('add 3/4 cup sugar').dueDate).toBeNull();
    expect(parseQuickTask('Trip 12/25').dueDate).toMatch(/-12-25$/);
  });
});

describe('parseQuickTask: 29 February without a year', () => {
  const on = (year, monthIndex, day) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(year, monthIndex, day, 10));
  };

  afterEach(() => vi.useRealTimers());

  it('waits for the next leap year', () => {
    on(2026, 9, 30);
    for (const text of ['Party feb 29', 'Party 29 feb', 'Party 2/29']) {
      expect(parseQuickTask(text)).toMatchObject({ title: 'Party', dueDate: '2028-02-29' });
    }
    on(2028, 2, 1);
    expect(parseQuickTask('Party feb 29')).toMatchObject({ title: 'Party', dueDate: '2032-02-29' });
  });

  it('still takes a typed year as it stands and refuses a day no month has', () => {
    on(2026, 9, 30);
    expect(parseQuickTask('Party feb 29 2027').dueDate).toBeNull();
    expect(parseQuickTask('Party feb 30').dueDate).toBeNull();
    expect(parseQuickTask('Party 2/30').dueDate).toBeNull();
  });
});

describe('parseQuickTask on a known day', () => {
  // Friday 21 August 2026, mid-morning.
  const on = (text) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 7, 21, 10, 0));
    try {
      return parseQuickTask(text);
    } finally {
      vi.useRealTimers();
    }
  };

  it('reads the weekday of today as the same day next week', () => {
    expect(on('Gym friday').dueDate).toBe('2026-08-28');
  });

  it('reads the month and day of today as today', () => {
    expect(on('Pay rent aug 21').dueDate).toBe('2026-08-21');
  });

  it('reads next week as seven days on', () => {
    expect(on('Plan next week').dueDate).toBe('2026-08-28');
  });

  it('keeps the first date it finds and leaves a later one in the title', () => {
    expect(on('Prep monday slides tomorrow')).toMatchObject({ dueDate: '2026-08-24', title: 'Prep slides tomorrow' });
  });

  it('takes no day from an hour of 0 with am or pm', () => {
    expect(on('Call 0pm').dueDate).toBeNull();
  });
});

describe('parseQuickTask: tags in scripts with vowel signs', () => {
  it('keeps the whole tag, marks included', () => {
    expect(parseQuickTask('दूध लाना #काम')).toEqual({ title: 'दूध लाना', dueDate: null, priority: null, tags: ['काम'] });
    expect(parseQuickTask('Book table #cafe\u0301')).toMatchObject({ title: 'Book table', tags: ['cafe\u0301'] });
  });
});

describe('parseQuickTask: an amount after a month name', () => {
  // Friday 21 August 2026, mid-morning.
  const on = (text) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 7, 21, 10, 0));
    try {
      return parseQuickTask(text);
    } finally {
      vi.useRealTimers();
    }
  };

  it('never reads the amount as the day', () => {
    expect(on('march 3 km')).toMatchObject({ title: 'march 3 km', dueDate: null });
    expect(on('pack 31 nov 2 kg')).toMatchObject({ title: 'pack 31 nov 2 kg', dueDate: null });
    expect(on('Run aug 10 km #sport')).toMatchObject({ title: 'Run aug 10 km', dueDate: null, tags: ['sport'] });
  });

  it('still reads a month name with its day', () => {
    expect(on('Run 10 km aug 30')).toMatchObject({ title: 'Run 10 km', dueDate: '2026-08-30' });
    expect(on('Dentist march 3')).toMatchObject({ title: 'Dentist', dueDate: '2027-03-03' });
    expect(on('Buy 5 oct 2 kg apples')).toMatchObject({ title: 'Buy 2 kg apples', dueDate: '2026-10-05' });
    expect(on('Book flight dec 20 x 2')).toMatchObject({ title: 'Book flight x 2', dueDate: '2026-12-20' });
  });
});

describe('parseQuickTask: a date next to punctuation', () => {
  // Friday 21 August 2026, mid-morning.
  const on = (text) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 7, 21, 10, 0));
    try {
      return parseQuickTask(text);
    } finally {
      vi.useRealTimers();
    }
  };

  it('reads a date before a comma, colon or mark and keeps the mark', () => {
    expect(on('call Eva tomorrow, then rest')).toMatchObject({ title: 'call Eva, then rest', dueDate: '2026-08-22' });
    expect(on('Friday: call')).toMatchObject({ title: 'call', dueDate: '2026-08-28' });
    expect(on('call on friday!')).toMatchObject({ title: 'call!', dueDate: '2026-08-28' });
    expect(on('Pay rent aug 25.')).toMatchObject({ title: 'Pay rent.', dueDate: '2026-08-25' });
    expect(on('Dentist may 5.')).toMatchObject({ title: 'Dentist.', dueDate: '2027-05-05' });
  });

  it('reads a date in brackets and takes the empty brackets away', () => {
    expect(on('dentist (tomorrow)')).toMatchObject({ title: 'dentist', dueDate: '2026-08-22' });
    expect(on('dentist (in 3 days) #health')).toMatchObject({ title: 'dentist', dueDate: '2026-08-24', tags: ['health'] });
    expect(on('Call the office (2026-09-01) about the key')).toMatchObject({ title: 'Call the office about the key', dueDate: '2026-09-01' });
    expect(on('Water the plants (on Tuesday)')).toMatchObject({ title: 'Water the plants', dueDate: '2026-08-25' });
    expect(on('Call Eva (by 2026-12-19), then rest')).toMatchObject({ title: 'Call Eva, then rest', dueDate: '2026-12-19' });
  });

  it('leaves counters, clock readings, half brackets and a sentence end as they were', () => {
    expect(on('Write report (1/2) tomorrow')).toMatchObject({ title: 'Write report (1/2)', dueDate: '2026-08-22' });
    expect(on('Fill tank 3/4.')).toMatchObject({ title: 'Fill tank 3/4.', dueDate: null });
    expect(on('Watch the film (3:20)')).toMatchObject({ title: 'Watch the film (3:20)', dueDate: null });
    expect(on('Read John 3:16, then pray').dueDate).toBeNull();
    expect(on('Pack hat, enjoy the sun.')).toMatchObject({ title: 'Pack hat, enjoy the sun.', dueDate: null });
    expect(on('Call mom (tomorrow, 3pm)')).toMatchObject({ title: 'Call mom (tomorrow, 3pm)', dueDate: null });
    expect(on('Dinner (friday or saturday)')).toMatchObject({ title: 'Dinner (friday or saturday)', dueDate: null });
    expect(on('call tomorrow)').title).toBe('call tomorrow)');
  });

  it('reads the date after a half bracket it passed over', () => {
    expect(on('Dinner (friday or saturday) on monday')).toMatchObject({ title: 'Dinner (friday or saturday)', dueDate: '2026-08-24' });
    expect(on('Trip (aug 25 to aug 29) book by sep 1')).toMatchObject({ title: 'Trip (aug 25 to aug 29) book', dueDate: '2026-09-01' });
    expect(on('Dinner (friday or saturday)')).toMatchObject({ title: 'Dinner (friday or saturday)', dueDate: null });
  });

  it('still leaves a date word inside a longer word alone', () => {
    expect(on('fix today.js')).toMatchObject({ title: 'fix today.js', dueDate: null });
    expect(on("tomorrow's plan")).toMatchObject({ title: "tomorrow's plan", dueDate: null });
    expect(on('pay 1.2.2026')).toMatchObject({ title: 'pay 1.2.2026', dueDate: null });
  });

  it('still reads an amount before a mark as an amount', () => {
    expect(on('buy 1/2 kg, eggs')).toMatchObject({ title: 'buy 1/2 kg, eggs', dueDate: null });
    expect(on('Run march 3 km.')).toMatchObject({ title: 'Run march 3 km.', dueDate: null });
  });
});

describe('parseQuickTask: a fraction of something', () => {
  it('keeps "3/4 inch" as an amount', () => {
    expect(parseQuickTask('cut 3/4 inch board')).toMatchObject({ title: 'cut 3/4 inch board', dueDate: null });
    expect(parseQuickTask('cut 1/2 inches off')).toMatchObject({ title: 'cut 1/2 inches off', dueDate: null });
    expect(parseQuickTask('Renew lease 6/1 of next year').dueDate).toMatch(/-06-01$/);
    expect(parseQuickTask('Party 12/25 in Rome').dueDate).toMatch(/-12-25$/);
  });
});

describe('parseQuickTask: a number that counts the word after it', () => {
  // Wednesday 30 December 2026, mid-morning.
  const on = (text) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 30, 10, 0));
    try {
      return parseQuickTask(text);
    } finally {
      vi.useRealTimers();
    }
  };

  it('keeps a fraction, a version or a head count in the title and takes no date from it', () => {
    expect(on('Buy 1/2 price shoes')).toMatchObject({ title: 'Buy 1/2 price shoes', dueDate: null });
    expect(on('Version 2/10 release notes')).toMatchObject({ title: 'Version 2/10 release notes', dueDate: null });
    expect(on('Book flights for May 2 people')).toMatchObject({ title: 'Book flights for May 2 people', dueDate: null });
    expect(on('Order 3/4 pizza and 1/2 cake')).toMatchObject({ title: 'Order 3/4 pizza and 1/2 cake', dueDate: null });
    expect(on('Buy 3/4 éclairs')).toMatchObject({ title: 'Buy 3/4 éclairs', dueDate: null });
  });

  it('still reads the date before a word that starts a new part of the sentence', () => {
    expect(on('Party 12/25 in Rome')).toMatchObject({ title: 'Party in Rome', dueDate: '2027-12-25' });
    expect(on('Renew lease 6/1 of next year')).toMatchObject({ title: 'Renew lease of next year', dueDate: '2027-06-01' });
    expect(on('Dentist may 2 at 3pm')).toMatchObject({ title: 'Dentist at 3pm', dueDate: '2027-05-02' });
    expect(on('Dentist 5/2 3pm')).toMatchObject({ title: 'Dentist 3pm', dueDate: '2027-05-02' });
    expect(on('Call May 2nd people')).toMatchObject({ title: 'Call people', dueDate: '2027-05-02' });
    expect(on('Buy 1/2 price shoes friday')).toMatchObject({ title: 'Buy 1/2 price shoes', dueDate: '2027-01-01' });
  });

  it('never lets a later word or a time give another day to a date it kept in the title', () => {
    expect(on('Dinner Jan 8 Friday')).toMatchObject({ title: 'Dinner Friday', dueDate: '2027-01-08' });
    expect(on('Flight 1/8 tomorrow')).toMatchObject({ title: 'Flight tomorrow', dueDate: '2027-01-08' });
    expect(on('Party aug 5 next week')).toMatchObject({ title: 'Party next week', dueDate: '2027-08-05' });
    expect(on('12/25 email Sam at 3pm')).toMatchObject({ title: 'email Sam at 3pm', dueDate: '2027-12-25' });
    expect(on('1/8 email Sam at 3pm')).toMatchObject({ title: '1/8 email Sam at 3pm', dueDate: null });
    expect(on('Dinner jan 8 fri')).toMatchObject({ title: 'Dinner fri', dueDate: '2027-01-08' });
    expect(on('Flight 1/8 fri')).toMatchObject({ title: 'Flight fri', dueDate: '2027-01-08' });
    expect(on('Dinner 1/9 sat')).toMatchObject({ title: 'Dinner sat', dueDate: '2027-01-09' });
    expect(on('Dinner 1/6 wed 7pm')).toMatchObject({ title: 'Dinner wed 7pm', dueDate: '2027-01-06' });
    expect(on('Trip may 8 sat')).toMatchObject({ title: 'Trip sat', dueDate: '2027-05-08' });
    expect(on('Friday 1/8 dinner')).toMatchObject({ title: 'Friday dinner', dueDate: '2027-01-08' });
  });

  it('reads a date with a plain word after it when it cannot be an amount', () => {
    expect(on('Aug 5 dentist')).toMatchObject({ title: 'dentist', dueDate: '2027-08-05' });
    expect(on('Dentist jan 8 morning')).toMatchObject({ title: 'Dentist morning', dueDate: '2027-01-08' });
    expect(on('Pay 12/30 rent')).toMatchObject({ title: 'Pay rent', dueDate: '2026-12-30' });
    expect(on('Run aug 5 km')).toMatchObject({ title: 'Run aug 5 km', dueDate: null });
    expect(on('Buy 1/2 sun cream')).toMatchObject({ title: 'Buy 1/2 sun cream', dueDate: null });
  });

  it('reads a date before a sign or an emoji, which is not a word', () => {
    expect(on('Party 12/25 \u{1F389}')).toMatchObject({ title: 'Party \u{1F389}', dueDate: '2027-12-25' });
    expect(on('Birthday aug 5 \u{1F382}')).toMatchObject({ title: 'Birthday \u{1F382}', dueDate: '2027-08-05' });
    expect(on('Call 12/25 \u2014 urgent')).toMatchObject({ title: 'Call \u2014 urgent', dueDate: '2027-12-25' });
    expect(on('Book flight dec 20 \u00d7 2')).toMatchObject({ title: 'Book flight \u00d7 2', dueDate: '2027-12-20' });
  });
});

describe('parseQuickTask: a date word inside a longer phrase', () => {
  // Wednesday 30 December 2026, mid-morning.
  const on = (text) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 30, 10, 0));
    try {
      return parseQuickTask(text);
    } finally {
      vi.useRealTimers();
    }
  };

  it('never saves the day after tomorrow as tomorrow', () => {
    expect(on('Lunch the day after tomorrow')).toMatchObject({ title: 'Lunch the day after tomorrow', dueDate: null });
    expect(on('Call the day before friday')).toMatchObject({ title: 'Call the day before friday', dueDate: null });
    expect(on('Pay after 12/25')).toMatchObject({ title: 'Pay after 12/25', dueDate: null });
    expect(on('Lunch the day after tomorrow, book on friday')).toMatchObject({ title: 'Lunch the day after tomorrow, book', dueDate: '2027-01-01' });
    expect(on('Lunch the day after tomorrow at 3pm')).toMatchObject({ title: 'Lunch the day after tomorrow at 3pm', dueDate: null });
  });

  it('leaves a span or a choice of days whole and takes no date from it', () => {
    expect(on('Move from monday to friday')).toMatchObject({ title: 'Move from monday to friday', dueDate: null });
    expect(on('Monday or Tuesday call')).toMatchObject({ title: 'Monday or Tuesday call', dueDate: null });
    expect(on('Meet 5 to 6 march')).toMatchObject({ title: 'Meet 5 to 6 march', dueDate: null });
    expect(on('Party 12/25 or 12/26')).toMatchObject({ title: 'Party 12/25 or 12/26', dueDate: null });
    expect(on('Gym monday, wednesday and friday')).toMatchObject({ title: 'Gym monday, wednesday and friday', dueDate: null });
    expect(on('Move from monday to friday at 3pm')).toMatchObject({ title: 'Move from monday to friday at 3pm', dueDate: null });
    expect(on('Call mom and dad tomorrow')).toMatchObject({ title: 'Call mom and dad', dueDate: '2026-12-31' });
    expect(on('Monday or Tuesday call, book on friday')).toMatchObject({ title: 'Monday or Tuesday call, book', dueDate: '2027-01-01' });
  });

  it('still reads a date that a joining word follows when no second date comes after it', () => {
    expect(on('Gym tomorrow - 45 min')).toMatchObject({ title: 'Gym - 45 min', dueDate: '2026-12-31' });
    expect(on('Work late tomorrow until 9pm')).toMatchObject({ title: 'Work late until 9pm', dueDate: '2026-12-31' });
    expect(on('Send report tomorrow to 3 clients')).toMatchObject({ title: 'Send report to 3 clients', dueDate: '2026-12-31' });
    expect(on('Send slides tomorrow to Jan')).toMatchObject({ title: 'Send slides to Jan', dueDate: '2026-12-31' });
    expect(on('Review chapter 3 - friday')).toMatchObject({ title: 'Review chapter 3 -', dueDate: '2027-01-01' });
    expect(on('Email Sam tomorrow, next steps')).toMatchObject({ title: 'Email Sam, next steps', dueDate: '2026-12-31' });
    expect(on('Call Bob tomorrow, may need docs')).toMatchObject({ title: 'Call Bob, may need docs', dueDate: '2026-12-31' });
    expect(on('Trip aug 25 to aug 29')).toMatchObject({ title: 'Trip aug 25 to aug 29', dueDate: null });
    expect(on('Pay rent aug 25 and 26')).toMatchObject({ title: 'Pay rent aug 25 and 26', dueDate: null });
  });

  it('does not take a time, an amount or a numbered label beside a date for the other end of a span', () => {
    expect(on('Work late 12/31 until 9pm')).toMatchObject({ title: 'Work late until 9pm', dueDate: '2026-12-31' });
    expect(on('Race aug 5 - 10k')).toMatchObject({ title: 'Race - 10k', dueDate: '2027-08-05' });
    expect(on('Sale 11/27 - 50% off')).toMatchObject({ title: 'Sale - 50% off', dueDate: '2027-11-27' });
    expect(on('Sprint 3 - 12/25')).toMatchObject({ title: 'Sprint 3 -', dueDate: '2027-12-25' });
    expect(on('Chapter 3 - 5 aug')).toMatchObject({ title: 'Chapter 3 -', dueDate: '2027-08-05' });
    expect(on('Meet 5 to 6 march')).toMatchObject({ title: 'Meet 5 to 6 march', dueDate: null });
  });

  it('does not take a word that only starts like a day for the other end of a span', () => {
    expect(on("Send report tomorrow, today's data")).toMatchObject({ title: "Send report, today's data", dueDate: '2026-12-31' });
    expect(on("Review tomorrow and today's notes")).toMatchObject({ title: "Review and today's notes", dueDate: '2026-12-31' });
    expect(on('Pack friday, sun cream')).toMatchObject({ title: 'Pack, sun cream', dueDate: '2027-01-01' });
    expect(on('Gym tomorrow and sat nav fix')).toMatchObject({ title: 'Gym and sat nav fix', dueDate: '2026-12-31' });
    expect(on('Gym monday or sat')).toMatchObject({ title: 'Gym monday or sat', dueDate: null });
  });

  it('reads a long pasted line in good time', () => {
    const started = Date.now();
    parseQuickTask('monday or tuesday '.repeat(4000));
    expect(Date.now() - started).toBeLessThan(2000);
  });

  it('reads a long run of tags or priorities in good time', () => {
    for (const run of ['p1 '.repeat(50000), `${'p1 '.repeat(50000)}x`, '#a '.repeat(50000), '!high '.repeat(25000)]) {
      const started = Date.now();
      parseQuickTask(run);
      expect(Date.now() - started, run.slice(0, 10)).toBeLessThan(3000);
    }
  });

  it('leaves a repeat whole and takes no date from it', () => {
    expect(on('Gym every monday')).toMatchObject({ title: 'Gym every monday', dueDate: null });
    expect(on('Water plants every other friday')).toMatchObject({ title: 'Water plants every other friday', dueDate: null });
    expect(on('Pay rent each 1/5 at 9am')).toMatchObject({ title: 'Pay rent each 1/5 at 9am', dueDate: null });
    expect(on('Gym monday and every friday')).toMatchObject({ title: 'Gym monday and every friday', dueDate: null });
    expect(on('Gym every monday, start tomorrow')).toMatchObject({ title: 'Gym every monday, start', dueDate: '2026-12-31' });
  });
});

describe('parseQuickTask: the marks around what was taken out', () => {
  // Wednesday 30 December 2026, mid-morning.
  const on = (text) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 30, 10, 0));
    try {
      return parseQuickTask(text);
    } finally {
      vi.useRealTimers();
    }
  };

  it('takes the comma that only set off a date, tag or priority with it', () => {
    expect(on('Buy milk, tomorrow.')).toMatchObject({ title: 'Buy milk.', dueDate: '2026-12-31' });
    expect(on('Call Bob #work, today')).toMatchObject({ title: 'Call Bob', dueDate: '2026-12-30', tags: ['work'] });
    expect(on('Fix bug, p1')).toMatchObject({ title: 'Fix bug', priority: 'high' });
    expect(on('Call Bob #work.')).toMatchObject({ title: 'Call Bob.', tags: ['work'] });
    expect(on('#work, call Bob')).toMatchObject({ title: 'call Bob', tags: ['work'] });
    expect(on('Call Bob #work, then rest')).toMatchObject({ title: 'Call Bob, then rest', tags: ['work'] });
    expect(on('Buy milk, tomorrow, then rest')).toMatchObject({ title: 'Buy milk, then rest', dueDate: '2026-12-31' });
  });

  it('tidies the marks after several tags at the start, and keeps a typed U+FDD0', () => {
    expect(on('#work: #home: Call Bob')).toMatchObject({ title: 'Call Bob', tags: ['work', 'home'] });
    expect(on('#work. #home; Buy milk')).toMatchObject({ title: 'Buy milk', tags: ['work', 'home'] });
    expect(on('Fix A\ufdd0B #x')).toMatchObject({ title: 'Fix A\ufdd0B', tags: ['x'] });
    expect(on('Note ,\ufdd0. #x')).toMatchObject({ title: 'Note ,\ufdd0.', tags: ['x'] });
  });

  it('tidies the marks in good time when a comma stands before a long run of tags', () => {
    const started = Date.now();
    parseQuickTask(`Note,${' #a'.repeat(32000)} then`);
    expect(Date.now() - started).toBeLessThan(1000);
  });

  it('leaves commas between words as they are', () => {
    expect(on('Buy milk, eggs, bread tomorrow')).toMatchObject({ title: 'Buy milk, eggs, bread', dueDate: '2026-12-31' });
    expect(on('Buy milk, eggs, tomorrow')).toMatchObject({ title: 'Buy milk, eggs', dueDate: '2026-12-31' });
    expect(on('Well, call Bob tomorrow')).toMatchObject({ title: 'Well, call Bob', dueDate: '2026-12-31' });
  });
});
