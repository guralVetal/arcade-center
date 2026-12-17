/**
 * Pinball missions — configured here, tracked by the engine. A table lists the missions it
 * plays, in order: Mission Mode plays the list once (all done = victory); Classic and Time
 * Attack cycle through it, scaling the counted targets with each cycle.
 */

export type PbMissionKind =
  | "bumpers" // bumper hits (scoring hits)
  | "ramps" // completed ramps
  | "targetGroups" // completed drop-target banks / standup groups
  | "combo" // reach this combo multiplier
  | "bonusX" // reach this Bonus X (multiplier bumper)
  | "rollovers" // completed top-lane rollover groups
  | "laneSequence" // lane targets hit in order (A → B → C)
  | "special" // lit special target hits
  | "slings"; // slingshot kicks

export type PbMissionReward = "none" | "extraBall" | "bonusX" | "frenzy";

export interface PbMissionDef {
  code: string;
  kind: PbMissionKind;
  /** Target in the first cycle. */
  target: number;
  /** Counted targets grow with each Classic / Time Attack cycle; "reach" goals stay fixed. */
  scales: boolean;
  title: string;
  description: string;
  reward: PbMissionReward;
}

export const PB_MISSIONS: Record<string, PbMissionDef> = {
  bumper: {
    code: "bumper", kind: "bumpers", target: 15, scales: true, reward: "none",
    title: "Bumper Challenge", description: "Влучте в бампери {n} разів",
  },
  ramp: {
    code: "ramp", kind: "ramps", target: 3, scales: true, reward: "bonusX",
    title: "Ramp Challenge", description: "Пройдіть рампи {n} рази",
  },
  target: {
    code: "target", kind: "targetGroups", target: 1, scales: true, reward: "none",
    title: "Target Challenge", description: "Активуйте всі мішені групи ({n})",
  },
  combo: {
    code: "combo", kind: "combo", target: 5, scales: false, reward: "frenzy",
    title: "Combo Challenge", description: "Зберіть комбо ×{n}",
  },
  multiplier: {
    code: "multiplier", kind: "bonusX", target: 2, scales: false, reward: "extraBall",
    title: "Multiplier Challenge", description: "Активуйте множник Bonus ×{n}",
  },
  lanes: {
    code: "lanes", kind: "rollovers", target: 1, scales: true, reward: "none",
    title: "Lane Challenge", description: "Засвітіть усі верхні доріжки ({n})",
  },
  sequence: {
    code: "sequence", kind: "laneSequence", target: 1, scales: true, reward: "bonusX",
    title: "Sequence Challenge", description: "Вразіть мішені A → B → C по черзі ({n})",
  },
  special: {
    code: "special", kind: "special", target: 1, scales: true, reward: "extraBall",
    title: "Special Challenge", description: "Влучте в засвічену зірку Special ({n})",
  },
  sling: {
    code: "sling", kind: "slings", target: 12, scales: true, reward: "none",
    title: "Slingshot Challenge", description: "Відбийте кульку слінгшотами {n} разів",
  },
};

/** Goal of a mission in a cycle (1-based). */
export const pbMissionTarget = (def: PbMissionDef, cycle: number): number =>
  def.scales ? def.target * Math.max(1, cycle) : def.target;

export const pbMissionText = (def: PbMissionDef, cycle = 1): string =>
  def.description.replace("{n}", String(pbMissionTarget(def, cycle)));
