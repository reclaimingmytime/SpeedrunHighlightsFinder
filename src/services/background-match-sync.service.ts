import { Injectable, OnApplicationShutdown, OnModuleInit } from '@nestjs/common';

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
      const { matchIds } = await this.matchService.getMatchIDs();
      const recentMatchIds = matchIds.slice(0, 10);

      const results = await Promise.allSettled(recentMatchIds.map((id) => this.matchService.getMatch(id)));
      const matches = results.flatMap((result) =>
        result.status === 'fulfilled' && result.value ? [result.value] : [],
      );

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
