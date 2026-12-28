// Structured progress (F35): what the audit pipeline reports while it works. The CLI prints `message` as a plain
// line, or with --json the whole event as one JSON line on stderr.

/** `rules` is reserved: no progress line uses it yet. */
export type ProgressPhase =
  | 'launch'
  | 'discover'
  | 'setup'
  | 'capture'
  /** What is being done with the page of the last `capture` line; only in the JSON progress. */
  | 'step'
  | 'metrics'
  | 'forms'
  | 'consent'
  | 'try'
  | 'rules'
  | 'report';

export interface ProgressEvent {
  phase: ProgressPhase;
  /** The text of the plain progress line. */
  message: string;
  /** Steps of this phase finished before this one started; absent when the engine cannot count them exactly. */
  done?: number;
  /** Steps this phase will take in all; absent when not known exactly. */
  total?: number;
  /** The page this step works on (redacted). */
  url?: string;
  /** The viewport this step works in. */
  viewport?: string;
  /** Of a `step`: what is being done with the page (see CaptureStep). */
  step?: string;
  /** Of a `step`: the first screen of the page, just written, relative to the run folder. */
  picture?: string;
}
