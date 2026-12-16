export type ContributionDay = { date: string; count: number };
export type GithubActivity = {
  days: ContributionDay[];
  fetchedAt: string | null;
  unavailable: boolean;
};
const refreshMs = 6 * 60 * 60_000;

export function githubRefreshDue(checkedAt: Date | null) {
  return !checkedAt || Date.now() - checkedAt.getTime() >= refreshMs;
}

export function githubActivity(
  days: ContributionDay[] | null,
  fetchedAt: Date | null,
): GithubActivity {
  return {
    days: days ?? [],
    fetchedAt:
      fetchedAt && fetchedAt.getTime() > 0 ? fetchedAt.toISOString() : null,
    unavailable: !fetchedAt || Date.now() - fetchedAt.getTime() > refreshMs * 2,
  };
}
