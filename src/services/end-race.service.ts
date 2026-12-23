import { Injectable } from '@nestjs/common';

import type { MatchData, Timeline } from '../types';
import { getAllCachedMatchIds } from '../utils/cache';
import { getVodEventTime } from '../utils/time';
import { parseOptionalPlayers } from '../utils/validation';
import { MatchService } from './match.service';

export type EndRaceResult = {
  firstEntrant: string;
  laterEntrant: string;
  entryLeadSeconds: number;
  date: string;
  eventUnix: number;
  firstEntrantVodLink: string;
  laterEntrantVodLink: string;
};

export type EndRaceDeathFilter = '' | 'first-entrant' | 'later-entrant' | 'both' | 'none';

@Injectable()
export class EndRaceService {
  constructor(private readonly matchService: MatchService) {}

  getEndRaces(
    playersInput?: string,
    deathFilterInput?: string,
  ): {
    endRaces: EndRaceResult[];
    filterByHistory: boolean;
    deathFilter: EndRaceDeathFilter;
    players: string;
  } {
    const historyPlayers = parseOptionalPlayers(playersInput);
    const selected = new Set(historyPlayers.map((player) => player.toLowerCase()));
    const acceptedDeathFilters: EndRaceDeathFilter[] = ['first-entrant', 'later-entrant', 'both', 'none'];
    const deathFilter = acceptedDeathFilters.includes(deathFilterInput as EndRaceDeathFilter)
      ? (deathFilterInput as EndRaceDeathFilter)
      : '';
    const endRaces: EndRaceResult[] = [];

    for (const id of getAllCachedMatchIds()) {
      const match = this.matchService.getCachedMatch(id);
      if (!match) continue;

      const result = this.findEndRaceResult(match, deathFilter);
      if (!result) continue;
      if (selected.size > 0 && !selected.has(result.firstEntrant.toLowerCase())) continue;
      endRaces.push(result);
    }

    return {
      endRaces: endRaces.sort((a, b) => b.eventUnix - a.eventUnix),
      filterByHistory: selected.size > 0,
      deathFilter,
      players: historyPlayers.join(','),
    };
  }

  findEndRaceResult(match: MatchData, deathFilter: EndRaceDeathFilter = ''): EndRaceResult | null {
    if (match.forfeited || match.vod.length === 0) return null;

    const entries = this.getFirstEvents(match.timelines, ['story.enter_the_end', 'end.root']);
    const deaths = match.timelines.filter((timeline) => timeline.type === 'projectelo.timeline.death');
    const resets = this.getFirstEvents(match.timelines, ['projectelo.timeline.reset']);
    const players = match.players.filter((player) => player.nickname.trim());

    if (players.some((player) => resets.has(player.uuid))) return null;

    for (let i = 0; i < players.length; i++) {
      for (let j = i + 1; j < players.length; j++) {
        const first = players[i];
        const second = players[j];
        const firstEntry = entries.get(first.uuid);
        const secondEntry = entries.get(second.uuid);
        if (!firstEntry || !secondEntry) continue;

        let firstEntrant: typeof first;
        let laterEntrant: typeof second;
        let firstEntryTime: Timeline;
        let laterEntryTime: Timeline;

        if (firstEntry.time < secondEntry.time) {
          firstEntrant = first;
          laterEntrant = second;
          firstEntryTime = firstEntry;
          laterEntryTime = secondEntry;
        } else if (secondEntry.time < firstEntry.time) {
          firstEntrant = second;
          laterEntrant = first;
          firstEntryTime = secondEntry;
          laterEntryTime = firstEntry;
        } else {
          continue;
        }

        if (match.result.uuid !== laterEntrant.uuid) continue;

        const firstEntrantDied = deaths.some(
          (death) => death.uuid === firstEntrant.uuid && death.time >= firstEntryTime.time,
        );
        const laterEntrantDied = deaths.some(
          (death) => death.uuid === laterEntrant.uuid && death.time >= laterEntryTime.time,
        );
        if (deathFilter === 'first-entrant' && !firstEntrantDied) continue;
        if (deathFilter === 'later-entrant' && !laterEntrantDied) continue;
        if (deathFilter === 'both' && (!firstEntrantDied || !laterEntrantDied)) continue;
        if (deathFilter === 'none' && (firstEntrantDied || laterEntrantDied)) continue;

        const firstEntrantVod = match.vod.find((item) => item.uuid === firstEntrant.uuid);
        const laterEntrantVod = match.vod.find((item) => item.uuid === laterEntrant.uuid);
        if (!firstEntrantVod || !laterEntrantVod) return null;
        const { date, eventUnix } = getVodEventTime(match, laterEntryTime.time, laterEntrantVod.startsAt);
        const firstEntrantVodLink = `${firstEntrantVod.url}?t=${Math.max(0, getVodEventTime(match, firstEntryTime.time, firstEntrantVod.startsAt).vodTimestamp)}s`;
        const laterEntrantVodLink = `${laterEntrantVod.url}?t=${Math.max(0, getVodEventTime(match, laterEntryTime.time, laterEntrantVod.startsAt).vodTimestamp)}s`;

        return {
          firstEntrant: firstEntrant.nickname,
          laterEntrant: laterEntrant.nickname,
          entryLeadSeconds: (laterEntryTime.time - firstEntryTime.time) / 1000,
          date,
          eventUnix,
          firstEntrantVodLink,
          laterEntrantVodLink,
        };
      }
    }

    return null;
  }

  private getFirstEvents(timelines: Timeline[], types: string[]): Map<string, Timeline> {
    const acceptedTypes = new Set(types);
    const events = new Map<string, Timeline>();

    for (const timeline of timelines) {
      if (!acceptedTypes.has(timeline.type)) continue;
      const current = events.get(timeline.uuid);
      if (!current || timeline.time < current.time) events.set(timeline.uuid, timeline);
    }

    return events;
  }
}
