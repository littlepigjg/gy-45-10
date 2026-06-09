import type {
  IconMeta,
  IconUsageStats,
  IconUsageAggregated,
  UsageOverview,
  ProjectUsageStats,
  Project,
  UnusedThreshold,
} from '../types';

const MS_PER_DAY = 24 * 60 * 60 * 1000;

export function thresholdToDays(threshold: UnusedThreshold): number | null {
  switch (threshold) {
    case '7d':
      return 7;
    case '30d':
      return 30;
    case '90d':
      return 90;
    case '180d':
      return 180;
    case 'never':
      return null;
    default:
      return null;
  }
}

export function getDaysUnused(lastUsedAt: number | null, addedAt: number): number {
  const now = Date.now();
  const referenceTime = lastUsedAt || addedAt;
  return Math.floor((now - referenceTime) / MS_PER_DAY);
}

export function getProjectNamesForIcon(
  iconId: string,
  projects: Project[]
): string[] {
  return projects
    .filter((p) => p.iconIds.includes(iconId))
    .map((p) => p.name);
}

export function aggregateIconUsage(
  icons: IconMeta[],
  usageStats: Record<string, IconUsageStats>,
  projects: Project[],
  iconSizes: Record<string, number>
): IconUsageAggregated[] {
  return icons.map((icon) => {
    const stats = usageStats[icon.id] || {
      iconId: icon.id,
      spriteAddCount: 0,
      lastUsedAt: null,
      addedToProjectsAt: {},
    };
    const projectNames = getProjectNamesForIcon(icon.id, projects);
    return {
      ...icon,
      spriteAddCount: stats.spriteAddCount,
      lastUsedAt: stats.lastUsedAt,
      projectCount: projectNames.length,
      projectNames,
      sizeBytes: iconSizes[icon.id] || 0,
      daysUnused: getDaysUnused(stats.lastUsedAt, icon.addedAt),
    };
  });
}

export function sortByUsageFrequency(
  aggregated: IconUsageAggregated[],
  descending = true
): IconUsageAggregated[] {
  return [...aggregated].sort((a, b) => {
    const diff = a.spriteAddCount - b.spriteAddCount;
    if (diff !== 0) return descending ? -diff : diff;
    const aTime = a.lastUsedAt || a.addedAt;
    const bTime = b.lastUsedAt || b.addedAt;
    return descending ? bTime - aTime : aTime - bTime;
  });
}

export function sortByLastUsed(
  aggregated: IconUsageAggregated[],
  newestFirst = true
): IconUsageAggregated[] {
  return [...aggregated].sort((a, b) => {
    const aTime = a.lastUsedAt || a.addedAt;
    const bTime = b.lastUsedAt || b.addedAt;
    return newestFirst ? bTime - aTime : aTime - bTime;
  });
}

export function filterUnusedIcons(
  aggregated: IconUsageAggregated[],
  threshold: UnusedThreshold
): IconUsageAggregated[] {
  const days = thresholdToDays(threshold);
  return aggregated.filter((icon) => {
    if (days === null) {
      return icon.spriteAddCount === 0;
    }
    return icon.daysUnused >= days;
  });
}

export function filterOrphanedIcons(
  aggregated: IconUsageAggregated[]
): IconUsageAggregated[] {
  return aggregated.filter((icon) => icon.projectCount === 0);
}

export function computeOverview(
  aggregated: IconUsageAggregated[],
  projects: Project[]
): UsageOverview {
  const totalIcons = aggregated.length;
  const totalProjects = projects.length;
  const totalSpriteGenerations = aggregated.reduce(
    (sum, i) => sum + i.spriteAddCount,
    0
  );
  const totalSizeBytes = aggregated.reduce((sum, i) => sum + i.sizeBytes, 0);

  const sorted = sortByUsageFrequency(aggregated);
  const mostUsedIcon = sorted[0]?.spriteAddCount > 0 ? sorted[0] : null;
  const leastUsedIcon =
    sorted[sorted.length - 1]?.spriteAddCount === 0
      ? sorted[sorted.length - 1]
      : null;

  const unusedIcons = filterUnusedIcons(aggregated, '30d');
  const unusedSizeBytes = unusedIcons.reduce((sum, i) => sum + i.sizeBytes, 0);

  return {
    totalIcons,
    totalProjects,
    totalSpriteGenerations,
    totalSizeBytes,
    unusedIconsCount: unusedIcons.length,
    unusedSizeBytes,
    mostUsedIcon,
    leastUsedIcon,
  };
}

export function computeProjectUsageStats(
  projects: Project[],
  usageStats: Record<string, IconUsageStats>
): ProjectUsageStats[] {
  return projects.map((project) => {
    let totalSpriteAddCount = 0;
    let lastActivityAt = project.updatedAt;

    for (const iconId of project.iconIds) {
      const stats = usageStats[iconId];
      if (stats) {
        totalSpriteAddCount += stats.spriteAddCount;
        if (stats.lastUsedAt && stats.lastUsedAt > lastActivityAt) {
          lastActivityAt = stats.lastUsedAt;
        }
      }
      const addedAt = stats?.addedToProjectsAt[project.id];
      if (addedAt && addedAt > lastActivityAt) {
        lastActivityAt = addedAt;
      }
    }

    return {
      projectId: project.id,
      projectName: project.name,
      iconCount: project.iconIds.length,
      totalSpriteAddCount,
      avgSpriteAddCount:
        project.iconIds.length > 0
          ? totalSpriteAddCount / project.iconIds.length
          : 0,
      lastActivityAt,
    };
  });
}

export function buildUsageDistribution(
  aggregated: IconUsageAggregated[]
): { label: string; count: number }[] {
  const buckets = [
    { label: '从未使用', min: 0, max: 0, count: 0 },
    { label: '1-5 次', min: 1, max: 5, count: 0 },
    { label: '6-20 次', min: 6, max: 20, count: 0 },
    { label: '21-50 次', min: 21, max: 50, count: 0 },
    { label: '50+ 次', min: 51, max: Infinity, count: 0 },
  ];

  for (const icon of aggregated) {
    for (const bucket of buckets) {
      if (icon.spriteAddCount >= bucket.min && icon.spriteAddCount <= bucket.max) {
        bucket.count++;
        break;
      }
    }
  }

  return buckets.map(({ label, count }) => ({ label, count }));
}

export function buildProjectActivityData(
  projectStats: ProjectUsageStats[],
  limit = 10
): { name: string; value: number }[] {
  return [...projectStats]
    .sort((a, b) => b.totalSpriteAddCount - a.totalSpriteAddCount)
    .slice(0, limit)
    .map((p) => ({ name: p.projectName, value: p.totalSpriteAddCount }));
}

export function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}
