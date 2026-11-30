import type { Status } from "./types";

/**
 * Allowed status moves. Rules of thumb:
 *  - a lead moves forward through the funnel: new -> contacted -> qualified -> closed_won
 *  - any open lead can be closed as lost (bad number, not interested, bought elsewhere)
 *  - you cannot win a deal you never qualified, so closed_won only comes from qualified
 *  - closed_* are terminal: a reopened lead should be a conscious new record, not a silent edit
 *  - no going backwards (qualified -> new) because it destroys the history of the pipeline
 */
export const TRANSITIONS: Record<Status, Status[]> = {
  new: ["contacted", "qualified", "closed_lost"],
  contacted: ["qualified", "closed_lost"],
  qualified: ["closed_won", "closed_lost"],
  closed_won: [],
  closed_lost: [],
};

export const canTransition = (from: Status, to: Status) => TRANSITIONS[from].includes(to);
