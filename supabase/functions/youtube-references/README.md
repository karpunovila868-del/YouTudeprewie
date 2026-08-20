# youtube-references

Возвращает самые популярные видео YouTube для региона через YouTube Data API v3.
Ключ `YOUTUBE_API_KEY` читается только на сервере Supabase.

## Настройка

1. В Google Cloud Console включите **YouTube Data API v3**.
2. Создайте API key и ограничьте его сервисом **YouTube Data API v3**.
3. В Supabase задайте секреты:

```powershell
npx supabase secrets set YOUTUBE_API_KEY=ваш_ключ
npx supabase secrets set YOUTUBE_REGION_CODE=RU
```

4. Разверните функцию:

```powershell
npx supabase functions deploy youtube-references
```

5. Для production замените `APP_ORIGINS` на точный адрес приложения:

```powershell
npx supabase secrets set APP_ORIGINS=https://ваш-домен.ru
```

Функция требует действующий JWT пользователя. Она возвращает только публичные данные YouTube: название, канал, количество просмотров и URL thumbnail.
