export { classifyIp, type IpClassification } from './classify-ip.js';
export { createTrackeur, type Trackeur } from './create-trackeur.js';
export {
  detectionPlugin,
  type BruteForceOptions,
  type DetectionOptions,
  type DetectionPlugin,
  type DetectionRule,
  type DetectionRuleOptions,
  type RouteScanOptions,
} from './detection.js';
export { createGlobalScopeStorage, createScope } from './scope.js';
export { enrichPlugin } from './enrich.js';
export { parseUserAgent, type ParsedUserAgent } from './parse-user-agent.js';
export {
  consoleTransport,
  type ConsoleFormat,
  type ConsoleLevel,
  type ConsoleOutput,
  type ConsoleTransportOptions,
} from './console-transport.js';
export {
  DEFAULT_REDACT_KEYS,
  DEFAULT_REDACT_REPLACEMENT,
  redact,
} from './redact.js';
export type {
  AuthEventData,
  ClientDevice,
  ClientGeo,
  ClientInfo,
  Config,
  DeviceType,
  EnrichOptions,
  ErrorCaptureContext,
  ErrorEventData,
  Plugin,
  PluginContext,
  RedactOptions,
  RequestEventData,
  ResponseEventData,
  SecurityEventData,
  ScopeStorage,
  SecuritySeverity,
  TrackeurAuthEvent,
  TrackeurScope,
  TrackeurErrorEvent,
  TrackeurErrorHandler,
  TrackeurEvent,
  TrackeurEventBase,
  TrackeurEventInput,
  TrackeurEventKind,
  TrackeurRequestEvent,
  TrackeurResponseEvent,
  TrackeurSecurityEvent,
  TrackeurUser,
  Transport,
  UserOptions,
} from './types/index.js';
