import type { Trackeur } from '@trackeur/core';
import {
  REQUEST_ID_HEADER,
  isIgnored,
  readRequestId,
  requestEventData,
  requestPath,
  requestPathname,
  resolveOptions,
  responseEventData,
  safeCapture,
  safeCaptureError,
  type TrackeurNextOptions,
} from './shared.js';

const MIDDLEWARE_NEXT_HEADER = 'x-middleware-next';
const MIDDLEWARE_OVERRIDE_HEADER = 'x-middleware-override-headers';
const MIDDLEWARE_REQUEST_PREFIX = 'x-middleware-request-';

export type { TrackeurNextOptions };

export type TrackeurRouteHandler<
  TRequest extends Request = Request,
  TContext = unknown,
> = (request: TRequest, context: TContext) => Response | Promise<Response>;

export type TrackeurProxyHandler<TRequest extends Request = Request> = (
  request: TRequest,
) => Response;

export function withTrackeur<
  TRequest extends Request = Request,
  TContext = unknown,
>(
  handler: TrackeurRouteHandler<TRequest, TContext>,
  trackeur: Trackeur,
  options?: TrackeurNextOptions<TRequest>,
): (request: TRequest, context: TContext) => Promise<Response> {
  const resolved = resolveOptions(options);

  return async (request, context) => {
    const pathname = requestPathname(request);
    if (isIgnored(pathname, resolved.ignorePaths)) {
      return handler(request, context);
    }

    const requestId = readRequestId(request);
    const path = requestPath(request, resolved.captureQuery);
    const startedAt = performance.now();

    safeCapture(trackeur, {
      kind: 'request',
      data: requestEventData(request, path, requestId, resolved.getUserId),
    });

    try {
      const response = await handler(request, context);
      safeCapture(trackeur, {
        kind: 'response',
        data: responseEventData(
          request.method,
          path,
          response.status,
          startedAt,
          requestId,
          request.signal.aborted,
        ),
      });
      return applyRequestId(response, requestId);
    } catch (error) {
      safeCaptureError(trackeur, error, requestId);
      throw error;
    }
  };
}

export function trackeurProxy<TRequest extends Request = Request>(
  trackeur: Trackeur,
  options?: TrackeurNextOptions<TRequest>,
): TrackeurProxyHandler<TRequest> {
  const resolved = resolveOptions(options);

  return (request) => {
    const pathname = requestPathname(request);
    if (isIgnored(pathname, resolved.ignorePaths)) {
      return continueProxy();
    }

    const requestId = readRequestId(request);
    safeCapture(trackeur, {
      kind: 'request',
      data: requestEventData(
        request,
        requestPath(request, resolved.captureQuery),
        requestId,
        resolved.getUserId,
      ),
    });
    return continueProxy(requestId);
  };
}

function applyRequestId(response: Response, requestId: string): Response {
  try {
    response.headers.set(REQUEST_ID_HEADER, requestId);
    return response;
  } catch {
    const headers = new Headers(response.headers);
    headers.set(REQUEST_ID_HEADER, requestId);
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers,
    });
  }
}

function continueProxy(requestId?: string): Response {
  const headers = new Headers();
  // Même contrat que NextResponse.next() : la requête continue,
  // et x-request-id est recopié vers le handler.
  headers.set(MIDDLEWARE_NEXT_HEADER, '1');
  if (requestId !== undefined) {
    headers.set(REQUEST_ID_HEADER, requestId);
    headers.set(MIDDLEWARE_OVERRIDE_HEADER, REQUEST_ID_HEADER);
    headers.set(`${MIDDLEWARE_REQUEST_PREFIX}${REQUEST_ID_HEADER}`, requestId);
  }
  return new Response(null, { headers });
}
