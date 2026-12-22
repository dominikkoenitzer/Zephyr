// The days and DST changes the edge tests walk through, worked out without the code under test.

const pad = (n) => String(n).padStart(2, '0');

/** `YYYY-MM-DD` moved by whole days, by UTC arithmetic so no local clock change can touch it. */
export const addKey = (key, days) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
};

/** A local time on a day key. */
export const at = (key, h = 0, mi = 0, s = 0) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, h, mi, s);
};

/** The key of an instant by its local date parts. */
export const keyOf = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

/** The Monday of a day's week, by UTC arithmetic. */
export const mondayOf = (key) => {
  const [y, m, d] = key.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return addKey(key, -((dow + 6) % 7));
};

// The 2026 clock changes of each zone the tests run in, as UTC instants from the published rules.
const CHANGES = {
  'Europe/Zurich': ['2026-03-29T01:00:00Z', '2026-10-25T01:00:00Z'],
  'America/New_York': ['2026-03-08T07:00:00Z', '2026-11-01T06:00:00Z'],
  'Australia/Lord_Howe': ['2026-04-04T15:00:00Z', '2026-10-03T15:30:00Z'],
  'Pacific/Chatham': ['2026-04-04T14:00:00Z', '2026-09-26T14:00:00Z'],
  'Asia/Kathmandu': [],
};

export const ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone;

/** The instants this zone changes its clock in 2026; none where the zone is not in the list. */
export const CHANGE_INSTANTS = (CHANGES[ZONE] || []).map((iso) => Date.parse(iso));

const changeDays = CHANGE_INSTANTS.map((ms) => keyOf(new Date(ms)));

/** Every day worth a look: around each clock change, month ends, 29 February, the year end and the first week of a year. */
export const EDGE_DAYS = [...new Set([
  ...changeDays.flatMap((key) => [addKey(key, -1), key, addKey(key, 1)]),
  '2026-01-31', '2026-02-28', '2026-03-01', '2026-04-30', '2026-11-30',
  '2028-02-28', '2028-02-29', '2028-03-01',
  '2026-12-31', '2027-01-01', '2027-01-03', '2027-01-04',
])];

/** The times of day each edge day is looked at. */
export const TIMES = [[0, 0, 0], [2, 30, 0], [12, 0, 0], [23, 59, 59]];
