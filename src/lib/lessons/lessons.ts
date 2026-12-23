import { run } from "../rail/stepper";
import { planTrip } from "../rail/trip";
import type { RunSuccess } from "../regex/engine";
import type { TestCase } from "../regex/state";

/** A piece of a text, and where it is: the same letters somewhere else are not it. */
export interface Piece {
  text: string;
  at: number;
}

/** A puzzle: lines that have to pass and lines that have to be stopped, or pieces that have to be found. */
export interface Lesson {
  /** Stays as it is: progress is noted under it, and the address of a lesson ends with it. */
  id: string;
  title: string;
  /** The piece of syntax that is new. */
  syntax: string;
  /** What it does. */
  learn: string;
  task: string;
  flags: string;
  yes?: string[];
  no?: string[];
  /** Lines behind the lines. One turns up when all others are right and the pattern still gets it wrong. */
  more?: { yes?: string[]; no?: string[] };
  find?: { text: string; want: Piece[] };
  /** A text that has to be turned away in no more than so many steps. */
  hard?: { text: string; steps: number };
  /** What the field starts with. */
  start: string;
  hint: string;
  solution: string;
}

/** A text whose wanted pieces stand between ‹ and ›. */
function wanted(marked: string): { text: string; want: Piece[] } {
  const want: Piece[] = [];
  let text = "";
  for (const [index, part] of marked.split(/[‹›]/).entries()) {
    if (index % 2) want.push({ text: part, at: text.length });
    text += part;
  }
  return { text, want };
}

export const LESSONS: Lesson[] = [
  {
    id: "letters",
    title: "Plain letters",
    syntax: "abc",
    learn: "Letters and digits stand for themselves. The train stops wherever they come in this order.",
    task: "Let every line through that has cat somewhere in it.",
    flags: "",
    yes: ["cat", "a cat sat", "concatenate"],
    no: ["c a t", "a car", "my hat", "act"],
    more: { yes: ["bobcat", "scatter"], no: ["cut", "cart", "ct"] },
    start: "",
    hint: "Just write the three letters.",
    solution: "cat",
  },
  {
    id: "dot",
    title: "Any character",
    syntax: ".",
    learn: "A dot takes any one character: a letter, a digit, a space, a sign.",
    task: "Take a b, then any one character, then a g.",
    flags: "",
    yes: ["bag", "big", "b-g", "b g"],
    no: ["bg", "brag", "gab"],
    more: { yes: ["bug", "b7g", "b.g", "b_g"], no: ["b - g", "beige", "b"] },
    start: "bag",
    hint: "Put the dot where the letters differ.",
    solution: "b.g",
  },
  {
    id: "escape",
    title: "A real dot",
    syntax: "\\.",
    learn: "A backslash takes the power from a sign. With one in front, a dot is only a dot.",
    task: "Let report.pdf pass and nothing that merely looks like it.",
    flags: "",
    yes: ["report.pdf", "my report.pdf"],
    no: ["report-pdf", "reportxpdf", "report.txt", "airport.pdf"],
    more: { no: ["report pdf", "report_pdf", "report,pdf", "report/pdf", "report1pdf", "reportpdf", "report..pdf"] },
    start: "report.pdf",
    hint: "The dot takes any character at the moment. Put a backslash in front of it.",
    solution: "report\\.pdf",
  },
  {
    id: "class",
    title: "One of several",
    syntax: "[abc]",
    learn: "Square brackets hold a choice. They take one character, and it has to be one of those inside.",
    task: "Let bat, cat and rat through, but none of the others.",
    flags: "",
    yes: ["bat", "cat", "rat"],
    no: ["hat", "mat", "car", "at"],
    more: { no: ["fat", "pat", "look at", "Bat", "sat", "b"] },
    start: ".at",
    hint: "Write the three first letters inside square brackets.",
    solution: "[bcr]at",
  },
  {
    id: "range",
    title: "From a to f",
    syntax: "[a-f]",
    learn: "Inside the brackets a hyphen makes a range. Several ranges may stand side by side.",
    task: "After the # comes one character: a digit or a letter from a to f.",
    flags: "",
    yes: ["#0", "#7", "#c", "#f"],
    no: ["#g", "#Z", "#-", "a7", "#"],
    more: { yes: ["#1", "#2", "#3", "#4", "#5", "#6", "#8", "#9", "#a", "#b", "#d", "#e"], no: ["#h", "#x", "#z", "#:", "#/", "#_", "# ", "##", "-c"] },
    start: "#.",
    hint: "You need the range from 0 to 9 and the one from a to f, in the same brackets.",
    solution: "#[0-9a-f]",
  },
  {
    id: "digits",
    title: "Digits",
    syntax: "\\d",
    learn: "The range from 0 to 9 is needed so often that it has a short form: \\d. In the same way \\w takes letters, digits and _, and \\s takes white space.",
    task: "Take a time: two digits, a colon, two digits.",
    flags: "",
    yes: ["09:45", "at 23:59"],
    no: ["9:45", "09.45", "09:4", "ab:cd"],
    more: { yes: ["17:05", "00:00"], no: ["at 9:45", "x9:45", "1x:30", "12:x5", "12:3x", "12 30", "1230"] },
    start: "\\d",
    hint: "Write \\d four times, with the colon in the middle.",
    solution: "\\d\\d:\\d\\d",
  },
  {
    id: "plus",
    title: "One or more",
    syntax: "+",
    learn: "A plus lets the train go round again: what stands before it may come once or many times.",
    task: "Find each whole number.",
    flags: "g",
    find: wanted("‹7› days, ‹24› hours, ‹86400› seconds"),
    start: "\\d",
    hint: "One digit is not enough. Let it repeat.",
    solution: "\\d+",
  },
  {
    id: "not",
    title: "Everything but",
    syntax: "[^,]",
    learn: "With ^ as the first sign in the brackets, they take any character except those inside.",
    task: "Find what stands between the commas.",
    flags: "g",
    find: wanted("‹red›,‹light-green›,‹dark blue›,‹#00f›"),
    start: "\\w+",
    hint: "A piece is made of characters that are no comma, one or more of them.",
    solution: "[^,]+",
  },
  {
    id: "perhaps",
    title: "Perhaps",
    syntax: "?",
    learn: "A question mark opens a siding: what stands before it may be there once, or not at all.",
    task: "Accept both spellings of the word.",
    flags: "",
    yes: ["color", "colour"],
    no: ["colouur", "colur", "flour", "dolour"],
    more: { no: ["coloor", "colo-r", "colo r", "clour", "coluor"] },
    start: "color",
    hint: "One letter is there in one spelling only.",
    solution: "colou?r",
  },
  {
    id: "star",
    title: "None or many",
    syntax: "*",
    learn: "A star repeats like a plus, but it is also content with nothing.",
    task: "A minus sign, then a digit. Between them there may be spaces, as many as somebody likes.",
    flags: "",
    yes: ["-5", "- 5", "-    5"],
    no: ["5", "-x", "- -", "-.5"],
    more: { yes: ["-  5", "-   7", "-         3"], no: ["-x5", "- a 5", "-_5", "  5"] },
    start: "-\\d",
    hint: "Put a space with a star between the minus sign and \\d.",
    solution: "- *\\d",
  },
  {
    id: "count",
    title: "Exactly so many",
    syntax: "{4}",
    learn: "A number in curly brackets counts the rounds: {4} is four times, {2,3} is two or three times, {2,} is at least twice.",
    task: "Take a date: four digits, two digits, two digits, with hyphens between them.",
    flags: "",
    yes: ["2024-03-15", "due 1999-12-31"],
    no: ["24-03-15", "2024-3-15", "2024/03/15", "2024-03-1"],
    more: { yes: ["2031-07-09"], no: ["124-03-15", "2024-003-15", "2024-03-x5", "2024-0x-15", "20240315", "2024 03 15"] },
    start: "\\d+-\\d+-\\d+",
    hint: "Replace each plus with the number of digits.",
    solution: "\\d{4}-\\d{2}-\\d{2}",
  },
  {
    id: "anchors",
    title: "The whole line",
    syntax: "^ $",
    learn: "^ is the start of the text and $ its end. They take nothing, they only look.",
    task: "Let a line pass when it is a number and nothing else.",
    flags: "",
    yes: ["42", "7", "2024"],
    no: ["42 km", "no 7", "4 2"],
    more: { yes: ["100000", "1234567890"], no: ["seven", "", "2x", "x2", "4_2"] },
    start: "\\d+",
    hint: "The number has to begin at the start and stop at the end.",
    solution: "^\\d+$",
  },
  {
    id: "words",
    title: "Where a word ends",
    syntax: "\\b",
    learn: "\\b is a place where a word begins or ends. It takes nothing either.",
    task: "Find cat, but only as a word of its own.",
    flags: "g",
    find: wanted("a ‹cat›, a catalogue, a bobcat, and one more ‹cat›"),
    start: "cat",
    hint: "Four are found, two are wanted. Look for the end of a word on both sides.",
    solution: "\\bcat\\b",
  },
  {
    id: "points",
    title: "This way or that",
    syntax: "(a|b)",
    learn: "A bar divides the line, and brackets say how far the two ways go.",
    task: "Let the names of jpg, jpeg and png files pass. The ending has to be the end.",
    flags: "",
    yes: ["sea.jpg", "map.jpeg", "x.png"],
    no: ["sea.gif", "jpg.txt", "apng", "sea.jpgx"],
    more: { yes: ["the sea 2.png", "my.sea.jpg"], no: ["sea.svg", "setup.pkg", "film.mpg", "sea.jpng", "sea.pg", "sea.g", "sea.png.zip", "png", "jpeg"] },
    start: "\\.jpg$",
    hint: "Put the three endings into brackets, with bars between them.",
    solution: "\\.(jpg|jpeg|png)$",
  },
  {
    id: "group",
    title: "Round and round",
    syntax: "(ab)+",
    learn: "After a bracket, a plus repeats all that is inside it.",
    task: "Take version numbers such as 1.2 or 1.2.3: numbers with dots between them, at least two.",
    flags: "",
    yes: ["1.2", "1.2.3", "10.0.12"],
    no: ["1", "1.2.", ".2.3", "1..2", "1-2"],
    more: { yes: ["10.0.1.12", "3.0.0.0.41"], no: ["1.x", "a.b", "1,2", "1 2", "12", "1.2 3"] },
    start: "^\\d+\\.\\d+$",
    hint: "The part that repeats is a dot with a number after it.",
    solution: "^\\d+(\\.\\d+)+$",
  },
  {
    id: "lazy",
    title: "As little as it can",
    syntax: "+?",
    learn: "A repeat takes as much as it can. With a question mark behind it, it takes as little as it can.",
    task: "Find the two bold pieces, each on its own.",
    flags: "g",
    find: wanted("‹<b>one</b>› and ‹<b>number two</b>›"),
    start: "<b>.+</b>",
    hint: "The plus runs on to the last </b>. Make it stop at the first.",
    solution: "<b>.+?</b>",
  },
  {
    id: "again",
    title: "The same again",
    syntax: "\\1",
    learn: "A pair of brackets remembers what it has taken, and \\1 takes exactly that once more.",
    task: "Find the words that were written twice.",
    flags: "g",
    find: wanted("this is ‹the the› way to ‹go go›, so some wait"),
    start: "\\w+ \\w+",
    hint: "Put a word into brackets, then a space and \\1. Watch out for “this is” and “so some”: \\b helps on both sides.",
    solution: "\\b(\\w+) \\1\\b",
  },
  {
    id: "look",
    title: "Look, but leave it",
    syntax: "(?=…)",
    learn: "(?=…) looks ahead and (?<=…) looks back. Both only look: what they see is not part of the match.",
    task: "Find the words that have a bracket on both sides, but leave the brackets out.",
    flags: "g",
    find: wanted("[‹red›] square, [blue circle, green] line, [‹pink›] dot"),
    start: "\\[\\w+\\]",
    hint: "Look back for \\[ and ahead for \\].",
    solution: "(?<=\\[)\\w+(?=\\])",
  },
  {
    id: "unless",
    title: "Unless",
    syntax: "(?!…)",
    learn: "(?!…) looks ahead too, but it stops the train when it finds what it looks for.",
    task: "Let every file name pass that does not end in .tmp.",
    flags: "",
    yes: ["notes.txt", "tmp.txt", "a.tmp.zip", "map.bmp"],
    no: ["a.tmp", "notes.txt.tmp"],
    more: { yes: ["README", "photo.jpg", "my-tmp", "tmp", "a.tmp2"], no: ["my notes.tmp", "a-b.tmp", ".tmp"] },
    start: "^.+$",
    hint: "Right after ^, look ahead for anything that ends in \\.tmp and refuse it.",
    solution: "^(?!.*\\.tmp$).+$",
  },
  {
    id: "runaway",
    title: "The runaway",
    syntax: "(a+)+",
    learn: "A loop inside a loop can share the text out in too many ways. When nothing fits in the end, the train tries them all.",
    task: "Let the same lines pass as now: words with one space between them. But turn the last line away in no more than 400 steps.",
    flags: "",
    yes: ["one", "one two three"],
    no: ["one, two", "one  two"],
    more: { yes: ["one two", "one two three four five"], no: [" one", "", "one-two", "one   two"] },
    hard: { text: "aaaaaaaaaaaaaaaaaaaaaaaa!", steps: 400 },
    start: "^(\\w+\\s?)+$",
    hint: "Take one word first. Then let a space with a word after it repeat, so that no letter can belong to two rounds.",
    solution: "^\\w+( \\w+)*$",
  },
];

/** A line of a lesson as work for the engine. A late one waits until it turns up. */
export type LessonLine = TestCase & { late: boolean };

export function linesOf({ yes = [], no = [], more = {} }: Lesson): LessonLine[] {
  const lines = (texts: string[] = [], expect: TestCase["expect"], late: boolean) => texts.map((text): LessonLine => ({ id: `${expect} ${text}`, text, expect, late }));
  return [...lines(yes, "match", false), ...lines(more.yes, "match", true), ...lines(no, "none", false), ...lines(more.no, "none", true)];
}

export interface Verdict {
  /** Whether each line is on the right side, by its id. */
  lines: ReadonlyMap<string, boolean>;
  /** Whether each piece is found, letter by letter and at its place. */
  pieces: boolean[];
  /** Pieces beyond those that were wanted. */
  extra: number;
  load: ReturnType<typeof underLoad>;
  /** The load is turned away, and in time. */
  held: boolean;
  /** A late line that has to turn up now: all that is shown is right, and this is not. */
  another: string | null;
  right: number;
  all: number;
  solved: boolean;
}

/** What a run of the engine says about an answer. `shown` are the late lines that have turned up already. */
export function judge(lesson: Lesson, pattern: string, result: Pick<RunSuccess, "matches" | "tests">, shown: readonly string[] = []): Verdict {
  const lines = new Map(result.tests.map(({ id, pass }) => [id, pass]));
  const pieces = lesson.find?.want.map((piece) => result.matches.some((match) => isPiece(match, piece))) ?? [];
  const extra = lesson.find ? Math.max(0, result.matches.length - pieces.length) : 0;
  const load = underLoad(lesson, pattern);
  const held = !lesson.hard || (load !== null && !load.over && !load.passes);
  const goals = [...linesOf(lesson).flatMap(({ id, late }) => (late && !shown.includes(id) ? [] : [lines.get(id) === true])), ...pieces];
  const another = goals.every(Boolean) ? (linesOf(lesson).find(({ id }) => !lines.get(id))?.id ?? null) : null;
  if (lesson.hard) goals.push(held);
  const right = goals.filter(Boolean).length;
  return { lines, pieces, extra, load, held, another, right, all: goals.length, solved: right === goals.length && another === null && extra === 0 };
}

export const isPiece = (match: { text: string; index: number }, piece: Piece): boolean => match.index === piece.at && match.text === piece.text;

/** Steps until a text is turned away, and whether they are within the limit of the lesson. Null when it cannot be told. */
export function underLoad(lesson: Lesson, pattern: string): { steps: number; over: boolean; passes: boolean } | null {
  if (!lesson.hard) return null;
  const trip = planTrip(pattern, lesson.flags);
  if (!trip.ok || !trip.program) return null;
  const { count, over, arrival } = run(trip.program, lesson.hard.text, { limit: lesson.hard.steps, keep: 0 });
  return { steps: count, over, passes: arrival !== null };
}
