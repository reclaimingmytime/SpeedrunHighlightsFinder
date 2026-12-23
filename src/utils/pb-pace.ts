import type { DeathStage, MatchData, PbPaceStatus } from '../types';
import { PROGRESSION_EVENTS, STAGE_NAMES, getStageAtTime } from './progression';

export type CachedPbPace = {
  completionTime: number;
  stageTimes: Map<number, number>;
};

function getPaceKey(playerUuid: string, matchType?: number): string {
  return `${matchType ?? 'unknown'}:${playerUuid}`;
}

export function getCachedPbPaces(matches: MatchData[]): Map<string, CachedPbPace> {
  const paces = new Map<string, CachedPbPace>();

  for (const match of matches) {
    const uuid = match.result.uuid;
    const completionTime = match.result.time;
    if (match.forfeited || !uuid || !Number.isFinite(completionTime) || completionTime <= 0) continue;

    const matchType = match.type;
    const key = getPaceKey(uuid, typeof matchType === 'number' ? matchType : undefined);
    const existing = paces.get(key);
    if (existing && existing.completionTime <= completionTime) continue;

    const stageTimes = new Map<number, number>();
    for (const event of match.timelines) {
      if (event.uuid !== uuid || event.time < 0 || event.time > completionTime) continue;
      const stageIndex = PROGRESSION_EVENTS.get(event.type);
      if (stageIndex === undefined || stageIndex <= 0 || stageIndex >= STAGE_NAMES.length) continue;

      const currentTime = stageTimes.get(stageIndex);
      if (currentTime === undefined || event.time < currentTime) stageTimes.set(stageIndex, event.time);
    }

    // Keep entering the End and finishing the run as separate pace checkpoints.
    stageTimes.set(STAGE_NAMES.length, completionTime);
    paces.set(key, { completionTime, stageTimes });
  }

  return paces;
}
export function getPbPaceStatus(
  timelines: MatchData['timelines'],
  playerUuid: string,
  eventTime: number,
  stage: DeathStage,
  paces: Map<string, CachedPbPace>,
  matchType?: number,
): PbPaceStatus {
  const stageIndex = STAGE_NAMES.indexOf(stage);
  if (stageIndex < 0) return 'unknown';

  if (getStageAtTime(timelines, playerUuid, eventTime) !== stage) return 'unknown';
  const nextCheckpointIndex = stageIndex + 1;
  const pbCheckpointTime = paces.get(getPaceKey(playerUuid, matchType))?.stageTimes.get(nextCheckpointIndex);
  if (pbCheckpointTime === undefined) return 'unknown';

  return eventTime <= pbCheckpointTime ? 'on' : 'off';
}
