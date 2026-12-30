// Local "smart" quick-add: parse natural language out of a task title.
// No network and no AI service, just deterministic parsing of the patterns
// people actually type. Returns the cleaned title plus any detected
// due date (YYYY-MM-DD), priority, and #tags.
//
// A task has a due day, not a due time: the editor, the reminders and the
// views all work in days. So a time of day ("at 3pm", "15:30") only picks
// the day when nothing else did, and stays in the title for the person.

const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const WEEKDAY_ALIASES = { sun: 0, mon: 1, tue: 2, tues: 2, wed: 3, thu: 4, thur: 4, thurs: 4, fri: 5, sat: 6 };
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
// A month as it is written, whole or cut short, and never a word that merely
// starts like one: "mars bars" is not March.
const MONTH_WORD =
  '(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)';
// An optional four-digit year after a month and day: "dec 5 2027", "dec 5, 2027".
const YEAR = '(?:,?\\s+(\\d{4}))?';
const SHORT_DAY = `(?:${Object.keys(WEEKDAY_ALIASES).join('|')})`;
// A clock time as timeOfDay reads it: "3pm", "at 3:30 pm", "15:30".
const TIME = '(?:at\\s+)?(?:\\d{1,2}(?::[0-5]\\d)?\\s*(?:am|pm)|\\d{1,2}:[0-5]\\d)';
// Units that follow an amount like "1/2".
const UNIT = '(?:kg|g|l|ml|cups?|tsp|tbsp|lb|oz|m|km|cm|mm|inch|inches|ft|h|min|x)';
// Words that may follow a date and start a new part of the sentence: "12/25 in Rome", "jan 8 friday".
const JOIN = `(?:in|at|on|of|for|to|with|and|or|then|from|by|before|after|until|till|about|around|via|when|while|if|but|so|next|${WEEKDAYS.join('|')}|mon|tues?|wed|thu(?:rs?)?|fri|sat|today|tonight|tomorrow|tmrw|tmr)`;
// A number with any other word after it counts that word: "1/2 kg", "1/2 price shoes", "may 2 people".
// Letters only, Latin, Greek and Cyrillic: a sign or an emoji after the number is no word.
const countsWord = (free = JOIN) => `\\s+(?!(?:${free})(?![a-z]))[a-z\\u00c0-\\u00d6\\u00d8-\\u00f6\\u00f8-\\u024f\\u0370-\\u03ff\\u0400-\\u04ff]`;
// A word that can start a date, and the words that join two of them into a span or a choice.
const DAY_NAME = `(?:${WEEKDAYS.join('|')}|${SHORT_DAY}|today|tonight|tomorrow|tmrw|tmr)(?![a-z])`;
// A date that starts here: "friday", "next week", "aug 29", "6 march", "12/26"; not "today's" or "sat nav".
const DAY_AHEAD = `(?:(?:${WEEKDAYS.join('|')}|today|tonight|tomorrow|tmrw|tmr)(?![a-z'\u2019])|${SHORT_DAY}(?![a-z'\u2019])(?!\\s+[a-z]))`;
const DATE_AHEAD = `(?:(?:next\\s+)?${DAY_AHEAD}|next\\s+week(?![a-z])|${MONTH_WORD}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?(?![\\d/:a-z])|\\d{1,2}(?:st|nd|rd|th)?\\s+${MONTH_WORD}(?![a-z])|\\d{1,2}\\/\\d{1,2}(?![\\d/:])|\\d{4}-\\d{2}-\\d{2})`;
// A date that ends here: "monday", "next week", "aug 25", "6 march", "12/25".
const DATE_BEHIND = `(?:${DAY_NAME}|week(?![a-z])|${MONTH_WORD}(?![a-z])|${MONTH_WORD}\\.?\\s+\\d{1,2}(?:st|nd|rd|th)?|\\d{1,2}\\/\\d{1,2}(?:\\/\\d{2,4})?|\\d{4}-\\d{2}-\\d{2})`;
const SPAN = '(?:to|or|and|through|thru|till|until|-|\u2013)';
// A date may stand in brackets or before a mark: "(tomorrow)", "friday:".
const LEAD = '((?:^|\\s)[(\\[]?)';
const END = '(?=[)\\],.;:!?]*(?:\\s|$))';

const PRIORITY_MAP = {
  '!high': 'high', '!h': 'high', '!1': 'high', p1: 'high',
  '!medium': 'medium', '!med': 'medium', '!m': 'medium', '!2': 'medium', p2: 'medium',
  '!low': 'low', '!l': 'low', '!3': 'low', p3: 'low',
};

const pad = (n) => String(n).padStart(2, '0');
// A year before 1000 still gets four digits, so the key sorts with the others.
const toISODate = (date) => `${String(date.getFullYear()).padStart(4, '0')}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};

const addDays = (date, days) => {
  const d = new Date(date);
  d.setDate(d.getDate() + days);
  return d;
};

// Next occurrence of a weekday (today counts only when `allowToday`).
const nextWeekday = (targetDow, allowToday = false) => {
  const today = startOfToday();
  const diff = (targetDow - today.getDay() + 7) % 7;
  return addDays(today, diff === 0 && !allowToday ? 7 : diff);
};

const collapse = (text) => text.replace(/\s{2,}/g, ' ').trim();

// Noncharacters, kept for inside use: one the line does not hold marks where something was taken out.
const CUTS = Array.from({ length: 32 }, (_, i) => String.fromCharCode(0xfdd0 + i));

/**
 * Joins the text on both sides of each `cut`, all in one pass. A comma that only
 * set off what was taken goes with it ("milk, tomorrow." becomes "milk."), and a
 * mark after it closes up to the word before, or goes at the start of the line.
 */
const closeUp = (text, cut) => {
  const run = `[\\s${cut}]`;
  return text
    .replace(new RegExp(`,(?=(${run}*))\\1(?=[,.;:!?]|$)`, 'g'), (m) => (m.includes(cut) ? m.slice(m.lastIndexOf(cut) + 1) : m))
    .replace(new RegExp(`^(?:${run}*${cut}[,.;:!?]+)+`), '')
    .replace(new RegExp(`(?<!${run})${run}*${cut}(?=[)\\],.;:!?])`, 'g'), '')
    .replaceAll(cut, '');
};

/**
 * The date, or null when the day does not exist in that month: `new Date`
 * rolls 2/30 over to 2 March and 25/12 to a January two years on.
 */
const realDate = (year, monthIndex, day) => {
  const d = new Date(year, monthIndex, day);
  return d.getFullYear() === year && d.getMonth() === monthIndex && d.getDate() === day ? d : null;
};

/**
 * Minutes after midnight for the first time of day in `text` ("3pm",
 * "at 3:30 pm", "15:30"), or null. Only clock times count: an hour with
 * am/pm, or hours and minutes.
 */
const timeOfDay = (text) => {
  const twelve = text.match(/(^|\s)(?:at\s+)?(\d{1,2})(?::([0-5]\d))?\s*(am|pm)(?=\s|$)/i);
  if (twelve) {
    const hour = Number(twelve[2]);
    if (hour < 1 || hour > 12) return null;
    const pm = twelve[4].toLowerCase() === 'pm';
    return ((hour % 12) + (pm ? 12 : 0)) * 60 + Number(twelve[3] || 0);
  }
  const clock = text.match(/(^|\s)(?:at\s+)?([01]?\d|2[0-3]):([0-5]\d)(?=\s|$)/i);
  if (clock) return Number(clock[2]) * 60 + Number(clock[3]);
  return null;
};

/**
 * @param {string} input Raw task text the user typed.
 * @returns {{ title: string, dueDate: string|null, priority: string|null, tags: string[] }}
 */
export function parseQuickTask(input) {
  const result = { title: '', dueDate: null, priority: null, tags: [] };
  if (!input || typeof input !== 'string') {
    result.title = (input || '').trim();
    return result;
  }

  let text = ` ${input} `;
  const cut = CUTS.find((c) => !input.includes(c)) ?? CUTS[0];
  // Takes out every match `take` accepts, read first to last, and tidies the marks around them.
  const takeOut = (re, take) => {
    const cuts = new Set([...text.matchAll(re)].filter(take).map((m) => m.index));
    if (!cuts.size) return;
    text = closeUp(text.replace(re, (match, lead, ...rest) => (cuts.has(rest.find((a) => typeof a === 'number')) ? lead + cut : match)), cut);
  };

  // 1) Tags: #tag (letters, digits, dash, underscore)
  takeOut(/(^|\s)#([\p{L}\p{M}\d_-]+)/gu, (m) => {
    const clean = m[2].toLowerCase();
    if (!result.tags.includes(clean)) result.tags.push(clean);
    return true;
  });

  // 2) Priority: !high / !h / !1 (etc.) as a standalone token. p1 / p2 / p3 only
  // at the end, before at most a time and a closing mark, or as the first word: "p1 call Bob".
  // "read p1 of the contract" is about page 1.
  const lastWords = new RegExp(`^(?:\\s+(?:![a-z0-9]+|p[123]))*(?:\\s+${TIME})?[.!?]*\\s*$`, 'i');
  // Each p1 passed over the first time, marked once a later token is taken: the second time it
  // still goes, but leaves the priority alone, so "ship p1 tomorrow !low" stays low.
  const outranked = [];
  const takePriority = (again = false) => {
    let k = 0;
    // Whether only priority tokens, a time and closing marks follow each token, worked out from the last one back.
    let atEnd = null;
    const endsLine = (all) => {
      const ends = [];
      for (let i = all.length - 1; i >= 0; i -= 1) {
        const from = all[i].index + all[i][0].length;
        ends[i] = i === all.length - 1 ? lastWords.test(text.slice(from)) : !text.slice(from, all[i + 1].index).trim() && ends[i + 1];
      }
      return ends;
    };
    takeOut(/(^|\s)(![a-z0-9]+(?=\s|$)|p[123](?=[.!?]*(?:\s|$)))/gi, (m, i, all) => {
      atEnd ??= endsLine(all);
      const mapped = PRIORITY_MAP[m[2].toLowerCase()];
      if (!mapped) return false;
      const isP = m[2][0] !== '!';
      const beaten = isP && again && outranked[k++];
      if (isP && !atEnd[i] && (text.slice(0, m.index).trim() || /^\s+of\s/i.test(text.slice(m.index + m[0].length, m.index + m[0].length + 9)))) {
        if (!again) outranked.push(false);
        return false;
      }
      if (!again) outranked.fill(true);
      if (!beaten) result.priority = mapped;
      return true;
    });
  };
  takePriority();

  // 3) Due date. First match wins, so patterns run most to least specific.
  const today = startOfToday();
  // The next such day from today on. 29 February can be up to eight years off.
  const nextSuchDay = (month, day) => {
    for (let year = today.getFullYear(); year <= today.getFullYear() + 8; year += 1) {
      const d = realDate(year, month, day);
      if (d && d >= today) return d;
    }
    return null;
  };
  // A typed year is taken as it stands; without one it is the next such day.
  const monthDay = (monthWord, dayText, yearText) => {
    const month = MONTHS.indexOf(monthWord.slice(0, 3).toLowerCase());
    const day = Number(dayText);
    if (yearText) return realDate(Number(yearText), month, day);
    return nextSuchDay(month, day);
  };
  const dateRules = [
    // ISO date: 2026-08-05
    { re: new RegExp(`${LEAD}(\\d{4})-(\\d{2})-(\\d{2})${END}`), run: (m) => realDate(Number(m[2]), Number(m[3]) - 1, Number(m[4])) },
    // M/D or M/D/YYYY
    {
      // Without a year, "1/2 kg" and "1/2 price" are amounts, not the 2nd of January. A day past
      // the 12th ("12/25 party") or one a weekday leads ("friday 1/8 dinner") is still a date.
      // A year has two digits or four; "1/2/202" is not a date.
      re: new RegExp(`(^|\\s)(\\d{1,2})\\/(\\d{1,2})(?:\\/(\\d{4}|\\d{2})|(?!\\s+${UNIT}${END})(?:(?<=\\/(?:1[3-9]|[23]\\d))|(?<=(?:^|\\s)${DAY_NAME},?\\s+\\d{1,2}\\/\\d{1,2})|(?!${countsWord()})))(?=\\s|$)`, 'i'),
      run: (m) => {
        const month = Number(m[2]) - 1;
        const day = Number(m[3]);
        if (m[4]) return realDate(Number(m[4].length === 2 ? `20${m[4]}` : m[4]), month, day);
        // Without a year it is the next such day, as with a month name.
        return nextSuchDay(month, day);
      },
    },
    // Month name + day: "aug 5", "august 5th", "dec 5 2027", "october 5, 2027".
    // A number with a unit after it is an amount: "march 3 km"; "dec 20 x 2" is still a date.
    // "may" and "march" are words too, so there any word after the number counts: "may 2 people".
    {
      re: new RegExp(`${LEAD}(${MONTH_WORD})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th|(?!\\s+(?!x\\s)${UNIT}${END})(?:(?<!(?:may|march)\\.?\\s+\\d{1,2})|(?!${countsWord(`${JOIN}|x(?=\\s)`)})))${YEAR}${END}`, 'i'),
      run: (m) => monthDay(m[2], m[3], m[4]),
    },
    // Day + month name: "5 oct", "5th october", "5 oct 2027", the way most of the world writes it
    {
      re: new RegExp(`${LEAD}(\\d{1,2})(?:st|nd|rd|th)?\\s+(${MONTH_WORD})\\.?${YEAR}${END}`, 'i'),
      run: (m) => monthDay(m[3], m[2], m[4]),
    },
    // "in 3 days" / "in 2 weeks"
    {
      re: new RegExp(`${LEAD}in\\s+(\\d{1,3})\\s+(day|days|week|weeks)${END}`, 'i'),
      run: (m) => addDays(today, Number(m[2]) * (/week/i.test(m[3]) ? 7 : 1)),
    },
    // "next week" / "next monday"
    {
      re: new RegExp(`${LEAD}next\\s+(week|${WEEKDAYS.join('|')}|${Object.keys(WEEKDAY_ALIASES).join('|')})${END}`, 'i'),
      run: (m) => {
        const word = m[2].toLowerCase();
        if (word === 'week') return addDays(today, 7);
        const dow = WEEKDAYS.indexOf(word) !== -1 ? WEEKDAYS.indexOf(word) : WEEKDAY_ALIASES[word];
        return nextWeekday(dow);
      },
    },
    // Bare weekday: "monday" anywhere
    {
      re: new RegExp(`${LEAD}(${WEEKDAYS.join('|')})${END}`, 'i'),
      run: (m) => nextWeekday(WEEKDAYS.indexOf(m[2].toLowerCase())),
    },
    // Short weekday: "fri" only after a date word ("on fri", "this fri") or at
    // the end, before at most a time. "buy sun cream" is about sun cream, and
    // "sun" is a word too, so at the end it needs a date word or a time beside it.
    // None of the three is a day after "the": "study for the SAT".
    {
      re: new RegExp(
        `${LEAD}(?:(?:on|by|due|until|this)\\s+(${SHORT_DAY})|(?!(?:sun|wed|sat)(?![a-z])(?<=\\bthe\\s+...))(?!sun(?![a-z])(?!\\s+${TIME}\\s*$)(?<!\\s${TIME}\\s+...))(${SHORT_DAY})(?=(?:\\s+${TIME})?\\s*$))${END}`,
        'i'
      ),
      run: (m) => nextWeekday(WEEKDAY_ALIASES[(m[2] || m[3]).toLowerCase()]),
    },
    { re: new RegExp(`${LEAD}(today|tonight)${END}`, 'i'), run: () => today },
    { re: new RegExp(`${LEAD}(tomorrow|tmrw|tmr)${END}`, 'i'), run: () => addDays(today, 1) },
  ];

  // The words just before and after a match; a short stretch, so a long pasted line stays quick.
  const textBefore = (m) => {
    const from = Math.max(0, m.index - 60);
    return from ? text.slice(from, m.index).replace(/^\S+/, '') : text.slice(0, m.index);
  };
  const nearBefore = (m) => textBefore(m) + m[1];
  const nearAfter = (m) => text.slice(m.index + m[0].length, m.index + m[0].length + 60);
  // An opening bracket counts only with its closing one right after the date: "(tomorrow)".
  const wrapped = (m) =>
    (/[([]/.test(m[1]) || /[([](?:by|on|due|until)\s*$/i.test(textBefore(m))) === /^[)\]]/.test(nearAfter(m));
  // A date after "after" or "the day before" names some other day: "the day after tomorrow".
  // After "every" or "each" it is a repeat, and tasks do not repeat: "every other friday".
  const otherDay = (m) => /(?:^|\s)(?:after|day\s+before|(?:every|each)(?:\s+other)?)\s+[([]?$/i.test(nearBefore(m));
  // One end of a span, a choice or a list: "from monday to friday", "monday or tuesday", "5 to 6 march".
  // A bare number counts as the other end only beside a date that starts or ends with a number,
  // standing alone ("5 to 6 march", "aug 25 and 26"): "until 9pm", "- 10k" and "sprint 3 - 12/25" are no spans.
  const spanBefore = new RegExp(`(?:^|\\s)(?:${DATE_BEHIND}\\s+${SPAN}|${DAY_NAME},)\\s+[([]?$`, 'i');
  const numberBefore = new RegExp(`(?:^|\\s)\\d{1,2}(?:st|nd|rd|th)?\\s+(?:to|or|and|through|thru|till|until)\\s+[([]?$`, 'i');
  const repeat = '(?:(?:every|each)\\s+(?:other\\s+)?)?';
  const spanAfter = new RegExp(`^[)\\]]?\\s+${SPAN}\\s+${repeat}${DATE_AHEAD}`, 'i');
  const numberAfter = new RegExp(`^\\s+${SPAN}\\s+\\d{1,2}(?:st|nd|rd|th)?(?=[)\\],.;!?]*(?:\\s|$))(?!${countsWord()})`, 'i');
  const listAfter = new RegExp(`^,\\s*${DATE_AHEAD}`, 'i');
  const inSpan = (m) => {
    const before = nearBefore(m);
    const after = nearAfter(m);
    const date = m[0].slice(m[1].length);
    return (
      /(?:^|\s)(?:from|between)\s+[([]?$/i.test(before) ||
      spanBefore.test(before) ||
      (/^\d{1,2}(?:st|nd|rd|th)?\s+[a-z]/i.test(date) && numberBefore.test(before)) ||
      spanAfter.test(after) ||
      (/\d$/.test(date) && numberAfter.test(after)) ||
      (/[a-z]$/i.test(date) && listAfter.test(after))
    );
  };
  // A date passed over that way leaves the day open, so a time of day picks none either.
  let passedOver = false;
  const counts = (m) => {
    if (!wrapped(m)) return false;
    if (!otherDay(m) && !inSpan(m)) return true;
    passedOver = true;
    return false;
  };
  for (const rule of dateRules) {
    // "(friday or saturday) on monday": a half bracket is passed over, the date after it still counts.
    const match = [...text.matchAll(new RegExp(rule.re, 'gi'))].find(counts);
    if (match) {
      const date = rule.run(match);
      if (date && !Number.isNaN(date.getTime())) {
        result.dueDate = toISODate(date);
        // A word that only introduced the date ("by friday", "due tomorrow")
        // goes with it, or the title ends on a dangling "by".
        let before = text.slice(0, match.index).replace(/([\s([])(?:by|on|due|until)\s*$/i, '$1') + match[1];
        let after = text.slice(match.index + match[0].length);
        // Brackets that held only the date go with it.
        if (/[([]\s*$/.test(before) && /^[)\]]/.test(after)) {
          before = before.replace(/[([]\s*$/, '');
          after = after.slice(1);
        }
        if (/[([]\s*$/.test(before)) {
          before = before.replace(/\s+$/, '');
          after = after.replace(/^\s+/, '');
        }
        text = closeUp(before + cut + after, cut);
        break;
      }
    }
  }

  // A p1 that stood before the date is at the end now: "ship p1 tomorrow".
  takePriority(true);

  // 4) A time of day with no date: today while it is still ahead, otherwise
  // tomorrow. It stays in the title, since the task has nowhere else to keep
  // it. A bare "at 9" says neither am nor pm, so it picks no day.
  // A "sun", "wed" or "sat" left at the end may still mean that day, so the time after it picks none.
  const maybeDay = new RegExp(`(?:^|\\s)(?:sun|wed|sat)\\s+${TIME}\\s*$`, 'i');
  // Nor does it after a month and day or an M/D left in the title: "12/25 email Sam at 3pm".
  const maybeDate = new RegExp(`(?:^|\\s)(?:\\d{1,2}\\/\\d{1,2}|${MONTH_WORD}\\.?\\s+\\d{1,2})(?![\\d/:])`, 'i');
  if (!result.dueDate && !passedOver && !maybeDay.test(text) && !maybeDate.test(text)) {
    const minutes = timeOfDay(text);
    if (minutes !== null) {
      const now = new Date();
      const passed = minutes <= now.getHours() * 60 + now.getMinutes();
      result.dueDate = toISODate(passed ? addDays(today, 1) : today);
    }
  }

  const cleaned = collapse(text);
  // Never return an empty title; fall back to the original text.
  result.title = cleaned || input.trim();
  return result;
}

export default parseQuickTask;
