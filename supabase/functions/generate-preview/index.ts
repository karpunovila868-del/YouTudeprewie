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
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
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

const isHttpsUrl = (value: unknown): value is string =>
  typeof value === 'string' && /^https:\/\//i.test(value.trim());

// Nano Banana (google/gemini-2.5-flash-image) reliably uses at most 3 input
// images per request; anything beyond that gets silently ignored rather than
// rejected, which is why photos stopped showing up in results at higher counts.
const MAX_TOTAL_IMAGES = 3;
const MAX_SOURCE_IMAGES = 2;
const VARIANT_COUNT = 3;
// 1 generation = 1 token — a flat, easy-to-understand unit rather than
// exposing OpenRouter's actual (fractional-dollar) per-image cost to users.
const GENERATION_COST_TOKENS = 1;

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response('ok', { headers: getCorsHeaders(request) });
  }

  if (request.method !== 'POST') {
    return json(request, { error: 'Используйте POST-запрос.' }, 405);
  }

  const authorization = request.headers.get('authorization');
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabaseAnonKey = Deno.env.get('SUPABASE_ANON_KEY');

  if (!authorization?.startsWith('Bearer ')) {
    return json(request, { error: 'Требуется авторизация.' }, 401);
  }

  if (!supabaseUrl || !supabaseAnonKey) {
    return json(request, { error: 'Секреты Supabase не настроены.' }, 500);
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

  const apiKey = Deno.env.get('OPENROUTER_KEY');
  if (!apiKey) {
    return json(request, { error: 'Секрет OPENROUTER_KEY не настроен в Supabase.' }, 500);
  }

  // Check the balance *before* spending real money on OpenRouter — a broke
  // user shouldn't be able to trigger an API call we still have to pay for.
  // The actual deduction happens later, only once we know images came back.
  const balanceResponse = await fetch(`${supabaseUrl}/rest/v1/profiles?select=balance_tokens`, {
    headers: {
      apikey: supabaseAnonKey,
      Authorization: authorization,
    },
  });

  if (!balanceResponse.ok) {
    return json(request, { error: 'Не удалось проверить баланс.' }, 502);
  }

  const balanceRows: Array<{ balance_tokens?: number }> = await balanceResponse.json().catch(() => []);
  const balanceTokens = balanceRows[0]?.balance_tokens ?? 0;

  if (balanceTokens < GENERATION_COST_TOKENS) {
    return json(request, {
      error: `Недостаточно токенов на балансе (нужно ${GENERATION_COST_TOKENS}, доступно ${balanceTokens}). Пополните баланс в разделе «Тарифы».`,
      code: 'insufficient_balance',
    }, 402);
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return json(request, { error: 'Тело запроса должно быть корректным JSON.' }, 400);
  }

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return json(request, { error: 'Тело запроса должно быть JSON-объектом.' }, 400);
  }

  const promptValue = (payload as { prompt?: unknown }).prompt;
  const prompt = typeof promptValue === 'string' ? promptValue.trim() : '';
  if (!prompt) {
    return json(request, { error: 'Поле prompt обязательно.' }, 400);
  }

  if (prompt.length > 4000) {
    return json(request, { error: 'Поле prompt не должно превышать 4000 символов.' }, 400);
  }

  const referenceImageValue = (payload as { referenceImageUrl?: unknown }).referenceImageUrl;
  const referenceImageUrl = typeof referenceImageValue === 'string' ? referenceImageValue.trim() : '';
  if (referenceImageUrl && !isHttpsUrl(referenceImageUrl)) {
    return json(request, { error: 'Ссылка на референс должна использовать HTTPS.' }, 400);
  }

  const sourceImagesValue = (payload as { sourceImages?: unknown }).sourceImages;
  const rawSourceImages = Array.isArray(sourceImagesValue) ? sourceImagesValue : [];
  if (rawSourceImages.length > MAX_SOURCE_IMAGES) {
    return json(request, { error: `Можно передать не более ${MAX_SOURCE_IMAGES} исходников.` }, 400);
  }

  const sourceImages: Array<{ url: string; description: string }> = [];
  for (const item of rawSourceImages) {
    if (!item || typeof item !== 'object') {
      return json(request, { error: 'Каждый исходник должен быть объектом с полем url.' }, 400);
    }
    const url = (item as { url?: unknown }).url;
    if (!isHttpsUrl(url)) {
      return json(request, { error: 'Ссылка на исходник должна использовать HTTPS.' }, 400);
    }
    const descriptionValue = (item as { description?: unknown }).description;
    sourceImages.push({
      url: url.trim(),
      description: typeof descriptionValue === 'string' ? descriptionValue.trim() : '',
    });
  }

  const totalImages = (referenceImageUrl ? 1 : 0) + sourceImages.length;
  if (totalImages > MAX_TOTAL_IMAGES) {
    return json(request, {
      error: `Модель может учитывать не более ${MAX_TOTAL_IMAGES} изображений за раз (референс + исходники). Уберите лишние.`,
    }, 400);
  }

  // Build the message content: the text instructions, then the reference
  // image (if any), then each source image paired with a short text caption
  // that carries its album description — this is what makes Nano Banana
  // actually "see" the photos instead of just reading a URL as text.
  const userContent: Array<Record<string, unknown>> = [{ type: 'text', text: prompt }];
  if (referenceImageUrl) {
    userContent.push({ type: 'text', text: 'Референс-изображение (приложено ниже):' });
    userContent.push({ type: 'image_url', image_url: { url: referenceImageUrl } });
  }
  sourceImages.forEach((source, index) => {
    userContent.push({
      type: 'text',
      text: `Исходник ${index + 1}${source.description ? `: ${source.description}` : ' (без описания альбома)'}`,
    });
    userContent.push({ type: 'image_url', image_url: { url: source.url } });
  });

  const model = 'google/gemini-2.5-flash-image';

  type OpenRouterResult = {
    choices?: Array<{ message?: { content?: unknown; images?: Array<{ image_url?: { url?: string } }> } }>;
    model?: string;
    usage?: unknown;
    error?: { message?: unknown };
  };

  type CallOutcome = {
    imageUrl?: string;
    text?: string;
    result?: OpenRouterResult;
    status?: number;
    error?: string;
  };

  const callOpenRouter = async (temperature: number): Promise<CallOutcome> => {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 90_000);

    let response: Response;
    try {
      response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
          'HTTP-Referer': Deno.env.get('SUPABASE_URL') ?? 'https://supabase.com',
          'X-Title': 'YouTube Preview Generator',
        },
        body: JSON.stringify({
          model,
          modalities: ['image', 'text'],
          messages: [
            {
              role: 'system',
              content: 'Ты создаёшь одно готовое изображение YouTube-превью 16:9, используя приложенные изображения (референс и/или исходники) как реальный визуальный материал — рассматривай их пиксели, а не только подписи к ним. Сохраняй людей и объекты с исходников узнаваемыми. Не копируй защищённые логотипы. Текст на изображении должен быть крупным и читаемым. Всегда возвращай изображение — не отвечай только текстом.',
            },
            { role: 'user', content: userContent },
          ],
          temperature,
          max_tokens: 1000,
        }),
        signal: controller.signal,
      });
    } catch (error) {
      return {
        status: 502,
        error: error instanceof DOMException && error.name === 'AbortError'
          ? 'Сервис генерации не ответил вовремя.'
          : 'Сервис генерации временно недоступен.',
      };
    } finally {
      clearTimeout(timeout);
    }

    let result: OpenRouterResult;
    try {
      result = await response.json();
    } catch {
      return { status: 502, error: 'Сервис генерации вернул некорректный ответ.' };
    }

    if (!response.ok) {
      const providerError = typeof result.error?.message === 'string' ? result.error.message : '';
      return {
        status: 502,
        error: `OpenRouter не смог создать изображение${providerError ? `: ${providerError}` : '.'}`,
      };
    }

    const message = result.choices?.[0]?.message;
    const imageUrl = message?.images?.find((image) => typeof image.image_url?.url === 'string')?.image_url?.url;
    const text = typeof message?.content === 'string' ? message.content : '';
    if (typeof imageUrl !== 'string' || !imageUrl.startsWith('data:image/')) {
      return { status: 502, error: 'no-image' };
    }

    return { imageUrl, text, result };
  };

  const generateVariant = async (temperature: number): Promise<CallOutcome> => {
    const ATTEMPTS = 2;
    let lastFailure: CallOutcome = { status: 502, error: 'Не удалось создать изображение.' };

    for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
      const outcome = await callOpenRouter(temperature);
      if (outcome.imageUrl) return outcome;
      lastFailure = outcome;
      if (outcome.error !== 'no-image') break;
    }

    return lastFailure;
  };

  const temperatures = Array.from({ length: VARIANT_COUNT }, (_, index) => 0.3 + index * 0.25);
  const outcomes = await Promise.all(temperatures.map((temperature) => generateVariant(temperature)));

  const images = outcomes
    .filter((outcome): outcome is CallOutcome & { imageUrl: string } => Boolean(outcome.imageUrl))
    .map((outcome) => ({ url: outcome.imageUrl, text: (outcome.text || '').trim() || prompt }));

  if (images.length === 0) {
    const failure = outcomes.find((outcome) => outcome.error && outcome.error !== 'no-image') || outcomes[0];
    return json(request, {
      error: failure?.error === 'no-image' || !failure?.error
        ? 'Модель не смогла сгенерировать изображения после нескольких попыток. Попробуйте другой текст, референс или исходники.'
        : failure.error,
    }, failure?.status || 502);
  }

  // Only charge once we actually have images to hand back — a failed
  // generation already cost real money on our end, but we don't pass that
  // loss on to the user. Uses a security-definer RPC (not a plain profile
  // update) so a concurrent request can't double-spend the same balance.
  let remainingBalanceTokens: number | null = null;
  try {
    const chargeResponse = await fetch(`${supabaseUrl}/rest/v1/rpc/charge_generation_tokens`, {
      method: 'POST',
      headers: {
        apikey: supabaseAnonKey,
        Authorization: authorization,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ cost_tokens: GENERATION_COST_TOKENS }),
    });
    if (chargeResponse.ok) {
      remainingBalanceTokens = await chargeResponse.json();
    }
  } catch {
    // Non-fatal: the user already has their images, balance just won't
    // reflect this charge until the next read.
  }

  return json(request, { images, model, balanceTokens: remainingBalanceTokens });
});
