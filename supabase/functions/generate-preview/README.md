# generate-preview

Edge Function для безопасного вызова image-модели OpenRouter (Nano Banana /
`google/gemini-2.5-flash-image`). Секрет `OPENROUTER_KEY` читается только на
сервере Supabase. Функция принимает текстовые инструкции и HTTPS-ссылки на
референс и исходные фото (подписанные Supabase Storage URL или публичные
тамбнейлы) и возвращает до 3 вариантов изображения в виде data URL.

Изображения должны приходить именно как HTTPS-ссылки (подписанный Storage URL
или публичный адрес) — функция прикладывает их к запросу как отдельные части
сообщения (`image_url`), а не вставляет ссылку текстом в промпт, иначе модель
не «видит» фото.

## Публикация

Из корня проекта выполните:

```powershell
npx supabase login
npx supabase link --project-ref pgvzmnjfjefvzzdyyfxn
npx supabase secrets set OPENROUTER_KEY
npx supabase functions deploy generate-preview
```

После команды `secrets set` вставьте значение ключа OpenRouter прямо в терминал. Не добавляйте его в `.env` frontend. Деплой без `--no-verify-jwt` оставляет функцию доступной только авторизованным пользователям.

## Вызов

URL функции:

```text
https://pgvzmnjfjefvzzdyyfxn.supabase.co/functions/v1/generate-preview
```

Тело запроса:

```json
{
  "prompt": "Создай 3 разных варианта YouTube-превью в формате 16:9. ...",
  "referenceImageUrl": "https://i.ytimg.com/vi/example/hqdefault.jpg",
  "sourceImages": [
    { "url": "https://<project>.supabase.co/storage/v1/object/sign/photos/...", "description": "портрет, тёмный фон, студийный свет" }
  ]
}
```

- `referenceImageUrl` — необязателен, должен быть HTTPS.
- `sourceImages` — необязателен, до 5 элементов, каждый `url` HTTPS, `description` — опционален (обычно описание альбома, к которому принадлежит фото).
- Ответ: `{ "images": [{ "url": "data:image/...", "text": "..." }, ...], "model": "..." }` — от 1 до 3 успешно сгенерированных вариантов.

Пример запроса из приложения:

```js
const { data: { session } } = await supabase.auth.getSession();

const response = await fetch(
  `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/generate-preview`,
  {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: import.meta.env.VITE_SUPABASE_ANON_KEY,
      Authorization: `Bearer ${session?.access_token}`,
    },
    body: JSON.stringify({
      prompt: 'Создай 3 разных варианта YouTube-превью в формате 16:9...',
      referenceImageUrl: 'https://i.ytimg.com/vi/example/hqdefault.jpg',
      sourceImages: [{ url: 'https://.../signed-url', description: 'портрет, студийный свет' }],
    }),
  },
);

const result = await response.json();
```
