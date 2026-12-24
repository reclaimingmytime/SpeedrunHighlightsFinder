import { Injectable, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';

import type { MatchData } from '../types';
import { MatchService } from './match.service';
import { SplitsService } from './splits.service';

const BACKGROUND_SYNC_INTERVAL_MS = 60_000;

@Injectable()
export class BackgroundMatchSyncService implements OnModuleInit, OnApplicationShutdown {
  private syncTimer?: NodeJS.Timeout;

  private isSyncing = false;

  constructor(
    private readonly matchService: MatchService,
    private readonly splitsService: SplitsService = undefined as unknown as SplitsService,
  ) {}

  onModuleInit(): void {
    if (process.env.BACKGROUND_MATCH_SYNC_ENABLED !== 'true') {
      return;
    }

    void this.syncNow();
    this.syncTimer = setInterval(() => {
      void this.syncNow();
    }, BACKGROUND_SYNC_INTERVAL_MS);
  }

  onApplicationShutdown(): void {
    if (this.syncTimer) {
      clearInterval(this.syncTimer);
    }
  }

  async syncNow(): Promise<void> {
    if (this.isSyncing) {
      return;
    }

    this.isSyncing = true;

    try {
      const matches: MatchData[] = [];
      let before: number | undefined;
      let reachedCachedMatch = false;
      let hasMorePages = true;

      while (hasMorePages) {
        const { lastMatchId, matchIds } = await this.matchService.getMatchIDs(undefined, before);
        const uncachedMatchIds: number[] = [];

        for (const id of matchIds) {
          if (this.matchService.getCachedMatch(id)) {
            reachedCachedMatch = true;
            break;
          }

          uncachedMatchIds.push(id);
        }

        const results = await Promise.allSettled(uncachedMatchIds.map((id) => this.matchService.getMatch(id)));
        matches.push(
          ...results.flatMap((result) => (result.status === 'fulfilled' && result.value ? [result.value] : [])),
        );

        if (reachedCachedMatch || lastMatchId === undefined) {
          hasMorePages = false;
        } else if (before !== undefined && lastMatchId >= before) {
          console.error('Background match sync stopped because match pagination did not advance.', {
            before,
            lastMatchId,
          });
          hasMorePages = false;
        } else {
          before = lastMatchId;
        }
      }

      if (this.splitsService && matches.length > 0) {
        this.splitsService.syncSplitsForMatches(matches);
      }

      this.splitsService?.ensureSplitsUpToDate();
    } catch (error) {
      console.error('Background match sync failed.', error);
    } finally {
      this.isSyncing = false;
    }
  }
}
