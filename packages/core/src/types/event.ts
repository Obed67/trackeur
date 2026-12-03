export type TrackeurEventKind =
  'request' | 'response' | 'error' | 'auth' | 'security';

export type SecuritySeverity = 'low' | 'medium' | 'high' | 'critical';

export interface TrackeurEventBase {
  readonly id: string;
  readonly timestamp: string;
  readonly kind: TrackeurEventKind;
}

export type DeviceType = 'desktop' | 'mobile' | 'tablet' | 'bot' | 'unknown';

export interface ClientDevice {
  readonly type: DeviceType;
  readonly os?: string;
  readonly osVersion?: string;
  readonly browser?: string;
  readonly browserVersion?: string;
}

/** Réservé à une base GeoLite2. Le plugin d'enrichissement ne le remplit pas. */
export interface ClientGeo {
  readonly country?: string;
  readonly countryCode?: string;
  readonly city?: string;
  readonly asn?: number;
}

export interface ClientInfo {
  readonly ipVersion?: 4 | 6;
  readonly isPrivate?: boolean;
  readonly ipAnonymized?: string;
  readonly device: ClientDevice;
  readonly isBot: boolean;
  readonly geo?: ClientGeo;
}

export interface RequestEventData {
  readonly method?: string;
  readonly path?: string;
  readonly ip?: string;
  readonly country?: string;
  readonly userAgent?: string;
  readonly userId?: string;
  readonly requestId?: string;
  readonly client?: ClientInfo;
}

export interface ResponseEventData {
  readonly method?: string;
  readonly path?: string;
  readonly statusCode?: number;
  readonly durationMs?: number;
  readonly requestId?: string;
  readonly aborted?: boolean;
}

export interface ErrorCaptureContext {
  readonly requestId?: string;
  readonly userId?: string;
  readonly tags?: readonly string[];
}

export interface ErrorEventData {
  readonly name?: string;
  readonly message?: string;
  readonly stack?: string;
  readonly cause?: string;
  readonly requestId?: string;
  readonly userId?: string;
  readonly tags?: readonly string[];
}

export interface AuthEventData {
  readonly userId?: string;
  readonly action?: string;
  readonly success?: boolean;
}

export interface SecurityEventData {
  readonly attackType?: string;
  readonly severity?: SecuritySeverity;
  readonly ip?: string;
}

export interface TrackeurRequestEvent extends TrackeurEventBase {
  readonly kind: 'request';
  readonly data?: RequestEventData;
}

export interface TrackeurResponseEvent extends TrackeurEventBase {
  readonly kind: 'response';
  readonly data?: ResponseEventData;
}

export interface TrackeurErrorEvent extends TrackeurEventBase {
  readonly kind: 'error';
  readonly data?: ErrorEventData;
}

export interface TrackeurAuthEvent extends TrackeurEventBase {
  readonly kind: 'auth';
  readonly data?: AuthEventData;
}

export interface TrackeurSecurityEvent extends TrackeurEventBase {
  readonly kind: 'security';
  readonly data?: SecurityEventData;
}

export type TrackeurEvent =
  | TrackeurRequestEvent
  | TrackeurResponseEvent
  | TrackeurErrorEvent
  | TrackeurAuthEvent
  | TrackeurSecurityEvent;

export type TrackeurEventInput =
  | Omit<TrackeurRequestEvent, 'id' | 'timestamp'>
  | Omit<TrackeurResponseEvent, 'id' | 'timestamp'>
  | Omit<TrackeurErrorEvent, 'id' | 'timestamp'>
  | Omit<TrackeurAuthEvent, 'id' | 'timestamp'>
  | Omit<TrackeurSecurityEvent, 'id' | 'timestamp'>;
