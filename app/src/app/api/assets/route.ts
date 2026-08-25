import { getObjectWithMetadata, verifyMediaToken } from '@/lib/storage/r2';

export async function GET(request: Request) {
  const token = new URL(request.url).searchParams.get('token');
  if (!token) return new Response('Not found', { status: 404 });
  try {
    const payload = await verifyMediaToken(token, 'get');
    const object = await getObjectWithMetadata(payload.key);
    if (!object.value) return new Response('Not found', { status: 404 });
    return new Response(object.value, {
      headers: {
        'content-type': object.metadata?.mimeType || 'application/octet-stream',
        'cache-control': 'private, max-age=300',
        'x-content-type-options': 'nosniff',
      },
    });
  } catch {
    return new Response('Not found', { status: 404 });
  }
}
