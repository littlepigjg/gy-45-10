import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  BarChart3,
  TrendingUp,
  TrendingDown,
  Package,
  FolderKanban,
  Zap,
  HardDrive,
  Clock,
  Calendar,
  Trash2,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  Trophy,
  AlertTriangle,
  Check,
  Image as ImageIcon,
  Filter,
  ArrowUpDown,
  X,
} from 'lucide-react';
import { useAppStore } from '@/store/useAppStore';
import { useToast } from '@/components/Toast';
import { cn, formatDate } from '@/utils';
import type { IconUsageAggregated, UnusedThreshold } from '@/types';
import {
  aggregateIconUsage,
  sortByUsageFrequency,
  sortByLastUsed,
  filterUnusedIcons,
  filterOrphanedIcons,
  computeOverview,
  computeProjectUsageStats,
  buildUsageDistribution,
  buildProjectActivityData,
  formatBytes,
  thresholdToDays,
} from '@/services/usageStats';
import { getIconDataUrl } from '@/utils/db';

type TabKey = 'overview' | 'ranking' | 'cleanup';
type SortKey = 'frequency' | 'lastUsed' | 'size' | 'name';

const UNUSED_OPTIONS: { value: UnusedThreshold; label: string }[] = [
  { value: '7d', label: '7 天未使用' },
  { value: '30d', label: '30 天未使用' },
  { value: '90d', label: '90 天未使用' },
  { value: '180d', label: '180 天未使用' },
  { value: 'never', label: '从未使用' },
];

export default function Statistics() {
  const toast = useToast();
  const {
    icons,
    projects,
    usageStats,
    getIconSize,
    batchRemoveIcons,
  } = useAppStore();

  const [activeTab, setActiveTab] = useState<TabKey>('overview');
  const [iconSizes, setIconSizes] = useState<Record<string, number>>({});
  const [iconPreviews, setIconPreviews] = useState<Record<string, string>>({});
  const [isLoadingSizes, setIsLoadingSizes] = useState(false);
  const [unusedThreshold, setUnusedThreshold] = useState<UnusedThreshold>('30d');
  const [onlyOrphans, setOnlyOrphans] = useState(false);
  const [rankingSort, setRankingSort] = useState<SortKey>('frequency');
  const [rankingSortDesc, setRankingSortDesc] = useState(true);
  const [selectedCleanupIds, setSelectedCleanupIds] = useState<Set<string>>(new Set());
  const [expandedRank, setExpandedRank] = useState<string | null>(null);
  const [previewLoadingId, setPreviewLoadingId] = useState<string | null>(null);

  const loadSizes = useCallback(async () => {
    setIsLoadingSizes(true);
    const sizes: Record<string, number> = {};
    for (const icon of icons) {
      try {
        sizes[icon.id] = await getIconSize(icon.id);
      } catch {
        sizes[icon.id] = 0;
      }
    }
    setIconSizes(sizes);
    setIsLoadingSizes(false);
  }, [icons, getIconSize]);

  useEffect(() => {
    loadSizes();
  }, [loadSizes]);

  const loadIconPreview = useCallback(async (iconId: string) => {
    if (iconPreviews[iconId]) return;
    setPreviewLoadingId(iconId);
    try {
      const dataUrl = await getIconDataUrl(iconId);
      if (dataUrl) {
        setIconPreviews((prev) => ({ ...prev, [iconId]: dataUrl }));
      }
    } catch {
      /* ignore */
    } finally {
      setPreviewLoadingId(null);
    }
  }, [iconPreviews]);

  const aggregated = useMemo(
    () => aggregateIconUsage(icons, usageStats, projects, iconSizes),
    [icons, usageStats, projects, iconSizes]
  );

  const overview = useMemo(() => computeOverview(aggregated, projects), [aggregated, projects]);
  const projectStats = useMemo(() => computeProjectUsageStats(projects, usageStats), [projects, usageStats]);
  const usageDistribution = useMemo(() => buildUsageDistribution(aggregated), [aggregated]);
  const projectActivity = useMemo(() => buildProjectActivityData(projectStats), [projectStats]);

  const rankedIcons = useMemo(() => {
    let list = [...aggregated];
    switch (rankingSort) {
      case 'frequency':
        list = sortByUsageFrequency(list, rankingSortDesc);
        break;
      case 'lastUsed':
        list = sortByLastUsed(list, rankingSortDesc);
        break;
      case 'size':
        list = list.sort((a, b) => (rankingSortDesc ? b.sizeBytes - a.sizeBytes : a.sizeBytes - b.sizeBytes));
        break;
      case 'name':
        list = list.sort((a, b) => (rankingSortDesc ? b.name.localeCompare(a.name) : a.name.localeCompare(b.name)));
        break;
    }
    return list;
  }, [aggregated, rankingSort, rankingSortDesc]);

  const cleanupList = useMemo(() => {
    let list = filterUnusedIcons(aggregated, unusedThreshold);
    if (onlyOrphans) {
      list = filterOrphanedIcons(list);
    }
    return sortByLastUsed(list, false);
  }, [aggregated, unusedThreshold, onlyOrphans]);

  const cleanupSizeTotal = useMemo(
    () => cleanupList.reduce((sum, i) => sum + i.sizeBytes, 0),
    [cleanupList]
  );

  const selectedCleanupSize = useMemo(() => {
    let total = 0;
    for (const id of selectedCleanupIds) {
      const icon = cleanupList.find((i) => i.id === id);
      if (icon) total += icon.sizeBytes;
    }
    return total;
  }, [selectedCleanupIds, cleanupList]);

  const toggleRankingSort = (key: SortKey) => {
    if (rankingSort === key) {
      setRankingSortDesc(!rankingSortDesc);
    } else {
      setRankingSort(key);
      setRankingSortDesc(true);
    }
  };

  const handleCleanupSelected = async () => {
    if (selectedCleanupIds.size === 0) return;
    const msg = `确定要清理选中的 ${selectedCleanupIds.size} 个图标吗？这将释放约 ${formatBytes(selectedCleanupSize)} 存储空间，操作不可撤销。`;
    if (!confirm(msg)) return;
    await batchRemoveIcons([...selectedCleanupIds]);
    setSelectedCleanupIds(new Set());
    toast.showSuccess(`已清理 ${selectedCleanupIds.size} 个图标，释放 ${formatBytes(selectedCleanupSize)}`);
  };

  const handleCleanupAll = async () => {
    if (cleanupList.length === 0) return;
    const msg = `确定要清理所有 ${cleanupList.length} 个闲置图标吗？这将释放约 ${formatBytes(cleanupSizeTotal)} 存储空间，操作不可撤销。`;
    if (!confirm(msg)) return;
    await batchRemoveIcons(cleanupList.map((i) => i.id));
    setSelectedCleanupIds(new Set());
    toast.showSuccess(`已清理 ${cleanupList.length} 个图标，释放 ${formatBytes(cleanupSizeTotal)}`);
  };

  const toggleSelectCleanup = (id: string) => {
    setSelectedCleanupIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAllCleanup = () => {
    if (selectedCleanupIds.size === cleanupList.length) {
      setSelectedCleanupIds(new Set());
    } else {
      setSelectedCleanupIds(new Set(cleanupList.map((i) => i.id)));
    }
  };

  return (
    <div className="h-full flex flex-col">
      <header className="shrink-0 px-6 py-4 border-b border-ink-700/50 flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <BarChart3 className="w-5 h-5 text-neon-cyan" />
            使用统计中心
          </h2>
          <p className="text-sm text-slate-500 mt-0.5">
            跨项目追踪图标使用频率，识别闲置资源并释放存储空间
          </p>
        </div>
        <button onClick={loadSizes} className="btn btn-secondary" disabled={isLoadingSizes}>
          <RefreshCw className={cn('w-4 h-4', isLoadingSizes && 'animate-spin')} />
          刷新统计
        </button>
      </header>

      <div className="shrink-0 border-b border-ink-700/50 px-6">
        <nav className="flex gap-1">
          {[
            { key: 'overview' as TabKey, label: '统计概览', icon: BarChart3 },
            { key: 'ranking' as TabKey, label: '使用排行榜', icon: Trophy },
            { key: 'cleanup' as TabKey, label: '闲置清理', icon: Trash2 },
          ].map(({ key, label, icon: Icon }) => (
            <button
              key={key}
              onClick={() => setActiveTab(key)}
              className={cn(
                'flex items-center gap-2 px-4 py-3 text-sm font-medium border-b-2 transition-all',
                activeTab === key
                  ? 'text-neon-cyan border-neon-cyan'
                  : 'text-slate-400 border-transparent hover:text-slate-200 hover:border-ink-600'
              )}
            >
              <Icon className="w-4 h-4" />
              {label}
            </button>
          ))}
        </nav>
      </div>

      <div className="flex-1 overflow-y-auto scrollbar-thin p-6">
        {activeTab === 'overview' && (
          <OverviewTab
            overview={overview}
            usageDistribution={usageDistribution}
            projectActivity={projectActivity}
            isLoading={isLoadingSizes}
          />
        )}
        {activeTab === 'ranking' && (
          <RankingTab
            icons={rankedIcons}
            rankingSort={rankingSort}
            rankingSortDesc={rankingSortDesc}
            onToggleSort={toggleRankingSort}
            expandedId={expandedRank}
            onToggleExpand={(id) => setExpandedRank(expandedRank === id ? null : id)}
            iconPreviews={iconPreviews}
            onLoadPreview={loadIconPreview}
            previewLoadingId={previewLoadingId}
          />
        )}
        {activeTab === 'cleanup' && (
          <CleanupTab
            icons={cleanupList}
            threshold={unusedThreshold}
            onThresholdChange={setUnusedThreshold}
            onlyOrphans={onlyOrphans}
            onOnlyOrphansChange={setOnlyOrphans}
            selectedIds={selectedCleanupIds}
            onToggleSelect={toggleSelectCleanup}
            onToggleSelectAll={toggleSelectAllCleanup}
            totalSize={cleanupSizeTotal}
            selectedSize={selectedCleanupSize}
            onCleanupSelected={handleCleanupSelected}
            onCleanupAll={handleCleanupAll}
            iconPreviews={iconPreviews}
            onLoadPreview={loadIconPreview}
            previewLoadingId={previewLoadingId}
          />
        )}
      </div>
    </div>
  );
}

function OverviewTab({
  overview,
  usageDistribution,
  projectActivity,
  isLoading,
}: {
  overview: ReturnType<typeof computeOverview>;
  usageDistribution: ReturnType<typeof buildUsageDistribution>;
  projectActivity: ReturnType<typeof buildProjectActivityData>;
  isLoading: boolean;
}) {
  const statCards = [
    {
      label: '图标总数',
      value: overview.totalIcons,
      icon: Package,
      color: 'text-neon-cyan',
      bg: 'bg-neon-cyan/10',
      border: 'border-neon-cyan/30',
    },
    {
      label: '项目数量',
      value: overview.totalProjects,
      icon: FolderKanban,
      color: 'text-neon-lime',
      bg: 'bg-neon-lime/10',
      border: 'border-neon-lime/30',
    },
    {
      label: '累计精灵图生成',
      value: overview.totalSpriteGenerations,
      icon: Zap,
      color: 'text-neon-amber',
      bg: 'bg-neon-amber/10',
      border: 'border-neon-amber/30',
    },
    {
      label: '存储占用',
      value: formatBytes(overview.totalSizeBytes),
      icon: HardDrive,
      color: 'text-violet-400',
      bg: 'bg-violet-500/10',
      border: 'border-violet-500/30',
    },
    {
      label: '闲置图标 (30天)',
      value: overview.unusedIconsCount,
      sub: formatBytes(overview.unusedSizeBytes),
      icon: Clock,
      color: 'text-rose-400',
      bg: 'bg-rose-500/10',
      border: 'border-rose-500/30',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
        {statCards.map((card) => (
          <div
            key={card.label}
            className={cn(
              'card p-4 border',
              card.border
            )}
          >
            <div className="flex items-center gap-3 mb-3">
              <div className={cn('w-9 h-9 rounded-lg flex items-center justify-center', card.bg)}>
                <card.icon className={cn('w-5 h-5', card.color)} />
              </div>
              <span className="text-xs text-slate-400">{card.label}</span>
            </div>
            <div className={cn('text-2xl font-bold', card.color)}>
              {isLoading ? '...' : card.value}
            </div>
            {card.sub && (
              <div className="text-xs text-slate-500 mt-1">可释放 {card.sub}</div>
            )}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card p-5">
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-neon-cyan" />
            使用频率分布
          </h3>
          <BarChart data={usageDistribution} color="#22d3ee" height={180} />
        </div>

        <div className="card p-5">
          <h3 className="text-sm font-semibold text-white mb-4 flex items-center gap-2">
            <FolderKanban className="w-4 h-4 text-neon-lime" />
            项目活跃度 (精灵图生成次数)
          </h3>
          {projectActivity.length === 0 ? (
            <div className="h-[180px] flex items-center justify-center text-slate-500 text-sm">
              暂无项目数据
            </div>
          ) : (
            <BarChart
              data={projectActivity.map((p) => ({ label: p.name, count: p.value }))}
              color="#a3e635"
              height={180}
              horizontal
            />
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="card p-5">
          <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
            <Trophy className="w-4 h-4 text-neon-amber" />
            最常用图标
          </h3>
          {overview.mostUsedIcon ? (
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-lg bg-neon-amber/10 border border-neon-amber/30 flex items-center justify-center">
                <Zap className="w-7 h-7 text-neon-amber" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="font-semibold text-white truncate">{overview.mostUsedIcon.name}</div>
                <div className="text-sm text-slate-400 mt-0.5">
                  被添加到精灵图 <span className="text-neon-amber font-mono font-bold">{overview.mostUsedIcon.spriteAddCount}</span> 次
                </div>
                <div className="text-xs text-slate-500 mt-1">
                  归属 {overview.mostUsedIcon.projectCount} 个项目
                  {overview.mostUsedIcon.lastUsedAt && ` · 最后使用 ${formatDate(overview.mostUsedIcon.lastUsedAt)}`}
                </div>
              </div>
            </div>
          ) : (
            <div className="h-20 flex items-center justify-center text-slate-500 text-sm">
              暂无使用记录
            </div>
          )}
        </div>

        <div className="card p-5">
          <h3 className="text-sm font-semibold text-white mb-3 flex items-center gap-2">
            <TrendingDown className="w-4 h-4 text-rose-400" />
            最久闲置图标
          </h3>
          {overview.leastUsedIcon ? (
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-lg bg-rose-500/10 border border-rose-500/30 flex items-center justify-center">
                <AlertTriangle className="w-7 h-7 text-rose-400" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="font-semibold text-white truncate">{overview.leastUsedIcon.name}</div>
                <div className="text-sm text-slate-400 mt-0.5">
                  闲置 <span className="text-rose-400 font-mono font-bold">{overview.leastUsedIcon.daysUnused}</span> 天 · 从未被使用
                </div>
                <div className="text-xs text-slate-500 mt-1">
                  占用 {formatBytes(overview.leastUsedIcon.sizeBytes)}
                  {overview.leastUsedIcon.projectCount > 0
                    ? ` · 归属 ${overview.leastUsedIcon.projectCount} 个项目`
                    : ' · 无项目归属'}
                </div>
              </div>
            </div>
          ) : (
            <div className="h-20 flex items-center justify-center text-slate-500 text-sm">
              暂无闲置图标
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function BarChart({
  data,
  color,
  height = 200,
  horizontal = false,
}: {
  data: { label: string; count: number }[];
  color: string;
  height?: number;
  horizontal?: boolean;
}) {
  const max = Math.max(...data.map((d) => d.count), 1);

  if (horizontal) {
    return (
      <div className="space-y-2" style={{ minHeight: height }}>
        {data.map((item) => (
          <div key={item.label} className="flex items-center gap-3">
            <div className="w-20 text-xs text-slate-400 truncate shrink-0 text-right">
              {item.label}
            </div>
            <div className="flex-1 h-5 bg-ink-900/50 rounded overflow-hidden">
              <div
                className="h-full rounded transition-all duration-500"
                style={{
                  width: `${(item.count / max) * 100}%`,
                  backgroundColor: color,
                  opacity: 0.8,
                }}
              />
            </div>
            <div className="w-10 text-xs font-mono text-slate-300 shrink-0">
              {item.count}
            </div>
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="flex items-end gap-2" style={{ height }}>
      {data.map((item) => {
        const pct = (item.count / max) * 100;
        return (
          <div key={item.label} className="flex-1 flex flex-col items-center gap-2 h-full justify-end">
            <div className="text-xs font-mono text-slate-300">{item.count}</div>
            <div
              className="w-full rounded-t transition-all duration-500 relative group"
              style={{
                height: `${Math.max(pct, item.count > 0 ? 4 : 0)}%`,
                backgroundColor: color,
                opacity: 0.75,
              }}
            >
              <div className="absolute inset-x-0 bottom-full mb-2 text-center opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                <div className="inline-block bg-ink-900 border border-ink-600 rounded px-2 py-1 text-xs text-slate-200 whitespace-nowrap">
                  {item.label}: {item.count}
                </div>
              </div>
            </div>
            <div className="text-[10px] text-slate-500 truncate w-full text-center">
              {item.label}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function RankingTab({
  icons,
  rankingSort,
  rankingSortDesc,
  onToggleSort,
  expandedId,
  onToggleExpand,
  iconPreviews,
  onLoadPreview,
  previewLoadingId,
}: {
  icons: IconUsageAggregated[];
  rankingSort: SortKey;
  rankingSortDesc: boolean;
  onToggleSort: (key: SortKey) => void;
  expandedId: string | null;
  onToggleExpand: (id: string) => void;
  iconPreviews: Record<string, string>;
  onLoadPreview: (id: string) => void;
  previewLoadingId: string | null;
}) {
  return (
    <div className="space-y-4">
      <div className="card overflow-hidden">
        <div className="border-b border-ink-700/50">
          <div className="grid grid-cols-[80px_1fr] md:grid-cols-[80px_120px_1fr_200px_120px] items-center px-4 py-2.5 bg-ink-800/50 text-xs font-medium text-slate-400">
            <div>排名</div>
            <div className="hidden md:block">
              <button
                onClick={() => onToggleSort('frequency')}
                className="flex items-center gap-1 hover:text-slate-200 w-full justify-end pr-2"
              >
                使用次数
                <SortIndicator active={rankingSort === 'frequency'} desc={rankingSortDesc} />
              </button>
            </div>
            <div>图标名称</div>
            <div className="hidden md:flex items-center gap-1">
              <button onClick={() => onToggleSort('lastUsed')} className="flex items-center gap-1 hover:text-slate-200">
                最后使用
                <SortIndicator active={rankingSort === 'lastUsed'} desc={rankingSortDesc} />
              </button>
            </div>
            <div className="hidden md:flex items-center gap-1 justify-end pr-2">
              <button onClick={() => onToggleSort('size')} className="flex items-center gap-1 hover:text-slate-200">
                大小
                <SortIndicator active={rankingSort === 'size'} desc={rankingSortDesc} />
              </button>
            </div>
            <div className="hidden" />
          </div>
        </div>

        <div className="max-h-[600px] overflow-y-auto scrollbar-thin">
          {icons.length === 0 ? (
            <div className="py-16 text-center text-slate-500 text-sm">暂无图标数据</div>
          ) : (
            icons.map((icon, index) => (
              <div key={icon.id}>
                <div
                  onClick={() => onToggleExpand(icon.id)}
                  className={cn(
                    'grid grid-cols-[80px_1fr] md:grid-cols-[80px_120px_1fr_200px_120px] items-center px-4 py-3 border-b border-ink-700/30 cursor-pointer transition-colors hover:bg-white/[0.02]',
                    expandedId === icon.id && 'bg-neon-cyan/[0.03]'
                  )}
                >
                  <div className="flex items-center gap-2">
                    {index < 3 ? (
                      <span
                        className={cn(
                          'w-6 h-6 rounded flex items-center justify-center text-xs font-bold',
                          index === 0 && 'bg-neon-amber/20 text-neon-amber',
                          index === 1 && 'bg-slate-400/20 text-slate-300',
                          index === 2 && 'bg-amber-700/30 text-amber-500',
                        )}
                      >
                        {index + 1}
                      </span>
                    ) : (
                      <span className="w-6 text-center text-xs text-slate-500 font-mono">{index + 1}</span>
                    )}
                    {expandedId === icon.id ? (
                      <ChevronUp className="w-3 h-3 text-slate-500" />
                    ) : (
                      <ChevronDown className="w-3 h-3 text-slate-500" />
                    )}
                  </div>
                  <div className="hidden md:block text-right pr-2">
                    <span className="text-sm font-mono font-bold text-neon-cyan">{icon.spriteAddCount}</span>
                    <span className="text-xs text-slate-500 ml-1">次</span>
                  </div>
                  <div className="min-w-0 flex items-center gap-2">
                    <ImageIcon className="w-4 h-4 text-slate-500 shrink-0" />
                    <span className="text-sm text-slate-200 truncate font-mono">{icon.name}</span>
                    <span className="md:hidden text-xs font-mono text-neon-cyan ml-auto">
                      {icon.spriteAddCount}次
                    </span>
                  </div>
                  <div className="hidden md:block text-xs text-slate-400 font-mono">
                    {icon.lastUsedAt ? (
                      <>
                        <Clock className="w-3 h-3 inline mr-1 text-slate-500" />
                        {formatDate(icon.lastUsedAt)}
                      </>
                    ) : (
                      <span className="text-rose-400">从未使用</span>
                    )}
                  </div>
                  <div className="hidden md:block text-right pr-2 text-sm text-slate-300 font-mono">
                    {formatBytes(icon.sizeBytes)}
                  </div>
                </div>
                {expandedId === icon.id && (
                  <div className="px-4 py-4 bg-ink-800/30 border-b border-ink-700/30 grid grid-cols-1 md:grid-cols-[140px_1fr] gap-4">
                    <div
                      className="w-[140px] h-[140px] checkerboard rounded-lg flex items-center justify-center overflow-hidden"
                      onMouseEnter={() => onLoadPreview(icon.id)}
                    >
                      {iconPreviews[icon.id] ? (
                        <img src={iconPreviews[icon.id]} alt={icon.name} className="max-w-full max-h-full object-contain" />
                      ) : previewLoadingId === icon.id ? (
                        <RefreshCw className="w-6 h-6 text-slate-500 animate-spin" />
                      ) : (
                        <ImageIcon className="w-10 h-10 text-slate-600" />
                      )}
                    </div>
                    <div className="space-y-2 text-sm">
                      <InfoRow label="原始文件名" value={icon.originalName} mono />
                      <InfoRow
                        label="尺寸"
                        value={`${icon.width} × ${icon.height} px`}
                        mono
                      />
                      <InfoRow label="添加时间" value={formatDate(icon.addedAt)} mono />
                      <InfoRow
                        label="项目归属"
                        value={
                          icon.projectCount > 0
                            ? `${icon.projectCount} 个项目`
                            : '无项目归属（孤立图标）'
                        }
                      />
                      {icon.projectNames.length > 0 && (
                        <div className="pt-1">
                          <div className="text-xs text-slate-500 mb-1.5">所属项目：</div>
                          <div className="flex flex-wrap gap-1.5">
                            {icon.projectNames.map((name) => (
                              <span
                                key={name}
                                className="chip bg-neon-cyan/10 text-neon-cyan border border-neon-cyan/20"
                              >
                                {name}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

function SortIndicator({ active, desc }: { active: boolean; desc: boolean }) {
  if (!active) return <ArrowUpDown className="w-3 h-3 opacity-40" />;
  return desc ? (
    <ChevronDown className="w-3 h-3 text-neon-cyan" />
  ) : (
    <ChevronUp className="w-3 h-3 text-neon-cyan" />
  );
}

function InfoRow({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <span className="text-xs text-slate-500 w-20 shrink-0">{label}</span>
      <span className={cn('text-slate-200', mono && 'font-mono text-xs')}>{value}</span>
    </div>
  );
}

function CleanupTab({
  icons,
  threshold,
  onThresholdChange,
  onlyOrphans,
  onOnlyOrphansChange,
  selectedIds,
  onToggleSelect,
  onToggleSelectAll,
  totalSize,
  selectedSize,
  onCleanupSelected,
  onCleanupAll,
  iconPreviews,
  onLoadPreview,
  previewLoadingId,
}: {
  icons: IconUsageAggregated[];
  threshold: UnusedThreshold;
  onThresholdChange: (t: UnusedThreshold) => void;
  onlyOrphans: boolean;
  onOnlyOrphansChange: (v: boolean) => void;
  selectedIds: Set<string>;
  onToggleSelect: (id: string) => void;
  onToggleSelectAll: () => void;
  totalSize: number;
  selectedSize: number;
  onCleanupSelected: () => void;
  onCleanupAll: () => void;
  iconPreviews: Record<string, string>;
  onLoadPreview: (id: string) => void;
  previewLoadingId: string | null;
}) {
  const thresholdDays = thresholdToDays(threshold);

  return (
    <div className="space-y-4">
      <div className="card p-4">
        <div className="flex flex-col md:flex-row md:items-center gap-4 md:gap-6">
          <div className="flex items-center gap-2">
            <Filter className="w-4 h-4 text-slate-400" />
            <span className="text-sm text-slate-300 whitespace-nowrap">闲置阈值：</span>
            <select
              value={threshold}
              onChange={(e) => onThresholdChange(e.target.value as UnusedThreshold)}
              className="input !py-1.5 !text-xs !w-40 bg-ink-900"
            >
              {UNUSED_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={onlyOrphans}
              onChange={(e) => onOnlyOrphansChange(e.target.checked)}
              className="w-4 h-4 accent-neon-cyan"
            />
            <span className="text-sm text-slate-300">仅显示无项目归属的孤立图标</span>
          </label>
          <div className="flex-1" />
          <div className="text-sm text-slate-400">
            共 <span className="text-white font-bold">{icons.length}</span> 个闲置图标
            <span className="mx-1.5 text-slate-600">·</span>
            可释放 <span className="text-rose-400 font-bold font-mono">{formatBytes(totalSize)}</span>
          </div>
        </div>
      </div>

      {icons.length > 0 && (
        <div className="card p-4 flex flex-col sm:flex-row items-start sm:items-center gap-3 justify-between border-rose-500/20 bg-rose-500/[0.02]">
          <div className="flex items-center gap-2 text-sm">
            <button
              onClick={onToggleSelectAll}
              className="btn btn-secondary !py-1.5 !text-xs"
            >
              {selectedIds.size === icons.length ? '取消全选' : '全选'}
            </button>
            <span className="text-slate-400">
              已选 <span className="text-white font-bold">{selectedIds.size}</span> 个，
              约 <span className="text-rose-400 font-mono font-bold">{formatBytes(selectedSize)}</span>
            </span>
          </div>
          <div className="flex gap-2">
            <button
              onClick={onCleanupSelected}
              disabled={selectedIds.size === 0}
              className="btn btn-danger !py-1.5 !text-xs disabled:opacity-40"
            >
              <Trash2 className="w-3.5 h-3.5" />
              删除选中
            </button>
            <button onClick={onCleanupAll} className="btn btn-danger !py-1.5 !text-xs">
              <Trash2 className="w-3.5 h-3.5" />
              一键清理全部
            </button>
          </div>
        </div>
      )}

      {icons.length === 0 ? (
        <div className="card py-20 flex flex-col items-center justify-center text-center">
          <div className="w-16 h-16 rounded-full bg-neon-lime/10 border border-neon-lime/30 flex items-center justify-center mb-4">
            <Check className="w-8 h-8 text-neon-lime" />
          </div>
          <div className="text-base font-medium text-white mb-1">状态良好</div>
          <div className="text-sm text-slate-500 max-w-sm">
            {onlyOrphans
              ? '当前筛选条件下没有孤立闲置图标'
              : thresholdDays === null
                ? '所有图标都至少被使用过一次'
                : `没有闲置超过 ${thresholdDays} 天的图标，继续保持！`}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
          {icons.map((icon) => (
            <div
              key={icon.id}
              className={cn(
                'group relative bg-ink-800/50 border rounded-lg overflow-hidden cursor-pointer transition-all',
                selectedIds.has(icon.id)
                  ? 'border-rose-500 ring-1 ring-rose-500/50'
                  : 'border-ink-600 hover:border-rose-500/40'
              )}
              onClick={() => onToggleSelect(icon.id)}
            >
              {selectedIds.has(icon.id) && (
                <div className="absolute top-2 left-2 z-10 w-5 h-5 rounded bg-rose-500 flex items-center justify-center">
                  <Check className="w-3 h-3 text-white" />
                </div>
              )}
              <button
                onClick={(e) => e.stopPropagation()}
                className="absolute top-2 right-2 z-10 w-5 h-5 rounded bg-ink-900/80 opacity-0 group-hover:opacity-100 hover:bg-rose-600 transition-all flex items-center justify-center"
                title="不选中"
              >
                <X className="w-3 h-3 text-white" />
              </button>
              <div
                className="aspect-square checkerboard p-3 flex items-center justify-center"
                onMouseEnter={() => onLoadPreview(icon.id)}
              >
                {iconPreviews[icon.id] ? (
                  <img
                    src={iconPreviews[icon.id]}
                    alt={icon.name}
                    className="max-w-full max-h-full object-contain pointer-events-none"
                  />
                ) : previewLoadingId === icon.id ? (
                  <RefreshCw className="w-5 h-5 text-slate-500 animate-spin" />
                ) : (
                  <ImageIcon className="w-8 h-8 text-slate-600" />
                )}
              </div>
              <div className="px-2.5 py-2 bg-ink-900/50 border-t border-ink-700/30">
                <div className="text-[11px] text-slate-300 truncate font-mono">{icon.name}</div>
                <div className="flex items-center justify-between mt-1 gap-1">
                  <span className="text-[10px] font-mono text-rose-400 flex items-center gap-1">
                    <Clock className="w-2.5 h-2.5" />
                    {icon.daysUnused}天
                  </span>
                  <span className="text-[10px] font-mono text-slate-500">
                    {formatBytes(icon.sizeBytes)}
                  </span>
                </div>
                {icon.projectCount > 0 ? (
                  <div className="text-[10px] text-slate-500 mt-0.5 flex items-center gap-1">
                    <FolderKanban className="w-2.5 h-2.5" />
                    {icon.projectCount} 个项目
                  </div>
                ) : (
                  <div className="text-[10px] text-rose-400/80 mt-0.5 flex items-center gap-1">
                    <AlertTriangle className="w-2.5 h-2.5" />
                    孤立图标
                  </div>
                )}
                {icon.lastUsedAt && (
                  <div className="text-[10px] text-slate-500 mt-0.5 flex items-center gap-1">
                    <Calendar className="w-2.5 h-2.5" />
                    {formatDate(icon.lastUsedAt).split(' ')[0]}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
