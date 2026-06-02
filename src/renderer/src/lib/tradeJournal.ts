import type { Trade } from "@shared/trade";

export type JournalTabKey = "pre" | "during" | "after";
export type JournalCompletionState = "empty" | "partial" | "complete";

export type PreTradeOutcome =
  | "win_full_target"
  | "win_partial_trailing"
  | "loss_sl_hit"
  | "loss_closed_early"
  | "breakeven";

export interface TradeJournalPre {
  entryPrice: number | null;
  stopLoss: number | null;
  target: number | null;
  usingTrailingSl: boolean;
  trailingSl: number | null;
  lotSize: number | null;
  outcome: PreTradeOutcome | null;
  screenshots: Record<string, string | null>;
}

export interface TradeJournalDuring {
  mindsetChecks: string[];
  emotionIntensity: number;
  managementNotes: string;
}

export interface TradeJournalAfter {
  mistakes: string[];
  noMistakes: boolean;
  wentWell: string;
  doDifferently: string;
  keyLesson: string;
  qualityScore: number;
}

export interface TradeJournalData {
  version: 1;
  pre: TradeJournalPre;
  during: TradeJournalDuring;
  after: TradeJournalAfter;
  updatedAt: string;
}

const JOURNAL_DATA_PREFIX = "JournalData:";
const PSYCOLOGY_CHECKLIST_PREFIX = "Psycology Checklist:";
const LEGACY_CHECKLIST_PREFIXES = ["Pre Trade Checklist:", "During Trade Checklist:", "Post Trade Checklist:"] as const;

export interface PsychologyChecklistItem {
  label: string;
  checked: boolean;
}

const EMPTY_JOURNAL: TradeJournalData = {
  version: 1,
  pre: {
    entryPrice: null,
    stopLoss: null,
    target: null,
    usingTrailingSl: false,
    trailingSl: null,
    lotSize: null,
    outcome: null,
    screenshots: {
      "1m": null,
      "5m": null,
      "15m": null,
      "1H": null,
      "4H": null
    }
  },
  during: {
    mindsetChecks: [],
    emotionIntensity: 5,
    managementNotes: ""
  },
  after: {
    mistakes: [],
    noMistakes: false,
    wentWell: "",
    doDifferently: "",
    keyLesson: "",
    qualityScore: 0
  },
  updatedAt: new Date().toISOString()
};

function safeDecodeJson(input: string): TradeJournalData | null {
  try {
    const json = decodeURIComponent(input.trim());
    const parsed = JSON.parse(json) as Partial<TradeJournalData>;
    return {
      ...EMPTY_JOURNAL,
      ...parsed,
      pre: {
        ...EMPTY_JOURNAL.pre,
        ...parsed.pre,
        screenshots: {
          ...EMPTY_JOURNAL.pre.screenshots,
          ...(parsed.pre?.screenshots ?? {})
        }
      },
      during: {
        ...EMPTY_JOURNAL.during,
        ...parsed.during
      },
      after: {
        ...EMPTY_JOURNAL.after,
        ...parsed.after
      },
      version: 1,
      updatedAt: parsed.updatedAt ?? new Date().toISOString()
    };
  } catch {
    return null;
  }
}

export function emptyTradeJournal(): TradeJournalData {
  return structuredClone(EMPTY_JOURNAL);
}

export function ensureJournalScreenshotKeys(journal: TradeJournalData, keys: string[]): TradeJournalData {
  const next = structuredClone(journal);
  const current = next.pre.screenshots ?? {};
  const normalized: Record<string, string | null> = {};
  for (const key of keys) {
    normalized[key] = current[key] ?? null;
  }
  next.pre.screenshots = normalized;
  return next;
}

export function parseJournalFromNotes(notes: string | null): TradeJournalData {
  if (!notes) return emptyTradeJournal();
  const line = notes
    .split("\n")
    .map((item) => item.trim())
    .find((item) => item.startsWith(JOURNAL_DATA_PREFIX));

  if (!line) return emptyTradeJournal();

  const payload = line.slice(JOURNAL_DATA_PREFIX.length).trim();
  return safeDecodeJson(payload) ?? emptyTradeJournal();
}

function parseBulletSection(lines: string[], header: string): string[] {
  const start = lines.findIndex((line) => line.trim().toLowerCase() === header.toLowerCase());
  if (start === -1) return [];

  const items: string[] = [];
  for (let index = start + 1; index < lines.length; index += 1) {
    const line = lines[index].trim();
    if (!line) continue;
    if (/^[A-Za-z].*:\s*$/.test(line) && !line.startsWith("- ")) break;
    if (line.startsWith("- ")) {
      const value = line.slice(2).trim();
      if (value) items.push(value);
    }
  }

  return items;
}

export function extractPsychologyChecklistFromNotes(notes: string | null): string[] {
  return extractPsychologyChecklistItems(notes).map((item) => item.label);
}

export function extractPsychologyChecklistItems(notes: string | null): PsychologyChecklistItem[] {
  if (!notes) return [];
  const lines = notes.split("\n");
  const items = new Map<string, PsychologyChecklistItem>();

  const psychologyStart = lines.findIndex((line) => line.trim().toLowerCase() === PSYCOLOGY_CHECKLIST_PREFIX.toLowerCase());
  if (psychologyStart !== -1) {
    for (let index = psychologyStart + 1; index < lines.length; index += 1) {
      const line = lines[index].trim();
      if (!line) continue;
      if (/^[A-Za-z].*:\s*$/.test(line) && !line.startsWith("- ")) break;
      if (line.startsWith("- ")) {
        const raw = line.slice(2).trim();
        const checked = /^\[x\]\s*/i.test(raw);
        const label = raw.replace(/^\[(x| )\]\s*/i, "").trim();
        if (label) items.set(label, { label, checked });
      }
    }
  }

  for (const header of LEGACY_CHECKLIST_PREFIXES) {
    for (const value of parseBulletSection(lines, header)) {
      if (!items.has(value)) items.set(value, { label: value, checked: true });
    }
  }

  return Array.from(items.values());
}

export function buildPsychologyChecklistSection(items: string[]): string {
  return buildPsychologyChecklistSectionFromItems(items.map((item) => ({ label: item, checked: true })));
}

export function buildPsychologyChecklistSectionFromItems(items: PsychologyChecklistItem[]): string {
  const uniqueItems = Array.from(new Map(items.map((item) => [item.label.trim(), item])).values()).filter((item) => item.label.length > 0);
  if (!uniqueItems.length) return "";
  return [
    PSYCOLOGY_CHECKLIST_PREFIX,
    ...uniqueItems.map((item) => `- [${item.checked ? "x" : " "}] ${item.label}`)
  ].join("\n");
}

export function upsertJournalInNotes(existingNotes: string | null, journal: TradeJournalData): string {
  const baseLines = (existingNotes ?? "")
    .split("\n")
    .filter((line) => !line.trim().startsWith(JOURNAL_DATA_PREFIX));

  const normalized = {
    ...journal,
    version: 1 as const,
    updatedAt: new Date().toISOString()
  };

  const encoded = encodeURIComponent(JSON.stringify(normalized));
  const trimmedBase = baseLines.join("\n").trim();
  return `${trimmedBase}${trimmedBase ? "\n\n" : ""}${JOURNAL_DATA_PREFIX} ${encoded}`;
}

function preCompletion(journal: TradeJournalData): JournalCompletionState {
  const hasAny =
    journal.pre.entryPrice !== null ||
    journal.pre.stopLoss !== null ||
    journal.pre.target !== null ||
    journal.pre.usingTrailingSl ||
    Object.values(journal.pre.screenshots).some(Boolean) ||
    journal.pre.outcome !== null;

  if (!hasAny) return "empty";

  const hasCoreLevels = journal.pre.entryPrice !== null && journal.pre.stopLoss !== null && journal.pre.target !== null;
  const hasScreenshot = Object.values(journal.pre.screenshots).some(Boolean);
  return hasCoreLevels && hasScreenshot ? "complete" : "partial";
}

function duringCompletion(journal: TradeJournalData): JournalCompletionState {
  const hasAny = journal.during.mindsetChecks.length > 0 || journal.during.managementNotes.trim().length > 0 || journal.during.emotionIntensity !== 5;
  if (!hasAny) return "empty";

  const hasChecklist = journal.during.mindsetChecks.length > 0;
  const hasNotes = journal.during.managementNotes.trim().length > 0;
  return hasChecklist && hasNotes ? "complete" : "partial";
}

function afterCompletion(journal: TradeJournalData): JournalCompletionState {
  const hasAny =
    journal.after.noMistakes ||
    journal.after.mistakes.length > 0 ||
    journal.after.wentWell.trim().length > 0 ||
    journal.after.doDifferently.trim().length > 0 ||
    journal.after.keyLesson.trim().length > 0 ||
    journal.after.qualityScore > 0;

  if (!hasAny) return "empty";

  const full =
    journal.after.qualityScore > 0 &&
    journal.after.wentWell.trim().length > 0 &&
    journal.after.doDifferently.trim().length > 0 &&
    journal.after.keyLesson.trim().length > 0;

  return full ? "complete" : "partial";
}

export function journalTabCompletion(journal: TradeJournalData): Record<JournalTabKey, JournalCompletionState> {
  return {
    pre: preCompletion(journal),
    during: duringCompletion(journal),
    after: afterCompletion(journal)
  };
}

export function firstIncompleteJournalTab(journal: TradeJournalData): JournalTabKey {
  const completion = journalTabCompletion(journal);
  if (completion.pre !== "complete") return "pre";
  if (completion.during !== "complete") return "during";
  if (completion.after !== "complete") return "after";
  return "pre";
}

export function tradeJournalCompletionFromNotes(notes: string | null): Record<JournalTabKey, JournalCompletionState> {
  return journalTabCompletion(parseJournalFromNotes(notes));
}

export function isTradeClosed(trade: Trade): boolean {
  return trade.exitPrice !== null && trade.closedAt !== null;
}
