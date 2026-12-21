export function getSampleGitHubData(username) {
  const weeks = [];
  const baseDate = new Date("2026-01-04T00:00:00Z");
  let total = 0;

  for (let w = 0; w < 52; w++) {
    const days = [];
    for (let d = 0; d < 7; d++) {
      const dt = new Date(baseDate.getTime() + (w * 7 + d) * 86400000);
      const dateStr = dt.toISOString().slice(0, 10);
      const seed = ((w * 37 + d * 13 + 7) % 19);
      let count = 0;
      let level = 0;
      if (w >= 18 && w <= 20) {
        // Sample longest streak of 18 days
        count = 3 + ((w + d) % 4);
        level = Math.min(4, Math.ceil(count / 2));
      } else if (seed > 7) {
        count = seed - 7;
        level = count <= 2 ? 1 : count <= 5 ? 2 : count <= 8 ? 3 : 4;
      }
      total += count;
      days.push({ date: dateStr, count, level });
    }
    weeks.push(days);
  }

  return {
    isSample: true,
    username,
    stats: {
      commits: 342,
      prs: 28,
      issues: 14,
      stars: 19,
      repos: 9,
      followers: 12,
    },
    calendar: {
      totalContributions: total,
      weeks,
      currentStreak: { length: 5, start: "2026-12-27", end: "2026-12-31" },
      longestStreak: { length: 21, start: "2026-05-10", end: "2026-05-30" },
    },
    languages: [
      { name: "TypeScript", size: 42000, color: "#3178c6" },
      { name: "Vue", size: 26000, color: "#41b883" },
      { name: "JavaScript", size: 17000, color: "#f1e05a" },
      { name: "Python", size: 9000, color: "#3572A5" },
      { name: "Objective-C++", size: 6000, color: "#6866fb" },
    ],
  };
}
