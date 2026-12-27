export default {
  async scheduled(event, env, ctx) {
    ctx.waitUntil(triggerVercelAutoFeed(env, event?.cron || 'scheduled'));
  },

  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (url.pathname === '/run') {
      const result = await triggerVercelAutoFeed(env, 'manual');
      return new Response(JSON.stringify(result, null, 2), {
        status: result.ok ? 200 : 502,
        headers: { 'content-type': 'application/json; charset=utf-8' },
      });
    }

    return new Response('Cloudflare Cron Worker is active. Use /run to test.', {
      status: 200,
      headers: { 'content-type': 'text/plain; charset=utf-8' },
    });
  },
};

async function triggerVercelAutoFeed(env, source = 'cron') {
  const targetUrl = env.TARGET_URL || 'https://auto-post-ten-iota.vercel.app/api/auto-feed';
  const timeoutMs = Number(env.TIMEOUT_MS || 60000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = Date.now();

  try {
    const headers = {
      'user-agent': 'Cloudflare-Worker-Cron/1.0',
      'accept': 'application/json, text/plain, */*',
      'x-cron-source': source,
    };

    if (env.CRON_SECRET) {
      headers['authorization'] = `Bearer ${env.CRON_SECRET}`;
    }

    const res = await fetch(targetUrl, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });

    const bodyText = await res.text();
    const elapsedMs = Date.now() - startedAt;

    console.log(JSON.stringify({
      event: 'vercel_auto_feed',
      source,
      ok: res.ok,
      status: res.status,
      elapsedMs,
      bodyPreview: bodyText.slice(0, 500),
    }));

    return {
      ok: res.ok,
      status: res.status,
      source,
      elapsedMs,
      targetUrl,
      bodyPreview: bodyText.slice(0, 1000),
    };
  } catch (err) {
    const elapsedMs = Date.now() - startedAt;
    const message = err?.name === 'AbortError'
      ? `Request timed out after ${timeoutMs}ms`
      : String(err?.message || err);

    console.error(JSON.stringify({
      event: 'vercel_auto_feed_error',
      source,
      elapsedMs,
      error: message,
    }));

    return {
      ok: false,
      status: 0,
      source,
      elapsedMs,
      targetUrl,
      error: message,
    };
  } finally {
    clearTimeout(timer);
  }
}
