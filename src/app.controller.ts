import { Controller, Get, Query, Render, Req } from '@nestjs/common';
import type { Request } from 'express';

import { AppView } from './utils/app-view';
import { FailsService } from './services/fails.service';
import { DragonRaceService } from './services/dragon-race.service';
import { EndRaceService } from './services/end-race.service';
import { PlayerService } from './services/player.service';
import { OpponentForfeitService } from './services/opponent-forfeit.service';
import { SplitsService } from './services/splits.service';
import { VodService } from './services/vod.service';
import { RunExtremesService } from './services/run-extremes.service';
import { MAX_SEASON, MIN_SEASON } from './utils/validation';

@Controller()
export class AppController {
  constructor(
    private readonly vodService: VodService,
    private readonly playerService: PlayerService,
    private readonly dragonRaceService: DragonRaceService,
    private readonly endRaceService: EndRaceService,
    private readonly opponentForfeitService: OpponentForfeitService,
    private readonly failsService: FailsService,
    private readonly splitsService: SplitsService,
    private readonly runExtremesService: RunExtremesService,
  ) {}

  @Get()
  @Render('index')
  async root(
    @Query('user') user?: string,
    @Query('before') before?: number,
    @Query('season') season?: number,
    @Query('view') view?: string,
    @Query('stage') stage?: string,
    @Query('rank') rank?: string,
    @Query('type') type?: string,
    @Query('seedType') seedType?: string,
    @Query('players') players?: string,
    @Query('pbPaceOnly') pbPaceOnly?: string,
    @Query('deathFilter') deathFilter?: string,
    @Req() req?: Request,
  ) {
    if (view === AppView.History || view === AppView.LatestFromHistory) {
      return {
        view,
        season,
        minSeason: MIN_SEASON,
        maxSeason: MAX_SEASON,
      };
    }

    if (view === AppView.DragonRace) {
      const result = this.dragonRaceService.getDragonRaceConditions(players);

      return {
        view,
        dragonRaceConditions: result.dragonRaceConditions,
        filterByHistory: result.filterByHistory,
        players: result.players,
      };
    }

    if (view === AppView.EndRace) {
      const result = this.endRaceService.getEndRaces(players, deathFilter);

      return {
        view,
        endRaces: result.endRaces,
        filterByHistory: result.filterByHistory,
        deathFilter: result.deathFilter,
        players: result.players,
      };
    }

    if (view === AppView.Forfeits) {
      const result = this.opponentForfeitService.getOpponentForfeits(stage, players, pbPaceOnly);

      return {
        view,
        stages: this.opponentForfeitService.stages,
        selectedStage: result.selectedStage,
        opponentForfeits: result.opponentForfeits,
        filterByHistory: result.filterByHistory,
        pbPaceOnly: result.pbPaceOnly,
        players: result.players,
      };
    }

    if (view === AppView.Fails) {
      const result = this.failsService.getFails(stage, rank, type, seedType, pbPaceOnly);

      return {
        view: AppView.Fails,
        stages: this.failsService.stages,
        ranks: this.failsService.ranks,
        failTypes: this.failsService.failTypes,
        selectedStage: result.selectedStage,
        selectedRank: result.selectedRank,
        selectedType: result.selectedType,
        failCounts: result.counts,
        fails: result.fails,
        seedTypes: result.seedTypes,
        selectedSeedType: result.selectedSeedType,
        pbPaceOnly: result.pbPaceOnly,
      };
    }

    if (view === AppView.Splits) {
      this.splitsService.ensureSplitsUpToDate();

      return { view };
    }

    if (view === AppView.RunExtremes) {
      const result = this.runExtremesService.getRunExtremes(players);

      return {
        view,
        runExtremes: result.runExtremes,
        filterByHistory: result.filterByHistory,
        players: result.players,
      };
    }

    const includeOpponent = req?.cookies?.includeOpponent === 'true';

    const { allVods, lastMatchId, parsedSeason, expiredMatchesMessage, canonicalUser } = await this.vodService.getVods(
      user,
      before,
      season,
      includeOpponent,
    );

    return {
      view: AppView.Latest,
      user: user ?? '',
      canonicalUser,
      before,
      includeOpponent,
      vods: allVods,
      lastMatchId,
      season: parsedSeason,
      minSeason: MIN_SEASON,
      maxSeason: MAX_SEASON,
      expiredMatchesMessage,
    };
  }

  @Get('api/latest')
  async latest(
    @Query('players') players?: string,
    @Query('season') season?: number,
    @Query('includeOpponent') includeOpponent?: string,
    @Query('before') before?: number,
  ) {
    const response = await this.vodService.getVodsForPlayers(players, season, includeOpponent === 'true', before);

    return {
      vods: response.allVods,
      notFound: response.notFound,
      pagination: response.pagination,
    };
  }

  @Get('api/lastPublicMatches')
  lastPublicMatches(@Query('players') players?: string) {
    return this.playerService.getLastPublicMatchesForPlayers(players);
  }

  @Get('api/splits')
  splits(@Req() req: Request) {
    // Intentionally read-only: sorting, paging and filtering must not rebuild cached_splits.
    return this.splitsService.getDataTablePage(req.query);
  }
}
