import prisma from "@/lib/prisma";
import type { LevelType, Prisma } from "@prisma/client";

export type NormalizedLevel = "ALL" | LevelType;

export type ApiContext = {
  tenantId: string;
  userId: string;
  roleName?: string;
  level: NormalizedLevel;
};

export type ApiQueryParams = Record<string, string | number | boolean | undefined | null>;

const LEVEL_MAP: Record<string, NormalizedLevel> = {
  ALL: "ALL",
  "ALL SCHOOLS": "ALL",
  PRE_PRIMARY: "PRE_PRIMARY",
  "PRE-PRIMARY": "PRE_PRIMARY",
  "PRE PRIMARY": "PRE_PRIMARY",
  PREPRIMARY: "PRE_PRIMARY",
  PP1: "PRE_PRIMARY",
  PP2: "PRE_PRIMARY",
  PRIMARY: "PRIMARY",
  JUNIOR: "JUNIOR",
  "JUNIOR SECONDARY": "JUNIOR",
  JSS: "JUNIOR",
  SENIOR: "SENIOR",
  "SENIOR SECONDARY": "SENIOR",
  HIGH: "SENIOR",
};

export function normalizeLevel(input?: string | null): NormalizedLevel {
  if (!input) return "ALL";
  const key = input.trim().toUpperCase().replace(/\s+/g, " ");
  return LEVEL_MAP[key] || "ALL";
}

export function classLevelWhere(level: NormalizedLevel): Prisma.ClassWhereInput {
  if (level === "ALL") return {};
  return {
    branch: {
      levelTypes: { has: level },
    },
  };
}

export function studentLevelWhere(level: NormalizedLevel): Prisma.StudentWhereInput {
  if (level === "ALL") return {};
  return {
    enrollments: {
      some: {
        class: {
          branch: {
            levelTypes: { has: level },
          },
        },
      },
    },
  };
}

export function streamLevelWhere(level: NormalizedLevel): Prisma.StreamWhereInput {
  if (level === "ALL") return {};
  return {
    class: {
      branch: {
        levelTypes: { has: level },
      },
    },
  };
}

export function formatClassLabel(enrollment?: {
  class?: { name: string } | null;
  stream?: { name: string } | null;
} | null): string {
  if (!enrollment?.class?.name) return "Unassigned";
  return enrollment.stream?.name
    ? `${enrollment.class.name} ${enrollment.stream.name}`
    : enrollment.class.name;
}

export async function getActiveAcademicPeriod(tenantId: string) {
  return withShortCache(
    `meta:active-period:${tenantId}`,
    300_000,
    async () => {
      const activeYear =
        (await prisma.academicYear.findFirst({
          where: { tenantId, isActiveYear: true },
          orderBy: { startDate: "desc" },
        })) ||
        (await prisma.academicYear.findFirst({
          where: { tenantId },
          orderBy: { startDate: "desc" },
        }));

      const activeTerm =
        (await prisma.academicTerm.findFirst({
          where: { tenantId, isActiveTerm: true },
          orderBy: { startDate: "desc" },
        })) ||
        (await prisma.academicTerm.findFirst({
          where: { tenantId, ...(activeYear ? { academicYearId: activeYear.id } : {}) },
          orderBy: { startDate: "desc" },
        }));

      return { activeYear, activeTerm };
    },
    900_000
  );
}

export function buildStudentSearchWhere(
  tenantId: string,
  query: string,
  level: NormalizedLevel
): Prisma.StudentWhereInput {
  const trimmed = query.trim();
  const tokens = trimmed.split(/\s+/).filter(Boolean);

  const textMatch: Prisma.StudentWhereInput =
    tokens.length >= 2
      ? {
          OR: [
            {
              AND: [
                { firstName: { contains: tokens[0], mode: "insensitive" } },
                { lastName: { contains: tokens.slice(1).join(" "), mode: "insensitive" } },
              ],
            },
            {
              AND: [
                { firstName: { contains: tokens.slice(1).join(" "), mode: "insensitive" } },
                { lastName: { contains: tokens[0], mode: "insensitive" } },
              ],
            },
            { admissionNumber: { contains: trimmed, mode: "insensitive" } },
            { firstName: { contains: trimmed, mode: "insensitive" } },
            { lastName: { contains: trimmed, mode: "insensitive" } },
          ],
        }
      : {
          OR: [
            { firstName: { contains: trimmed, mode: "insensitive" } },
            { lastName: { contains: trimmed, mode: "insensitive" } },
            { admissionNumber: { contains: trimmed, mode: "insensitive" } },
            ...(trimmed.length > 20 ? [{ id: trimmed }] : []),
          ],
        };

  const levelFilter = studentLevelWhere(level);
  return {
    tenantId,
    ...levelFilter,
    ...(trimmed ? textMatch : {}),
  };
}

export async function findStudentsByQuery(
  tenantId: string,
  query: string,
  level: NormalizedLevel,
  limit = 10
) {
  const where = buildStudentSearchWhere(tenantId, query, level);

  return prisma.student.findMany({
    where,
    include: {
      enrollments: {
        include: {
          class: {
            include: {
              branch: { select: { id: true, name: true, levelTypes: true } },
            },
          },
          stream: { select: { id: true, name: true } },
          academicYear: { select: { id: true, name: true, isActiveYear: true } },
        },
        orderBy: { academicYear: { startDate: "desc" } },
        take: 1,
      },
    },
    take: limit,
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
  });
}

// -----------------------------------------------------------------------------
// Bounded In-Memory Stale-While-Revalidate (SWR) Cache + In-Flight Deduplication
// -----------------------------------------------------------------------------
type CacheEntry<T> = { value: T; freshUntil: number; staleUntil: number };
const globalForApiCache = globalThis as unknown as {
  __myshuleApiCache?: Map<string, CacheEntry<unknown>>;
  __myshuleApiInFlight?: Map<string, Promise<unknown>>;
};
const memoryCache = globalForApiCache.__myshuleApiCache ?? new Map<string, CacheEntry<unknown>>();
const inFlightRequests =
  globalForApiCache.__myshuleApiInFlight ?? new Map<string, Promise<unknown>>();
if (!globalForApiCache.__myshuleApiCache) {
  globalForApiCache.__myshuleApiCache = memoryCache;
}
if (!globalForApiCache.__myshuleApiInFlight) {
  globalForApiCache.__myshuleApiInFlight = inFlightRequests;
}

const MAX_CACHE_ENTRIES = 500;

function storeCacheEntry<T>(key: string, value: T, ttlMs: number, staleTtlMs: number) {
  const now = Date.now();
  if (memoryCache.size >= MAX_CACHE_ENTRIES && !memoryCache.has(key)) {
    const firstKey = memoryCache.keys().next().value;
    if (firstKey) memoryCache.delete(firstKey);
  }
  memoryCache.set(key, {
    value,
    freshUntil: now + ttlMs,
    staleUntil: now + Math.max(ttlMs, staleTtlMs),
  });
}

function runDeduplicatedFetch<T>(
  key: string,
  ttlMs: number,
  staleTtlMs: number,
  fetcher: () => Promise<T>
): Promise<T> {
  const active = inFlightRequests.get(key) as Promise<T> | undefined;
  if (active) return active;

  const promise = fetcher()
    .then((value) => {
      storeCacheEntry(key, value, ttlMs, staleTtlMs);
      return value;
    })
    .finally(() => {
      inFlightRequests.delete(key);
    });

  inFlightRequests.set(key, promise);
  return promise;
}

export async function withShortCache<T>(
  key: string,
  ttlMs: number,
  fetcher: () => Promise<T>,
  staleTtlMs = Math.max(ttlMs * 5, 300_000)
): Promise<T> {
  const now = Date.now();
  const existing = memoryCache.get(key) as CacheEntry<T> | undefined;

  if (existing && now < existing.freshUntil) {
    return existing.value;
  }

  if (existing && now < existing.staleUntil) {
    // Serve stale value immediately while refreshing in the background
    runDeduplicatedFetch(key, ttlMs, staleTtlMs, fetcher).catch((err) => {
      console.error(`Background SWR refresh failed for [${key}]:`, err?.message || err);
    });
    return existing.value;
  }

  return runDeduplicatedFetch(key, ttlMs, staleTtlMs, fetcher);
}

export function startOfDay(dateInput?: string | null): Date {
  const d = dateInput ? new Date(dateInput) : new Date();
  if (Number.isNaN(d.getTime())) {
    const fallback = new Date();
    fallback.setHours(0, 0, 0, 0);
    return fallback;
  }
  d.setHours(0, 0, 0, 0);
  return d;
}

export function endOfDay(dateInput?: string | null): Date {
  const d = startOfDay(dateInput);
  d.setHours(23, 59, 59, 999);
  return d;
}

export function parsePositiveInt(val: unknown, fallback: number, max = 100): number {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(Math.floor(n), max);
}

export function strParam(params: ApiQueryParams, key: string): string | undefined {
  const v = params[key];
  if (v === undefined || v === null) return undefined;
  const s = String(v).trim();
  return s.length > 0 ? s : undefined;
}
