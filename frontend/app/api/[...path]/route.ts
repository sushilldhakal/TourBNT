import { NextRequest, NextResponse } from 'next/server';
import { SERVER_BACKEND_URL as BACKEND_URL } from '@/lib/config/backendUrl';

export async function GET(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
    const { path } = await params;
    return proxyRequest(request, path, 'GET');
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
    const { path } = await params;
    return proxyRequest(request, path, 'POST');
}

export async function PUT(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
    const { path } = await params;
    return proxyRequest(request, path, 'PUT');
}

export async function DELETE(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
    const { path } = await params;
    return proxyRequest(request, path, 'DELETE');
}

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ path: string[] }> }) {
    const { path } = await params;
    return proxyRequest(request, path, 'PATCH');
}

async function proxyRequest(request: NextRequest, pathSegments: string[], method: string) {
    try {
        const path = pathSegments.join('/');
        const url = `${BACKEND_URL}/api/${path}`;
        const searchParams = request.nextUrl.searchParams.toString();
        const fullUrl = searchParams ? `${url}?${searchParams}` : url;

        // Log proxy forwarding in dev (shows in Next.js terminal, not browser console)
        if (process.env.NODE_ENV === 'development') {
            console.log(`[Proxy] ${method} ${request.nextUrl.pathname} → ${fullUrl}`);
        }

        const headers: HeadersInit = {
            'Content-Type': request.headers.get('content-type') || 'application/json',
            Accept: request.headers.get('accept') || 'application/json',
        };
        const authorization = request.headers.get('authorization');
        if (authorization) headers['Authorization'] = authorization;
        const cookie = request.headers.get('cookie');
        if (cookie) headers['Cookie'] = cookie;
        // Keep the visitor's IP for the API's per-IP rate limits; otherwise every proxied visitor
        // shares one bucket (the server's own address).
        const forwardedFor = request.headers.get('x-forwarded-for') || request.headers.get('x-real-ip');
        if (forwardedFor) headers['X-Forwarded-For'] = forwardedFor;

        let body: string | FormData | undefined;
        // DELETE too: cancelling a booking and bulk deletes send their reason/ids in the body, which was dropped here.
        if (method !== 'GET') {
            const ct = request.headers.get('content-type');
            if (ct?.includes('multipart/form-data')) {
                body = await request.formData();
                // The body is re-encoded with a NEW boundary, so the browser's Content-Type (with the
                // old boundary) must not be forwarded — let fetch generate the matching header.
                // Forwarding it made the server fail with "Unexpected end of form".
                delete (headers as Record<string, string>)['Content-Type'];
            } else {
                body = (await request.text()) || undefined;
            }
        }

        const response = await fetch(fullUrl, { method, headers, body });
        // Pass the body through as a stream: the browser starts receiving while the API is still
        // sending, and large responses are never held in memory here in full.
        const nextResponse = new NextResponse(response.body, {
            status: response.status,
            statusText: response.statusText,
        });

        const skipHeaders = new Set(['content-encoding', 'content-length', 'transfer-encoding', 'set-cookie']);
        response.headers.forEach((value, key) => {
            if (!skipHeaders.has(key.toLowerCase())) {
                nextResponse.headers.set(key, value);
            }
        });
        // undici hides Set-Cookie from forEach/get(); getSetCookie keeps each cookie intact.
        const setCookies = typeof response.headers.getSetCookie === 'function'
            ? response.headers.getSetCookie()
            : [];
        const cookies = setCookies.length > 0
            ? setCookies
            : [response.headers.get('set-cookie')].filter((value): value is string => !!value);
        for (const cookie of cookies) {
            nextResponse.headers.append('set-cookie', cookie);
        }

        return nextResponse;
    } catch (err) {
        console.error('[API Proxy]', err);
        return NextResponse.json({ error: 'Proxy request failed' }, { status: 500 });
    }
}
