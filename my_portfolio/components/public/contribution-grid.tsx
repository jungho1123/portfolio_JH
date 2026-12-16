"use client";

import type { ContributionDay } from "@/lib/github";

// The initial HTML still contains every cell. Send only the daily values
// through the Server Component payload instead of 365 sets of DOM props.
export function ContributionGrid(props: { days: ContributionDay[] }) {
  return (
    <div className="contribution-grid">
      {props.days.map((d) => (
        <span
          key={d.date}
          className={`contribution level-${d.count === 0 ? 0 : d.count < 3 ? 1 : d.count < 6 ? 2 : d.count < 10 ? 3 : 4}`}
          title={`${d.date}: ${d.count}회`}
          aria-label={`${d.date} 공개 기여 ${d.count}회`}
        />
      ))}
    </div>
  );
}
