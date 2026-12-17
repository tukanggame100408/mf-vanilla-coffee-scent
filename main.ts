#!/usr/bin/env node
/**
 * make.fun entry writer.
 *
 * Competition: Luxury Vanilla Coffee Room Scent Recipe
 * The scorer reads /output/entry.txt as UTF-8 text, 1..800 characters,
 * and rejects whitespace-only content. The entry body below is fixed and
 * must be written character for character, so it lives as a literal line
 * array: joining explicit lines keeps the payload auditable and immune to
 * editor reflow or accidental escape mangling.
 *
 * Pipeline: build -> write -> verify. Write and verify are separate steps so
 * a bad payload can never be reported as a success.
 */

/* An env var set to "" or "   " must not collapse the target to "/entry.txt",
   and a trailing slash must not produce "//entry.txt". */
function resolveEntryDir(raw: string | undefined): string {
  const value = (raw || "").trim();
  if (value.length === 0) return "/output";
  return value.replace(/\/+$/, "") || "/";
}

const ENTRY_DIR = resolveEntryDir(
  (globalThis as unknown as { process?: { env?: Record<string, string | undefined> } }).process?.env
    ?.MAKEFUN_OUTPUT_DIR,
);
const ENTRY_PATH = `${ENTRY_DIR}/entry.txt`;
const MIN_CHARS = 1;
const MAX_CHARS = 800;
const DIR_MODE = 0o755;
const FILE_MODE = 0o644;

const ENTRY_LINES: readonly string[] = [
  "Vanilla-Coffee Room Scent",
  "Ingredients: 200 g water, 30 g ground coffee, 1 vanilla bean (split), 3 g cinnamon stick, 20 g brown sugar.",
  "Steps:",
  "1. Bring the water to a gentle simmer in a small saucepan.",
  "2. Add the coffee, vanilla, cinnamon and sugar; turn the heat to low.",
  "3. Simmer uncovered for 10 minutes, stirring once, until the kitchen smells like a warm cafe.",
  "4. Take off the heat and let it stand 5 minutes; the scent keeps rising for about an hour.",
  "Scent: toasted coffee over sweet vanilla with a soft cinnamon edge - warm, cozy, slightly gourmand.",
  "Note: room scent only, not for skin; keep away from children and pets and never leave the pan unattended.",
];

const ENTRY_TEXT: string = ENTRY_LINES.join("\n");

type FsModule = {
  mkdirSync(path: string, options?: { recursive?: boolean; mode?: number }): void;
  chmodSync(path: string, mode: number): void;
  writeFileSync(path: string, data: string, options?: { encoding?: "utf8"; mode?: number }): void;
  readFileSync(path: string, encoding: "utf8"): string;
  statSync(path: string): { size: number; mode: number };
};
type ProcessModule = {
  getBuiltinModule(id: string): unknown;
  stdout: { write(chunk: string): boolean };
};

/* Pulled off globalThis so the file needs neither @types/node nor a tsconfig:
   Node >= 22.3 exposes every core module through process.getBuiltinModule. */
const proc = (globalThis as unknown as { process: ProcessModule }).process;
const fs = proc.getBuiltinModule("node:fs") as FsModule;

function say(line: string): void {
  proc.stdout.write(`${line}\n`);
}

function writeEntry(text: string, dir: string, target: string): void {
  try {
    fs.mkdirSync(dir, { recursive: true, mode: DIR_MODE });
    fs.writeFileSync(target, text, { encoding: "utf8", mode: FILE_MODE });
  } catch (err) {
    throw new Error(`failed to write entry.txt at ${target}: ${(err as Error).message}`);
  }
}

function utf8Length(s: string): number {
  let n = 0;
  for (let i = 0; i < s.length; i += 1) {
    const c = s.charCodeAt(i);
    if (c < 0x80) n += 1;
    else if (c < 0x800) n += 2;
    else if (c >= 0xd800 && c <= 0xdbff) {
      n += 4;
      i += 1;
    } else n += 3;
  }
  return n;
}

function verifyEntry(target: string, expected: string): void {
  const actual = fs.readFileSync(target, "utf8");
  const chars = actual.length;
  const bytes = utf8Length(actual);
  const { size } = fs.statSync(target);

  if (actual !== expected) {
    throw new Error("entry.txt content differs from the fixed entry text");
  }
  if (chars < MIN_CHARS || chars > MAX_CHARS) {
    throw new Error(`entry.txt length ${chars} outside ${MIN_CHARS}..${MAX_CHARS}`);
  }
  if (bytes < MIN_CHARS || bytes > MAX_CHARS) {
    throw new Error(`entry.txt utf-8 size ${bytes} outside ${MIN_CHARS}..${MAX_CHARS}`);
  }
  if (actual.trim().length === 0) {
    throw new Error("entry.txt is whitespace-only");
  }

  const lines = actual.split("\n");
  say(`entry.txt written: ${chars} chars, ${bytes} bytes utf-8, ${size} bytes on disk, ${lines.length} lines`);
  say(`target: ${target}`);
  say(`first line: ${lines[0]}`);
  say(`last line: ${lines[lines.length - 1]}`);
  say(`length check: ${chars} within ${MIN_CHARS}..${MAX_CHARS} OK`);
}

try {
  writeEntry(ENTRY_TEXT, ENTRY_DIR, ENTRY_PATH);
  verifyEntry(ENTRY_PATH, ENTRY_TEXT);
} catch (err) {
  proc.stdout.write(`FAILED: ${(err as Error).message}\n`);
  (globalThis as unknown as { process: { exit(code: number): never } }).process.exit(1);
}

/* Round-trip confirmed: the file on disk is byte-identical to the fixed body
   and fits the scorer's 1..800 character window. Safe to exit 0. */
say(`entry.txt verified against the fixed body; ${MAX_CHARS} char ceiling respected`);
