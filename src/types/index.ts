export interface IconMeta {
  id: string;
  name: string;
  originalName: string;
  width: number;
  height: number;
  addedAt: number;
}

export interface IconItem extends IconMeta {
  dataUrl: string;
}

export interface IconUsageStats {
  iconId: string;
  spriteAddCount: number;
  lastUsedAt: number | null;
  addedToProjectsAt: Record<string, number>;
}

export interface IconUsageAggregated extends IconMeta {
  spriteAddCount: number;
  lastUsedAt: number | null;
  projectCount: number;
  projectNames: string[];
  sizeBytes: number;
  daysUnused: number;
}

export interface UsageOverview {
  totalIcons: number;
  totalProjects: number;
  totalSpriteGenerations: number;
  totalSizeBytes: number;
  unusedIconsCount: number;
  unusedSizeBytes: number;
  mostUsedIcon: IconUsageAggregated | null;
  leastUsedIcon: IconUsageAggregated | null;
}

export interface ProjectUsageStats {
  projectId: string;
  projectName: string;
  iconCount: number;
  totalSpriteAddCount: number;
  avgSpriteAddCount: number;
  lastActivityAt: number;
}

export type UnusedThreshold = '7d' | '30d' | '90d' | '180d' | 'never';

export interface Project {
  id: string;
  name: string;
  description: string;
  iconIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface SpriteConfig {
  columns: number;
  spacing: number;
  bgColor: string;
  classPrefix: string;
  retina: boolean;
}

export interface IconPosition {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SpriteResult {
  imageDataUrl: string;
  cssCode: string;
  scssCode: string;
  iconPositions: IconPosition[];
  totalWidth: number;
  totalHeight: number;
  cellWidth: number;
  cellHeight: number;
}

export interface SplitConfig {
  rows: number;
  columns: number;
  iconWidth: number;
  iconHeight: number;
  spacing: number;
  padding: number;
}

export interface SplitIcon {
  index: number;
  dataUrl: string;
  width: number;
  height: number;
  name: string;
}
