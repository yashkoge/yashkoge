// Fetches my public GitHub numbers for the profile cards.
// Reads GITHUB_TOKEN from the environment. Without a token it exits cleanly.
import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const dataDir = join(__dirname, 'data');
const dataFile = join(dataDir, 'github.json');
const fontFile = join(__dirname, 'fonts', 'JetBrainsMono-Regular.ttf');
const FONT_URL = 'https://github.com/JetBrains/JetBrainsMono/raw/master/fonts/ttf/JetBrainsMono-Regular.ttf';

async function ensureFont() {
  try {
    await access(fontFile);
  } catch {
    try {
      const res = await fetch(FONT_URL);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      await mkdir(dirname(fontFile), { recursive: true });
      await writeFile(fontFile, buf);
      console.log('Downloaded JetBrains Mono font.');
    } catch (err) {
      console.warn(`Could not download the font: ${err.message}`);
    }
  }
}

function streaks(days) {
  let longest = { length: 0, start: null, end: null };
  let runStart = null;
  let runLength = 0;
  for (const d of days) {
    if (d.count > 0) {
      if (!runStart) runStart = d.date;
      runLength += 1;
      if (runLength > longest.length) longest = { length: runLength, start: runStart, end: d.date };
    } else {
      runStart = null;
      runLength = 0;
    }
  }
  let current = { length: 0, start: null, end: null };
  for (let i = days.length - 1; i >= 0; i--) {
    if (days[i].count > 0) current.length += 1;
    else break;
  }
  if (current.length > 0) {
    current.end = days[days.length - 1].date;
    current.start = days[days.length - current.length].date;
  } else {
    current = { length: 0, start: null, end: null };
  }
  return { current, longest };
}

function toPercents(entries) {
  const total = entries.reduce((sum, e) => sum + e.size, 0);
  if (!total) return [];
  const ranked = [...entries].sort((a, b) => b.size - a.size).slice(0, 5);
  const raw = ranked.map((e) => ({ name: e.name, value: (e.size / total) * 100 }));
  const floors = raw.map((e) => Math.floor(e.value));
  let left = 100 - floors.reduce((sum, n) => sum + n, 0);
  const order = raw
    .map((e, i) => ({ i, frac: e.value - Math.floor(e.value) }))
    .sort((a, b) => b.frac - a.frac);
  for (const o of order) {
    if (left <= 0) break;
    floors[o.i] += 1;
    left -= 1;
  }
  return ranked.map((e, i) => ({ name: e.name, percent: floors[i] })).filter((e) => e.percent > 0);
}

async function main() {
  await ensureFont();
  const token = process.env.GITHUB_TOKEN;
  if (!token) {
    console.log('No GITHUB_TOKEN set. Skipping fetch and keeping the existing data file.');
    return;
  }
  const config = JSON.parse(await readFile(join(__dirname, 'config.json'), 'utf8'));
  const query = `
    query($login: String!) {
      user(login: $login) {
        login
        followers { totalCount }
        repositories(privacy: PUBLIC, ownerAffiliations: OWNER, isFork: false, first: 100, orderBy: { field: PUSHED_AT, direction: DESC }) {
          totalCount
          nodes {
            name
            stargazerCount
            primaryLanguage { name }
            languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
              edges { size node { name } }
            }
          }
        }
        contributionsCollection {
          totalCommitContributions
          totalPullRequestContributions
          totalIssueContributions
          contributionCalendar {
            totalContributions
            weeks {
              contributionDays { date contributionCount weekday }
            }
          }
        }
      }
    }
  `;
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      'User-Agent': 'yashkoge-profile-cards',
    },
    body: JSON.stringify({ query, variables: { login: config.username } }),
  });
  const payload = await res.json();
  if (!res.ok || payload.errors) {
    throw new Error(`GitHub API error: ${JSON.stringify(payload.errors || payload).slice(0, 500)}`);
  }
  const user = payload.data.user;
  const repos = user.repositories.nodes || [];

  const langMap = new Map();
  let stars = 0;
  for (const repo of repos) {
    stars += repo.stargazerCount || 0;
    for (const edge of repo.languages?.edges || []) {
      const name = edge.node.name;
      langMap.set(name, (langMap.get(name) || 0) + edge.size);
    }
  }
  const languages = toPercents([...langMap].map(([name, size]) => ({ name, size })));

  const weeks = user.contributionsCollection.contributionCalendar.weeks.map((w) =>
    w.contributionDays.map((d) => ({ date: d.date, count: d.contributionCount, weekday: d.weekday }))
  );
  const days = weeks.flat().sort((a, b) => a.date.localeCompare(b.date));
  const { current, longest } = streaks(days);

  const data = {
    sample: false,
    fetchedAt: new Date().toISOString(),
    username: user.login,
    stats: {
      commits: user.contributionsCollection.totalCommitContributions,
      prs: user.contributionsCollection.totalPullRequestContributions,
      issues: user.contributionsCollection.totalIssueContributions,
      stars,
      repos: user.repositories.totalCount,
    },
    languages,
    contributions: {
      total: user.contributionsCollection.contributionCalendar.totalContributions,
      weeks,
      current,
      longest,
    },
  };
  await mkdir(dataDir, { recursive: true });
  await writeFile(dataFile, JSON.stringify(data, null, 2));
  console.log(`Wrote ${dataFile}`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
