export const AppView = {
  Latest: 'latest',
  LatestFromHistory: 'latest-from-history',
  History: 'history',
  DragonRace: 'dragon-race',
  EndRace: 'end-race',
  Forfeits: 'forfeits',
  Fails: 'fails',
  Splits: 'splits',
  RunExtremes: 'run-extremes',
} as const;

export type AppView = (typeof AppView)[keyof typeof AppView];

const appViews = new Set<string>(Object.values(AppView));

export function isAppView(value: unknown): value is AppView {
  return typeof value === 'string' && appViews.has(value);
}

export function getAppView(value: unknown): AppView {
  if (!isAppView(value)) return AppView.Latest;
  return value;
}

export function convertToTitleCase(value: string): string {
  return value.replace(/[-_]+/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function getPageTitle(view: unknown, user: unknown): string {
  const viewTitle = isAppView(view) ? convertToTitleCase(getAppView(view)) : '';
  const prefix = typeof user === 'string' && user ? user : viewTitle;

  return prefix ? `${prefix} - MCSR Ranked Highlights` : 'MCSR Ranked Highlights';
}
