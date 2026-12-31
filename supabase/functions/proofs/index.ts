import { createClient } from 'npm:@supabase/supabase-js@2';
import { AwsClient } from 'npm:aws4fetch@1.0.20';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};
const reply = (body: unknown, status = 200) => Response.json(body, { status, headers: cors });
const env = (k: string) => Deno.env.get(k)!;

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const token = (req.headers.get('Authorization') ?? '').replace('Bearer ', '');
  const supabase = createClient(env('SUPABASE_URL'), env('SUPABASE_ANON_KEY'));
  const { data } = await supabase.auth.getUser(token);
  if (!data.user) return reply({ error: 'Not logged in' }, 401);

  const { action, key } = await req.json();
  if (typeof key !== 'string' || !key.startsWith(data.user.id + '/') || key.includes('..'))
    return reply({ error: 'Not allowed' }, 403);

  const r2 = new AwsClient({
    accessKeyId: env('R2_ACCESS_KEY_ID'),
    secretAccessKey: env('R2_SECRET_ACCESS_KEY'),
    service: 's3',
    region: 'auto',
  });
  const url = `https://${env('R2_ACCOUNT_ID')}.r2.cloudflarestorage.com/${env('R2_BUCKET')}/${key}`;

  if (action === 'delete') {
    const res = await r2.fetch(url, { method: 'DELETE' });
    return reply({ ok: res.ok }, res.ok ? 200 : 502);
  }
  if (action !== 'upload' && action !== 'view') return reply({ error: 'Bad action' }, 400);
  const signed = await r2.sign(new Request(`${url}?X-Amz-Expires=300`, { method: action === 'upload' ? 'PUT' : 'GET' }), { aws: { signQuery: true } });
  return reply({ url: signed.url });
});
