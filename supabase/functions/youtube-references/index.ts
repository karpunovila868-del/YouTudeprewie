const allowedOrigins = new Set(
  (Deno.env.get('APP_ORIGINS') || 'http://127.0.0.1:5173,http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
);

const getCorsHeaders = (request: Request) => ({
  'Access-Control-Allow-Origin': allowedOrigins.has(request.headers.get('origin') || '')
    ? request.headers.get('origin') || ''
    : 'null',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
});

const json = (request: Request, body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: {
      ...getCorsHeaders(request),
      'Cache-Control': 'no-store',
      'Content-Type': 'application/json',
      'X-Content-Type-Options': 'nosniff',
    },
  });

const isValidRegion = (value: string) => /^[A-Z]{2}$/.test(value);
const parseDurationSeconds = (duration: string) => {
  const match = duration.match(/^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?$/);
  if (!match) return 0;
  return Number(match[1] || 0) * 3600 + Number(match[2] || 0) * 60 + Number(match[3] || 0);
};

// Categories tried in order (server-side) until we collect enough references
// the caller hasn't already seen. '' means "no category filter".
const CATEGORY_ROTATION = ['', '10', '20', '24', '17', '28'];
const MIN_FRESH_RESULTS = 6;
const MAX_EXCLUDE_IDS = 200;

const shuffle = <T,>(items: T[]): T[] => {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
};

type YoutubeReference = {
  id: string;
  title?: string;
  channelTitle: string;
  thumbnailUrl?: string;
  videoUrl: string;
  viewCount: number;
  durationSeconds: number;
  publishedAt?: string;
  category: string;
};

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: getCorsHeaders(request) });
  }

  if (request.method !== 'GET' && request.method !== 'POST') {
    return json(request, { error: 'Используйте GET или POST-запрос.' }, 405);
  }

  const authorization = request.headers.get('authorization');
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const youtubeApiKey = Deno.env.get('YOUTUBE_API_KEY');

  if (!authorization?.startsWith('Bearer ')) {
    return json(request, { error: 'Требуется авторизация.' }, 401);
  }

  if (!supabaseUrl || !supabaseAnonKey || !youtubeApiKey) {
    return json(request, { error: 'Сервис референсов не настроен.' }, 500);
  }

  const userResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: {
      apikey: supabaseAnonKey,
      Authorization: authorization,
    },
  });

  if (!userResponse.ok) {
    return json(request, { error: 'Недействительная авторизация.' }, 401);
  }

  const url = new URL(request.url);
  let payload: { regionCode?: unknown; excludeIds?: unknown } = {};
  if (request.method === 'POST') {
    try {
      const body = await request.json();
      if (body && typeof body === 'object' && !Array.isArray(body)) payload = body;
    } catch {
      return json(request, { error: 'Тело запроса должно быть корректным JSON.' }, 400);
    }
  }

  const regionValue = payload.regionCode || url.searchParams.get('regionCode') || Deno.env.get('YOUTUBE_REGION_CODE') || 'RU';
  const regionCode = typeof regionValue === 'string' ? regionValue.toUpperCase() : '';

  if (!isValidRegion(regionCode)) {
    return json(request, { error: 'Регион должен быть указан в формате ISO из двух букв.' }, 400);
  }

  const excludeIds = new Set(
    Array.isArray(payload.excludeIds)
      ? payload.excludeIds.filter((id): id is string => typeof id === 'string').slice(0, MAX_EXCLUDE_IDS)
      : [],
  );

  const MIN_DURATION_FLOOR_SECONDS = 240; // hard floor: never show anything shorter than 4 minutes
  const DURATION_TIERS_SECONDS = [480, 360, MIN_DURATION_FLOOR_SECONDS];
  const FRESHNESS_WINDOWS_DAYS = [14, 30, 90, 365, Infinity];

  const fetchCategory = async (categoryId: string): Promise<{ references: YoutubeReference[] } | { error: string; status: number }> => {
    const params = new URLSearchParams({
      key: youtubeApiKey,
      part: 'snippet,statistics,contentDetails',
      chart: 'mostPopular',
      regionCode,
      maxResults: '50',
    });
    if (categoryId) params.set('videoCategoryId', categoryId);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20_000);

    let response: Response;
    try {
      response = await fetch(`https://www.googleapis.com/youtube/v3/videos?${params}`, {
        signal: controller.signal,
      });
    } catch (error) {
      return {
        status: 502,
        error: error instanceof DOMException && error.name === 'AbortError'
          ? 'YouTube не ответил вовремя.'
          : 'YouTube временно недоступен.',
      };
    } finally {
      clearTimeout(timeout);
    }

    let result: {
      items?: Array<{ id?: string; contentDetails?: { duration?: string }; snippet?: { title?: string; channelTitle?: string; liveBroadcastContent?: string; publishedAt?: string; thumbnails?: { medium?: { url?: string }; high?: { url?: string } } }; statistics?: { viewCount?: string } }>;
      error?: { message?: string; errors?: Array<{ reason?: string }> };
    };
    try {
      result = await response.json();
    } catch {
      return { status: 502, error: 'YouTube вернул некорректный ответ.' };
    }

    if (!response.ok) {
      const reason = result.error?.errors?.[0]?.reason;
      const message = reason === 'accessNotConfigured'
        ? 'В Google Cloud не включен YouTube Data API v3.'
        : reason === 'keyInvalid'
          ? 'YouTube API key недействителен.'
          : reason === 'quotaExceeded' || reason === 'dailyLimitExceeded' || reason === 'userRateLimitExceeded'
            ? 'Бесплатная квота YouTube API на сегодня исчерпана.'
            : reason === 'ipRefererBlocked'
              ? 'YouTube API key заблокирован ограничением приложения. Для Supabase выберите «Нет ограничений».'
              : reason === 'forbidden'
                ? 'Google запретил этот API key. Проверьте, что YouTube Data API v3 разрешён для ключа.'
            : 'YouTube отклонил запрос. Проверьте настройки API key.';
      const providerMessage = typeof result.error?.message === 'string' ? ` Детали: ${result.error.message}` : '';
      return { status: 502, error: `${message}${reason ? ` Код: ${reason}.` : ''}${providerMessage}` };
    }

    const baseCandidates = (result.items || []).filter((item) => {
      return item.snippet?.liveBroadcastContent !== 'live'
        && item.id
        && item.snippet?.title
        && item.snippet?.publishedAt
        && parseDurationSeconds(item.contentDetails?.duration || '') >= MIN_DURATION_FLOOR_SECONDS
        && (item.snippet.thumbnails?.high?.url || item.snippet.thumbnails?.medium?.url);
    });

    let chosen = baseCandidates;
    outer:
    for (const minDuration of DURATION_TIERS_SECONDS) {
      const byDuration = baseCandidates.filter(
        (item) => parseDurationSeconds(item.contentDetails?.duration || '') >= minDuration,
      );
      for (const days of FRESHNESS_WINDOWS_DAYS) {
        const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
        const pool = byDuration.filter(
          (item) => new Date(item.snippet!.publishedAt as string).getTime() >= cutoff,
        );
        if (pool.length >= MIN_FRESH_RESULTS || (minDuration === MIN_DURATION_FLOOR_SECONDS && days === Infinity)) {
          chosen = pool;
          break outer;
        }
      }
    }

    const references = chosen.map((item) => ({
      id: item.id as string,
      title: item.snippet?.title,
      channelTitle: item.snippet?.channelTitle || '',
      thumbnailUrl: item.snippet?.thumbnails?.high?.url || item.snippet?.thumbnails?.medium?.url,
      videoUrl: `https://www.youtube.com/watch?v=${item.id}`,
      viewCount: Number(item.statistics?.viewCount || 0),
      durationSeconds: parseDurationSeconds(item.contentDetails?.duration || ''),
      publishedAt: item.snippet?.publishedAt,
      category: categoryId,
    }));

    return { references };
  };

  const collected: YoutubeReference[] = [];
  const collectedIds = new Set<string>();
  let lastErrorMessage = 'Не удалось загрузить популярные видео.';
  let lastErrorStatus = 502;

  for (const categoryId of CATEGORY_ROTATION) {
    const outcome = await fetchCategory(categoryId);

    if ('error' in outcome) {
      lastErrorMessage = outcome.error;
      lastErrorStatus = outcome.status;
      continue;
    }

    for (const reference of outcome.references) {
      if (collectedIds.has(reference.id)) continue;
      collectedIds.add(reference.id);
      collected.push(reference);
    }

    const freshCount = collected.filter((reference) => !excludeIds.has(reference.id)).length;
    if (freshCount >= MIN_FRESH_RESULTS) break;
  }

  if (collected.length === 0) {
    return json(request, { error: lastErrorMessage }, lastErrorStatus);
  }

  const fresh = shuffle(collected.filter((reference) => !excludeIds.has(reference.id)));
  const seen = shuffle(collected.filter((reference) => excludeIds.has(reference.id)));
  // Fresh items always come first; already-seen ones only pad the tail when
  // the catalogue is genuinely exhausted for this region.
  const references = [...fresh, ...seen].slice(0, 16);

  return json(request, {
    regionCode,
    references,
    freshCount: fresh.length,
    refreshedAt: new Date().toISOString(),
  });
});
