import { findLibraryEntry, type LibraryEntry, libraryState } from "./library";
import { sampleTest, sampleText } from "./samples";
import { DEFAULT_STATE, type LabState } from "./state";

/** What lies on the workbench. As long as nobody has changed an example, it is shown in the visitor's language. */
export interface Work extends LabState {
  /** The library entry this still is, word for word. */
  sample?: string;
}

/** The example that the tester opens with. */
export const START = "iso-date";
export const startWork: Work = { ...DEFAULT_STATE, sample: START };

export const workOf = (entry: LibraryEntry): Work => ({ ...libraryState(entry), sample: entry.id });

/** The work with its example texts in the language of the page. */
export function inWords(work: Work): LabState {
  const { sample, ...state } = work;
  if (!sample) return state;
  return { ...state, text: sampleText(sample, state.text), tests: state.tests.map((test) => ({ ...test, text: sampleTest(test.text) })) };
}

/** An entry of the library by the name in an address such as `/tester/?example=email`. */
export function exampleIn(search: string): LibraryEntry | undefined {
  const id = new URLSearchParams(search).get("example");
  return id ? findLibraryEntry(id) : undefined;
}
