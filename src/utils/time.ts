import type { MatchData } from '../types';

export function formatDuration(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  const remainingSeconds = seconds % 60;
  return `${minutes}m ${String(remainingSeconds).padStart(2, '0')}s`;
}

export function formatRunDuration(seconds: number): string {
  const wholeSeconds = Math.floor(seconds);
  const minutes = Math.floor(wholeSeconds / 60);
  const remainingSeconds = wholeSeconds % 60;
  return `${minutes}:${String(remainingSeconds).padStart(2, '0')}`;
}

export function getVodEventTime(match: MatchData, eventTime: number, vodStart: number) {
  const gameStartUnix = match.date - match.result.time / 1000;
  const eventAbsoluteUnix = gameStartUnix + eventTime / 1000;
  const vodTimestamp = Math.floor(eventAbsoluteUnix - vodStart);

  const date = new Date(eventAbsoluteUnix * 1000).toLocaleString('de-DE', {
    timeZone: 'Europe/Berlin',
  });

  return { vodTimestamp, date, eventUnix: eventAbsoluteUnix };
}
