import { supabase } from './supabase';

// These must match the buckets that actually exist in Supabase Storage —
// they were created by hand in the dashboard as 'user-photos' / 'referens'
// rather than the 'photos' name the original schema draft assumed, which is
// why uploads were failing with "Bucket not found".
const PHOTOS_BUCKET = 'user-photos';
const REFERENCES_BUCKET = 'referens';
const GENERATIONS_BUCKET = 'generations';
const AVATARS_BUCKET = 'avatars';
const SIGNED_URL_TTL = 600;

const requireSupabase = () => {
  if (!supabase) throw new Error('Supabase не настроен.');
  return supabase;
};

const currentUserId = async () => {
  const client = requireSupabase();
  const { data, error } = await client.auth.getUser();
  if (error) throw error;
  const userId = data.user?.id;
  if (!userId) throw new Error('Требуется авторизация.');
  return userId;
};

// --- Profile ----------------------------------------------------------------

export const getProfile = async () => {
  const client = requireSupabase();
  const userId = await currentUserId();
  const { data, error } = await client
    .from('profiles')
    .select('id, email, full_name, avatar_url, created_at, balance_tokens')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw error;
  return data;
};

export const getBalanceTokens = async () => {
  const client = requireSupabase();
  const userId = await currentUserId();
  const { data, error } = await client
    .from('profiles')
    .select('balance_tokens')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw error;
  return data?.balance_tokens ?? 0;
};

export const updateProfileName = async (fullName) => {
  const client = requireSupabase();
  const userId = await currentUserId();
  const { data, error } = await client
    .from('profiles')
    .update({ full_name: fullName, updated_at: new Date().toISOString() })
    .eq('id', userId)
    .select('id, full_name')
    .single();
  if (error) throw error;
  return data;
};

// Lets a user replace their profile avatar with a photo from their own
// device/gallery. Stored under the user's own folder in a public bucket so
// the resulting URL can be used directly (no signed-URL refresh needed).
export const uploadAvatar = async (file) => {
  const client = requireSupabase();
  const userId = await currentUserId();
  const extension = (file.name.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const path = `${userId}/${crypto.randomUUID()}.${extension}`;

  const { error: uploadError } = await client.storage.from(AVATARS_BUCKET).upload(path, file, {
    cacheControl: '3600',
    upsert: false,
    contentType: file.type || undefined,
  });
  if (uploadError) throw uploadError;

  const { data: publicUrlData } = client.storage.from(AVATARS_BUCKET).getPublicUrl(path);
  const avatarUrl = publicUrlData.publicUrl;

  const { error } = await client
    .from('profiles')
    .update({ avatar_url: avatarUrl, updated_at: new Date().toISOString() })
    .eq('id', userId);
  if (error) throw error;

  return avatarUrl;
};

export const updatePassword = async (newPassword) => {
  const client = requireSupabase();
  const { error } = await client.auth.updateUser({ password: newPassword });
  if (error) throw error;
};

// --- Albums ---------------------------------------------------------------

export const listAlbums = async () => {
  const client = requireSupabase();
  const { data, error } = await client
    .from('albums')
    .select('id, name, description, created_at, updated_at, photos(count)')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []).map((album) => ({
    ...album,
    photoCount: album.photos?.[0]?.count ?? 0,
  }));
};

export const createAlbum = async ({ name, description }) => {
  const client = requireSupabase();
  const userId = await currentUserId();
  const { data, error } = await client
    .from('albums')
    .insert({ user_id: userId, name, description: description || null })
    .select('id, name, description, created_at, updated_at')
    .single();
  if (error) throw error;
  return { ...data, photoCount: 0 };
};

export const updateAlbum = async (id, { name, description }) => {
  const client = requireSupabase();
  const { data, error } = await client
    .from('albums')
    .update({ name, description: description || null, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select('id, name, description, created_at, updated_at')
    .single();
  if (error) throw error;
  return data;
};

export const deleteAlbum = async (id) => {
  const client = requireSupabase();
  const { error } = await client.from('albums').delete().eq('id', id);
  if (error) throw error;
};

// --- Photos -----------------------------------------------------------------

export const listPhotos = async (albumId) => {
  const client = requireSupabase();
  let query = client.from('photos').select('id, album_id, image_url, created_at').order('created_at', { ascending: false });
  if (albumId) query = query.eq('album_id', albumId);
  const { data, error } = await query;
  if (error) throw error;
  return data || [];
};

export const listAllPhotosWithAlbums = async () => {
  const client = requireSupabase();
  const { data, error } = await client
    .from('photos')
    .select('id, album_id, image_url, created_at, albums(id, name, description)')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
};

export const uploadPhoto = async (file, albumId) => {
  const client = requireSupabase();
  const userId = await currentUserId();
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const path = `${userId}/${albumId || 'unsorted'}/${crypto.randomUUID()}-${safeName}`;

  const { error: uploadError } = await client.storage.from(PHOTOS_BUCKET).upload(path, file, {
    cacheControl: '3600',
    upsert: false,
  });
  if (uploadError) throw uploadError;

  const { data, error } = await client
    .from('photos')
    .insert({ user_id: userId, album_id: albumId || null, image_url: path })
    .select('id, album_id, image_url, created_at')
    .single();
  if (error) throw error;
  return data;
};

export const deletePhoto = async (photo) => {
  const client = requireSupabase();
  const { error: dbError } = await client.from('photos').delete().eq('id', photo.id);
  if (dbError) throw dbError;
  await client.storage.from(PHOTOS_BUCKET).remove([photo.image_url]);
};

export const getSignedPhotoUrl = async (path, expiresIn = SIGNED_URL_TTL) => {
  const client = requireSupabase();
  const { data, error } = await client.storage.from(PHOTOS_BUCKET).createSignedUrl(path, expiresIn);
  if (error) throw error;
  return data.signedUrl;
};

// Lets a user upload their own reference image (instead of only picking one
// of the auto-fetched YouTube references). Stored in its own bucket so it's
// kept separate from album photos.
export const uploadReferenceImage = async (file) => {
  const client = requireSupabase();
  const userId = await currentUserId();
  const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const path = `${userId}/${crypto.randomUUID()}-${safeName}`;

  const { error: uploadError } = await client.storage.from(REFERENCES_BUCKET).upload(path, file, {
    cacheControl: '3600',
    upsert: false,
  });
  if (uploadError) throw uploadError;

  const { data, error } = await client.storage.from(REFERENCES_BUCKET).createSignedUrl(path, SIGNED_URL_TTL);
  if (error) throw error;
  return { path, signedUrl: data.signedUrl };
};

// --- Generations --------------------------------------------------------

export const listGenerations = async () => {
  const client = requireSupabase();
  const { data, error } = await client
    .from('generations')
    .select('id, text_overlay, status, result_image_urls, created_at')
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) throw error;
  return data || [];
};

export const createGeneration = async ({
  referenceImageUrl,
  referenceSource,
  textOverlay,
  extraNotes,
  sourcePhotoIds,
  resultImageUrls,
}) => {
  const client = requireSupabase();
  const userId = await currentUserId();
  const { data, error } = await client
    .from('generations')
    .insert({
      user_id: userId,
      prompt: textOverlay || 'Без текста',
      reference_image_url: referenceImageUrl || null,
      reference_source: referenceSource || null,
      text_overlay: textOverlay || null,
      extra_notes: extraNotes || null,
      source_photo_ids: sourcePhotoIds || [],
      result_image_urls: resultImageUrls || [],
      status: 'success',
    })
    .select('id, text_overlay, status, result_image_urls, created_at')
    .single();
  if (error) throw error;
  return data;
};

export const uploadGenerationResult = async (generationId, index, dataUrl) => {
  const client = requireSupabase();
  const userId = await currentUserId();
  const blob = await (await fetch(dataUrl)).blob();
  const path = `${userId}/${generationId}/${index}.png`;
  const { error } = await client.storage.from(GENERATIONS_BUCKET).upload(path, blob, {
    cacheControl: '3600',
    upsert: true,
    contentType: blob.type || 'image/png',
  });
  if (error) throw error;
  return path;
};

export const getSignedGenerationUrl = async (path, expiresIn = SIGNED_URL_TTL) => {
  const client = requireSupabase();
  const { data, error } = await client.storage.from(GENERATIONS_BUCKET).createSignedUrl(path, expiresIn);
  if (error) throw error;
  return data.signedUrl;
};

// --- Favorites ------------------------------------------------------------

export const listFavorites = async () => {
  const client = requireSupabase();
  const { data, error } = await client
    .from('favorites')
    .select('id, generation_id, created_at, generations(id, text_overlay, status, result_image_urls, created_at)')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []).filter((row) => row.generations);
};

export const addFavorite = async (generationId) => {
  const client = requireSupabase();
  const userId = await currentUserId();
  const { error } = await client.from('favorites').insert({ user_id: userId, generation_id: generationId });
  if (error) throw error;
};

export const removeFavorite = async (generationId) => {
  const client = requireSupabase();
  const { error } = await client.from('favorites').delete().eq('generation_id', generationId);
  if (error) throw error;
};
