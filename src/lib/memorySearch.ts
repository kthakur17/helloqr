// Finds a person from a loose description ("Salesforce Indore November"): words are matched against names,
// headlines, where you met, notes and companies; month, year and "last week" words are read as dates.

export type PersonKind = "saved" | "opened" | "shared";

export interface PersonItem {
  id: string;
  kind: PersonKind;
  name: string;
  headline: string;
  metAt: string;
  note: string;
  username: string;
  /** When you saved, opened or received them. */
  at: number;
}

export interface PersonHit {
  item: PersonItem;
  score: number;
  /** Which fields matched, for the hint under each result. */
  why: string[];
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const FULL_MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const STOP = new Set([
  "a",
  "an",
  "the",
  "i",
  "we",
  "me",
  "my",
  "he",
  "she",
  "they",
  "who",
  "was",
  "were",
  "is",
  "at",
  "in",
  "on",
  "of",
  "to",
  "for",
  "from",
  "with",
  "and",
  "or",
  "met",
  "meet",
  "person",
  "people",
  "guy",
  "girl",
  "man",
  "woman",
  "someone",
  "somebody",
  "about",
  "talked",
  "discussed",
  "spoke",
  "event",
  "there",
  "that",
  "this",
  "last",
  "ago",
]);
const DAY = 86_400_000;

type DateTest = (ms: number) => boolean;

function monthIndex(word: string): number {
  const full = FULL_MONTHS.indexOf(word);
  if (full >= 0) {
    return full;
  }
  return word.length >= 3 ? MONTHS.indexOf(word.slice(0, 3)) : -1;
}

/** Splits a query into search words and, when the user mentioned one, a test for "when". */
export function parseQuery(query: string, now: number): { terms: string[]; when: DateTest | null } {
  const text = query.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, " ");
  let rest = ` ${text} `;
  let when: DateTest | null = null;
  const startOfToday = new Date(now).setHours(0, 0, 0, 0);

  const relative: [RegExp, DateTest][] = [
    [/\s(today)\s/, (ms) => ms >= startOfToday && ms <= now],
    [/\s(yesterday)\s/, (ms) => ms >= startOfToday - DAY && ms < startOfToday],
    [/\s(this week)\s/, (ms) => now - ms < 7 * DAY && ms <= now],
    [/\s(last week)\s/, (ms) => now - ms >= 7 * DAY && now - ms < 14 * DAY],
    [/\s(this month)\s/, (ms) => new Date(ms).getMonth() === new Date(now).getMonth() && new Date(ms).getFullYear() === new Date(now).getFullYear()],
    [
      /\s(last month)\s/,
      (ms) => {
        const d = new Date(now);
        d.setDate(1);
        d.setMonth(d.getMonth() - 1);
        return new Date(ms).getMonth() === d.getMonth() && new Date(ms).getFullYear() === d.getFullYear();
      },
    ],
  ];
  for (const [re, test] of relative) {
    if (re.test(rest)) {
      when = test;
      rest = rest.replace(re, " ");
    }
  }

  const words = rest.split(/\s+/).filter(Boolean);
  const terms: string[] = [];
  let month = -1;
  let year = -1;
  for (const w of words) {
    if (/^20\d\d$/.test(w)) {
      year = Number(w);
    } else if (month < 0 && monthIndex(w) >= 0 && (w.length >= 3 || FULL_MONTHS.includes(w))) {
      month = monthIndex(w);
    } else if (!STOP.has(w) && w.length >= 2) {
      terms.push(w);
    }
  }
  if (!when && (month >= 0 || year >= 0)) {
    when = (ms) => {
      const d = new Date(ms);
      return (month < 0 || d.getMonth() === month) && (year < 0 || d.getFullYear() === year);
    };
  }
  return { terms, when };
}

/** Optimal-string-alignment distance: an adjacent swap ("salesfroce") counts as one slip. */
export function editDistance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) {
    d[0][j] = j;
  }
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[a.length][b.length];
}

/** 1 for a word that starts with the term, 0.5 for a close misspelling, else 0. */
function matchWord(term: string, field: string): number {
  let best = 0;
  for (const word of field.toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
    if (!word) {
      continue;
    }
    if (word.startsWith(term)) {
      return 1;
    }
    if (term.length >= 5 && best === 0 && editDistance(term, word.slice(0, term.length + 1)) <= 1) {
      best = 0.5;
    }
  }
  return best;
}

const FIELDS: { key: keyof PersonItem; label: string; weight: number }[] = [
  { key: "name", label: "Name", weight: 5 },
  { key: "metAt", label: "Met at", weight: 4 },
  { key: "headline", label: "Headline", weight: 3 },
  { key: "note", label: "Note", weight: 3 },
  { key: "username", label: "Card link", weight: 2 },
];

export function findPeople(items: PersonItem[], query: string, now: number): PersonHit[] {
  const { terms, when } = parseQuery(query, now);
  if (terms.length === 0 && !when) {
    return [];
  }
  const hits: PersonHit[] = [];
  for (const item of items) {
    const dateOk = when ? when(item.at) : true;
    if (terms.length === 0) {
      if (dateOk) {
        hits.push({ item, score: 1, why: ["Date"] });
      }
      continue;
    }
    let score = 0;
    const why = new Set<string>();
    for (const term of terms) {
      let bestForTerm = 0;
      for (const f of FIELDS) {
        const m = matchWord(term, String(item[f.key]));
        if (m > 0) {
          bestForTerm = Math.max(bestForTerm, m * f.weight);
          why.add(f.label);
        }
      }
      score += bestForTerm;
    }
    if (score === 0) {
      continue;
    }
    if (when && dateOk) {
      score += 3;
      why.add("Date");
    }
    hits.push({ item, score, why: [...why] });
  }
  return hits.sort((a, b) => b.score - a.score || b.item.at - a.item.at);
}
