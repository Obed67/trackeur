import type { SecuritySeverity, TrackeurEvent } from './types/event.js';
import type { TrackeurSecurityEvent } from './types/event.js';
import type { Plugin, PluginContext } from './types/plugin.js';

const DEFAULT_COOLDOWN_MS = 5 * 60 * 1000;
const DEFAULT_MAX_KEYS = 5000;
const DEFAULT_CLEANUP_MS = 60 * 1000;
const DEFAULT_WINDOW_MS = 60 * 1000;
const APP_KEY = 'app';

const DEFAULT_LOGIN_PATTERNS = [
  '/login',
  '/auth',
  '/signin',
  '/sign-in',
  '/wp-login.php',
] as const;

const DEFAULT_SENSITIVE_PATHS = [
  '/.env',
  '/.git',
  '/.svn',
  '/.aws',
  '/.htaccess',
  '/wp-admin',
  '/wp-login.php',
  '/xmlrpc.php',
  '/phpmyadmin',
  '/pma',
  '/admin',
  '/administrator',
  '/server-status',
  '/config.php',
  '/actuator',
  '/debug',
  '/vendor/phpunit',
] as const;

export interface DetectionRuleOptions {
  readonly enabled?: boolean;
  readonly threshold?: number;
  readonly windowMs?: number;
  readonly severity?: SecuritySeverity;
}

export interface BruteForceOptions extends DetectionRuleOptions {
  readonly patterns?: readonly string[];
}

export interface RouteScanOptions extends DetectionRuleOptions {
  readonly paths?: readonly string[];
}

export interface DetectionRule {
  readonly name: string;
  match(event: TrackeurEvent): boolean;
  key(event: TrackeurEvent): string | null;
  readonly threshold: number;
  readonly windowMs: number;
  readonly severity: SecuritySeverity;
}

export interface DetectionOptions {
  readonly bruteForce?: BruteForceOptions;
  readonly spike401_403?: DetectionRuleOptions;
  readonly spike500?: DetectionRuleOptions;
  readonly routeScan?: RouteScanOptions;
  readonly rules?: readonly DetectionRule[];
  readonly cooldownMs?: number;
  readonly maxKeys?: number;
  readonly cleanupIntervalMs?: number;
}

export interface DetectionPlugin extends Plugin {
  readonly size: number;
}

interface View {
  readonly event: TrackeurEvent;
  readonly ip: string | null;
  readonly userId: string | null;
  readonly path: string | null;
  readonly status: number | null;
}

interface CompiledRule {
  readonly name: string;
  readonly threshold: number;
  readonly windowMs: number;
  readonly severity: SecuritySeverity;
  readonly distinctRoutes: boolean;
  match(view: View): boolean;
  key(view: View): string | null;
}

interface Hit {
  readonly at: number;
  readonly id: string;
  readonly route: string | null;
  readonly ip: string | null;
  readonly userId: string | null;
}

interface Bucket {
  readonly windowMs: number;
  readonly distinctRoutes: boolean;
  readonly hits: Hit[];
}

interface PendingRequest {
  readonly at: number;
  readonly ip: string | null;
  readonly userId: string | null;
  readonly path: string | null;
}

interface ResolvedRule {
  readonly enabled: boolean;
  readonly threshold: number;
  readonly windowMs: number;
  readonly severity: SecuritySeverity;
}

export function detectionPlugin(
  options: DetectionOptions = {},
): DetectionPlugin {
  const cooldownMs = whole(
    options.cooldownMs,
    DEFAULT_COOLDOWN_MS,
    'cooldownMs',
  );
  const maxKeys = positive(options.maxKeys, DEFAULT_MAX_KEYS, 'maxKeys');
  const cleanupIntervalMs = whole(
    options.cleanupIntervalMs,
    DEFAULT_CLEANUP_MS,
    'cleanupIntervalMs',
  );
  const rules = compileRules(options);
  const pendingTtlMs = rules.reduce(
    (max, rule) => Math.max(max, rule.windowMs),
    DEFAULT_WINDOW_MS,
  );
  const state = new DetectionState(maxKeys, cooldownMs, pendingTtlMs);
  let emit: PluginContext['emit'] | undefined;

  return {
    name: 'detection',
    get size() {
      return state.size;
    },
    setup(context) {
      emit = context.emit;
      state.start(cleanupIntervalMs);
    },
    beforeSend(event) {
      if (isGenerated(event) || emit === undefined) {
        return event;
      }
      state.remember(event);
      const view = state.view(event);
      for (const rule of rules) {
        const security = evaluate(state, rule, view);
        if (security !== null) {
          void emit(security);
        }
      }
      return event;
    },
  };
}

function compileRules(options: DetectionOptions): readonly CompiledRule[] {
  const rules: CompiledRule[] = [];
  const brute = resolve(options.bruteForce, {
    threshold: 8,
    windowMs: DEFAULT_WINDOW_MS,
    severity: 'high',
  });
  if (brute.enabled) {
    const patterns = pathsOf(
      options.bruteForce?.patterns,
      DEFAULT_LOGIN_PATTERNS,
    );
    rules.push({
      name: 'bruteForce',
      threshold: brute.threshold,
      windowMs: brute.windowMs,
      severity: brute.severity,
      distinctRoutes: false,
      match: (view) => view.status === 401 && matchesAny(view.path, patterns),
      key: (view) => view.ip,
    });
  }

  const spikeAuth = resolve(options.spike401_403, {
    threshold: 40,
    windowMs: DEFAULT_WINDOW_MS,
    severity: 'medium',
  });
  if (spikeAuth.enabled) {
    rules.push({
      name: 'spike401_403',
      threshold: spikeAuth.threshold,
      windowMs: spikeAuth.windowMs,
      severity: spikeAuth.severity,
      distinctRoutes: false,
      match: (view) => view.status === 401 || view.status === 403,
      key: () => APP_KEY,
    });
  }

  const spikeServer = resolve(options.spike500, {
    threshold: 20,
    windowMs: DEFAULT_WINDOW_MS,
    severity: 'high',
  });
  if (spikeServer.enabled) {
    rules.push({
      name: 'spike500',
      threshold: spikeServer.threshold,
      windowMs: spikeServer.windowMs,
      severity: spikeServer.severity,
      distinctRoutes: false,
      match: (view) =>
        view.status !== null && view.status >= 500 && view.status <= 599,
      key: () => APP_KEY,
    });
  }

  const scan = resolve(options.routeScan, {
    threshold: 4,
    windowMs: DEFAULT_WINDOW_MS,
    severity: 'high',
  });
  if (scan.enabled) {
    const paths = pathsOf(options.routeScan?.paths, DEFAULT_SENSITIVE_PATHS);
    rules.push({
      name: 'routeScan',
      threshold: scan.threshold,
      windowMs: scan.windowMs,
      severity: scan.severity,
      distinctRoutes: true,
      match: (view) => view.status === 404 && matchesAny(view.path, paths),
      key: (view) => view.ip,
    });
  }

  for (const rule of options.rules ?? []) {
    rules.push(compileCustom(rule));
  }

  const names = new Set<string>();
  for (const rule of rules) {
    if (names.has(rule.name)) {
      throw new Error(`La règle « ${rule.name} » est déjà définie.`);
    }
    names.add(rule.name);
  }
  return rules;
}

function compileCustom(rule: DetectionRule): CompiledRule {
  const name = rule.name.trim();
  if (name.length === 0) {
    throw new Error('Une règle de détection a besoin d’un nom.');
  }
  if (typeof rule.match !== 'function' || typeof rule.key !== 'function') {
    throw new Error(`La règle « ${name} » doit définir match et key.`);
  }
  return {
    name,
    threshold: requiredPositive(rule.threshold, 'threshold'),
    windowMs: requiredPositive(rule.windowMs, 'windowMs'),
    severity: severityOf(rule.severity),
    distinctRoutes: false,
    match: (view) => rule.match(view.event),
    key: (view) => blankToNull(rule.key(view.event)),
  };
}

function evaluate(
  state: DetectionState,
  rule: CompiledRule,
  view: View,
): TrackeurSecurityEvent | null {
  let matched = false;
  try {
    matched = rule.match(view);
  } catch {
    return null;
  }
  if (!matched) {
    return null;
  }

  let group: string | null;
  try {
    group = blankToNull(rule.key(view));
  } catch {
    return null;
  }
  if (group === null) {
    return null;
  }

  return state.hit(rule, group, view, Date.now());
}

class DetectionState {
  private readonly buckets = new Map<string, Bucket>();
  private readonly pending = new Map<string, PendingRequest>();
  private readonly cooldowns = new Map<string, number>();
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(
    private readonly maxKeys: number,
    private readonly cooldownMs: number,
    private readonly pendingTtlMs: number,
  ) {}

  get size(): number {
    return this.buckets.size + this.pending.size + this.cooldowns.size;
  }

  start(intervalMs: number): void {
    if (intervalMs === 0 || this.timer !== undefined) {
      return;
    }
    const timer = setInterval(() => {
      this.sweep(Date.now());
    }, intervalMs);
    detach(timer);
    this.timer = timer;
  }

  remember(event: TrackeurEvent): void {
    if (event.kind !== 'request') {
      return;
    }
    const requestId = text(event.data?.requestId);
    if (requestId === null) {
      return;
    }
    this.pending.delete(requestId);
    this.pending.set(requestId, {
      at: Date.now(),
      ip: text(event.data?.ip),
      userId: userIdOf(event),
      path: pathOf(event),
    });
    this.evict(this.pending);
  }

  view(event: TrackeurEvent): View {
    const joined =
      event.kind === 'response'
        ? this.takePending(event.data?.requestId)
        : undefined;
    return {
      event,
      ip: directIp(event) ?? joined?.ip ?? null,
      userId: userIdOf(event) ?? joined?.userId ?? null,
      path: pathOf(event) ?? joined?.path ?? null,
      status: statusOf(event),
    };
  }

  hit(
    rule: CompiledRule,
    group: string,
    view: View,
    now: number,
  ): TrackeurSecurityEvent | null {
    const id = `${rule.name}\u0000${group}`;
    const until = this.cooldowns.get(id);
    if (until !== undefined && until > now) {
      return null;
    }
    if (until !== undefined) {
      this.cooldowns.delete(id);
    }

    const bucket = this.bucket(id, rule, now);
    const route = view.path;
    if (
      rule.distinctRoutes &&
      route !== null &&
      bucket.hits.some((hit) => hit.route === route)
    ) {
      return null;
    }
    bucket.hits.push({
      at: now,
      id: view.event.id,
      route,
      ip: view.ip,
      userId: view.userId,
    });
    const count = rule.distinctRoutes
      ? distinctCount(bucket.hits)
      : bucket.hits.length;
    if (count < rule.threshold) {
      this.touch(this.buckets, id, bucket);
      return null;
    }

    const security = toSecurity(rule, bucket.hits, now);
    this.buckets.delete(id);
    this.cooldowns.delete(id);
    this.cooldowns.set(id, now + this.cooldownMs);
    this.evict(this.cooldowns, id);
    return security;
  }

  private takePending(
    requestId: string | undefined,
  ): PendingRequest | undefined {
    const id = text(requestId);
    if (id === null) {
      return undefined;
    }
    const found = this.pending.get(id);
    this.pending.delete(id);
    return found;
  }

  private bucket(id: string, rule: CompiledRule, now: number): Bucket {
    const existing = this.buckets.get(id);
    const bucket: Bucket = existing ?? {
      windowMs: rule.windowMs,
      distinctRoutes: rule.distinctRoutes,
      hits: [],
    };
    prune(bucket, now);
    this.touch(this.buckets, id, bucket);
    this.evict(this.buckets, id);
    return bucket;
  }

  private sweep(now: number): void {
    for (const [id, bucket] of this.buckets) {
      prune(bucket, now);
      if (bucket.hits.length === 0) {
        this.buckets.delete(id);
      }
    }
    for (const [id, request] of this.pending) {
      if (now - request.at >= this.pendingTtlMs) {
        this.pending.delete(id);
      }
    }
    for (const [id, until] of this.cooldowns) {
      if (until <= now) {
        this.cooldowns.delete(id);
      }
    }
  }

  private touch<V>(map: Map<string, V>, id: string, value: V): void {
    map.delete(id);
    map.set(id, value);
  }

  private evict<V>(map: Map<string, V>, protect?: string): void {
    for (const id of map.keys()) {
      if (map.size <= this.maxKeys) {
        return;
      }
      if (id === protect) {
        continue;
      }
      map.delete(id);
    }
  }
}

function toSecurity(
  rule: CompiledRule,
  hits: readonly Hit[],
  now: number,
): TrackeurSecurityEvent {
  const routes: string[] = [];
  const eventIds: string[] = [];
  let ip: string | null = null;
  let userId: string | null = null;
  for (const hit of hits) {
    eventIds.push(hit.id);
    if (hit.route !== null && !routes.includes(hit.route)) {
      routes.push(hit.route);
    }
    if (hit.ip !== null) {
      ip = hit.ip;
    }
    if (hit.userId !== null) {
      userId = hit.userId;
    }
  }
  const count = rule.distinctRoutes ? routes.length : hits.length;
  return {
    id: randomId(),
    timestamp: new Date(now).toISOString(),
    kind: 'security',
    ...(userId !== null ? { user: { id: userId } } : {}),
    data: {
      attackType: rule.name,
      rule: rule.name,
      severity: rule.severity,
      ...(ip !== null ? { ip } : {}),
      ...(userId !== null ? { userId } : {}),
      count,
      windowMs: rule.windowMs,
      routes,
      eventIds,
    },
  };
}

function prune(bucket: Bucket, now: number): void {
  const cutoff = now - bucket.windowMs;
  const kept = bucket.hits.filter((hit) => hit.at > cutoff);
  if (kept.length !== bucket.hits.length) {
    bucket.hits.splice(0, bucket.hits.length, ...kept);
  }
}

function distinctCount(hits: readonly Hit[]): number {
  const routes = new Set<string>();
  for (const hit of hits) {
    if (hit.route !== null) {
      routes.add(hit.route);
    }
  }
  return routes.size;
}

function isGenerated(event: TrackeurEvent): boolean {
  return (
    event.kind === 'security' &&
    typeof event.data?.rule === 'string' &&
    Array.isArray(event.data.eventIds)
  );
}

function directIp(event: TrackeurEvent): string | null {
  if (event.kind === 'request' || event.kind === 'security') {
    return text(event.data?.ip);
  }
  return null;
}

function statusOf(event: TrackeurEvent): number | null {
  if (event.kind !== 'response') {
    return null;
  }
  const status = event.data?.statusCode;
  return typeof status === 'number' ? status : null;
}

function pathOf(event: TrackeurEvent): string | null {
  if (event.kind !== 'request' && event.kind !== 'response') {
    return null;
  }
  return normalizePath(event.data?.path);
}

function userIdOf(event: TrackeurEvent): string | null {
  const fromUser = text(event.user?.id);
  if (fromUser !== null) {
    return fromUser;
  }
  if (
    event.kind === 'request' ||
    event.kind === 'error' ||
    event.kind === 'auth'
  ) {
    return text(event.data?.userId);
  }
  return null;
}

function matchesAny(path: string | null, patterns: readonly string[]): boolean {
  if (path === null) {
    return false;
  }
  return patterns.some((pattern) => matchesPath(path, pattern));
}

function matchesPath(path: string, pattern: string): boolean {
  if (path === pattern || path.startsWith(`${pattern}/`)) {
    return true;
  }
  return pattern.startsWith('/') && path.endsWith(pattern);
}

function pathsOf(
  values: readonly string[] | undefined,
  fallback: readonly string[],
): readonly string[] {
  const source = values ?? fallback;
  const paths: string[] = [];
  for (const value of source) {
    const path = normalizePath(value);
    if (path !== null && !paths.includes(path)) {
      paths.push(path);
    }
  }
  return paths;
}

function normalizePath(value: string | undefined): string | null {
  const raw = text(value);
  if (raw === null) {
    return null;
  }
  const cut = raw.split(/[?#]/, 1)[0] ?? '';
  if (cut.length === 0) {
    return null;
  }
  let path = cut.toLowerCase();
  if (!path.startsWith('/')) {
    path = `/${path}`;
  }
  if (path.length > 1 && path.endsWith('/')) {
    path = path.slice(0, -1);
  }
  return path;
}

function text(value: string | undefined): string | null {
  if (value === undefined) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

function blankToNull(value: string | null): string | null {
  if (value === null) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length === 0 ? null : trimmed;
}

function resolve(
  options: DetectionRuleOptions | undefined,
  defaults: Omit<ResolvedRule, 'enabled'>,
): ResolvedRule {
  return {
    enabled: options?.enabled ?? true,
    threshold: positive(options?.threshold, defaults.threshold, 'threshold'),
    windowMs: positive(options?.windowMs, defaults.windowMs, 'windowMs'),
    severity:
      options?.severity === undefined
        ? defaults.severity
        : severityOf(options.severity),
  };
}

function positive(
  value: number | undefined,
  fallback: number,
  name: string,
): number {
  if (value === undefined) {
    return fallback;
  }
  return requiredPositive(value, name);
}

function requiredPositive(value: number, name: string): number {
  if (!Number.isInteger(value) || value < 1) {
    throw new Error(`${name} doit être un entier supérieur à zéro.`);
  }
  return value;
}

function whole(
  value: number | undefined,
  fallback: number,
  name: string,
): number {
  if (value === undefined) {
    return fallback;
  }
  if (!Number.isInteger(value) || value < 0) {
    throw new Error(`${name} doit être un entier positif ou nul.`);
  }
  return value;
}

function severityOf(value: SecuritySeverity): SecuritySeverity {
  if (
    value === 'low' ||
    value === 'medium' ||
    value === 'high' ||
    value === 'critical'
  ) {
    return value;
  }
  throw new Error('severity doit être low, medium, high ou critical.');
}

function randomId(): string {
  return globalThis.crypto.randomUUID();
}

function detach(timer: ReturnType<typeof setInterval>): void {
  if (typeof timer === 'object' && timer !== null && 'unref' in timer) {
    const unref: unknown = timer.unref;
    if (typeof unref === 'function') {
      unref.call(timer);
    }
  }
}
