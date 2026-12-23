import { Injectable } from '@nestjs/common';

import type { MatchData } from '../types';
import { getAllCachedMatchIds } from '../utils/cache';
import { formatRunDuration, getVodEventTime } from '../utils/time';
import { parseOptionalPlayers } from '../utils/validation';
import { MatchService } from './match.service';

export type RunRecord = {
  matchId: number;
  durationSeconds: number;
  duration: string;
  date: string;
  eventUnix: number;
  startVodLink: string;
  endVodLink: string;
};

export type PlayerRunExtremes = {
  player: string;
  fastest: RunRecord;
  slowest: RunRecord;
};

@Injectable()
export class RunExtremesService {
  constructor(private readonly matchService: MatchService) {}

  getRunExtremes(playersInput?: string): {
    players: string;
    runExtremes: PlayerRunExtremes[];
    filterByHistory: boolean;
  } {
    const selectedPlayers = parseOptionalPlayers(playersInput);
    const selected = new Set(selectedPlayers.map((player) => player.toLowerCase()));
    const extremes = new Map<string, { player: string; fastest: RunRecord; slowest: RunRecord }>();

    for (const id of getAllCachedMatchIds()) {
      const match = this.matchService.getCachedMatch(id);
      if (!this.isCompletedRun(match)) continue;

      const winnerUuid = match.result.uuid;
      const winner = match.players.find((player) => player.uuid === winnerUuid);
      if (!winner?.nickname) continue;

      const nickname = winner.nickname.trim();
      const key = nickname.toLowerCase();
      if (key === '[ranked bot]' || (selected.size > 0 && !selected.has(key))) continue;

      const vod = match.vod.find((item) => item.uuid === winnerUuid);
      if (!vod) continue;

      const durationSeconds = match.result.time / 1000;
      const start = getVodEventTime(match, 0, vod.startsAt);
      const end = getVodEventTime(match, match.result.time, vod.startsAt);
      const record: RunRecord = {
        matchId: match.id,
        durationSeconds,
        duration: formatRunDuration(durationSeconds),
        date: end.date,
        eventUnix: end.eventUnix,
        startVodLink: `${vod.url}?t=${Math.max(0, start.vodTimestamp)}s`,
        endVodLink: `${vod.url}?t=${Math.max(0, end.vodTimestamp)}s`,
      };

      const existing = extremes.get(key);
      if (!existing) {
        extremes.set(key, { player: nickname, fastest: record, slowest: record });
        continue;
      }

      if (record.durationSeconds < existing.fastest.durationSeconds) existing.fastest = record;
      if (record.durationSeconds > existing.slowest.durationSeconds) existing.slowest = record;
    }

    return {
      players: selectedPlayers.join(','),
      filterByHistory: selected.size > 0,
      runExtremes: Array.from(extremes.values()).sort((a, b) => a.player.localeCompare(b.player)),
    };
  }

  private isCompletedRun(match: MatchData | null): match is MatchData {
    return Boolean(
      match &&
      !match.forfeited &&
      typeof match.result.uuid === 'string' &&
      Number.isFinite(match.result.time) &&
      match.result.time > 0 &&
      Array.isArray(match.players) &&
      Array.isArray(match.vod),
    );
  }
}
