import { PB_MISSIONS, pbMissionText, type PbMode, type PbTableDef, type PinballGame } from "@pkg/shared";

const REWARD: Record<string, string> = {
  extraBall: "Extra Ball", bonusX: "Bonus ×+1", frenzy: "Frenzy", none: "",
};

/** The table's missions in order: done ✓, current (with progress), upcoming. */
export const MissionPanel = ({ table, mode, game }: { table: PbTableDef; mode: PbMode; game: PinballGame | null }) => {
  const cycle = mode === "mission" ? 1 : game?.missionCycle ?? 1;
  const current = game ? game.missionIndex : 0;
  const finished = !!game?.victory;
  return (
    <div className="pb-missions" aria-label="Місії столу">
      {mode !== "mission" && cycle > 1 && <p className="game-muted pb-missions__cycle">Коло місій {cycle} — цілі ×{cycle}</p>}
      <ol>
        {table.missions.map((code, i) => {
          const def = PB_MISSIONS[code]!;
          const done = finished || i < current;
          const active = !finished && i === current && !!game;
          return (
            <li key={code} className={done ? "pb-missions__done" : active ? "pb-missions__active" : ""}>
              <span aria-hidden>{done ? "✅" : active ? "▶" : "○"}</span>
              <div>
                <b>{def.title}</b>
                <small>
                  {pbMissionText(def, cycle)}
                  {REWARD[def.reward] ? ` · 🎁 ${REWARD[def.reward]}` : ""}
                  {active && game ? ` · ${Math.min(game.missionProgress, game.missionTarget)}/${game.missionTarget}` : ""}
                </small>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
};
