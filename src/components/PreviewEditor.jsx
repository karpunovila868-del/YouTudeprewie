import { useEffect, useState } from 'react';
import SelectionPopup from './SelectionPopup';
import * as api from '../lib/api';
import { buildPromptText } from '../lib/promptBuilder';
import { supabase } from '../lib/supabase';
import { useI18n } from '../lib/i18n';
import { resolveFunctionError, resolveFunctionErrorCode } from '../lib/functionError';

// Nano Banana (google/gemini-2.5-flash-image) reliably uses at most 3 input
// images per request; anything beyond that gets silently ignored. Reference
// image always counts as one of the 3, so sources are capped at 2.
const MAX_SOURCES = 2;
const NOTIFICATIONS_STORAGE_KEY = 'kadrix.notificationsEnabled';

export default function PreviewEditor({ referenceCards, onClose, onGenerationSaved, onBalanceChange, onOpenTariffs }) {
  const { t } = useI18n();
  const [selectedReference, setSelectedReference] = useState(null);
  const [selectedSources, setSelectedSources] = useState([]);
  const [textOverlay, setTextOverlay] = useState('');
  const [extraNotes, setExtraNotes] = useState('');

  const [showReferencePopup, setShowReferencePopup] = useState(false);
  const [showSourcesPopup, setShowSourcesPopup] = useState(false);

  const [albumGroups, setAlbumGroups] = useState([]);
  const [isLoadingPhotos, setIsLoadingPhotos] = useState(false);
  const [photosLoaded, setPhotosLoaded] = useState(false);

  const [isGenerating, setIsGenerating] = useState(false);
  const [results, setResults] = useState([]);
  const [generationError, setGenerationError] = useState('');
  const [isInsufficientBalance, setIsInsufficientBalance] = useState(false);
  const [savedGenerationId, setSavedGenerationId] = useState(null);
  const [isFavorited, setIsFavorited] = useState(false);
  const [isTogglingFavorite, setIsTogglingFavorite] = useState(false);

  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = ''; };
  }, []);

  const loadPhotosForPopup = async () => {
    if (photosLoaded || isLoadingPhotos) return;
    setIsLoadingPhotos(true);
    try {
      const photos = await api.listAllPhotosWithAlbums();
      const withSignedUrls = await Promise.all(
        photos.map(async (photo) => ({
          ...photo,
          signedUrl: await api.getSignedPhotoUrl(photo.image_url),
        })),
      );

      const groups = new Map();
      withSignedUrls.forEach((photo) => {
        const albumId = photo.album_id || 'no-album';
        if (!groups.has(albumId)) {
          groups.set(albumId, {
            albumId: photo.album_id,
            albumName: photo.albums?.name || t('albums.noAlbum'),
            description: photo.albums?.description || '',
            photos: [],
          });
        }
        groups.get(albumId).photos.push(photo);
      });

      setAlbumGroups(Array.from(groups.values()));
      setPhotosLoaded(true);
    } catch (err) {
      setGenerationError(err.message || t('editor.photosLoadError'));
    } finally {
      setIsLoadingPhotos(false);
    }
  };

  const handleOpenSourcesPopup = () => {
    setShowSourcesPopup(true);
    loadPhotosForPopup();
  };

  // Lets the user add a fresh photo straight from their device/gallery while
  // picking sources, instead of only being able to choose from photos
  // already saved into an album. Uploaded with no album, so it lands in a
  // "no album" group inside the popup and can be picked like any other.
  const handleUploadSourcePhoto = async (file) => {
    const photo = await api.uploadPhoto(file, null);
    const signedUrl = await api.getSignedPhotoUrl(photo.image_url);
    const enriched = { ...photo, signedUrl, albums: null };

    setAlbumGroups((current) => {
      const index = current.findIndex((group) => !group.albumId);
      if (index === -1) {
        return [{ albumId: null, albumName: t('albums.noAlbum'), description: '', photos: [enriched] }, ...current];
      }
      const next = [...current];
      next[index] = { ...next[index], photos: [enriched, ...next[index].photos] };
      return next;
    });

    return enriched;
  };

  const handleConfirmSources = (photoIds) => {
    const allPhotos = albumGroups.flatMap((group) => group.photos);
    const nextSources = photoIds.map((id) => {
      const photo = allPhotos.find((item) => item.id === id);
      const group = albumGroups.find((entry) => entry.albumId === photo?.album_id);
      return {
        photoId: id,
        storagePath: photo?.image_url,
        signedUrl: photo?.signedUrl,
        description: group?.description || '',
      };
    });
    setSelectedSources(nextSources);
  };

  const removeSource = (photoId) => {
    setSelectedSources((current) => current.filter((source) => source.photoId !== photoId));
  };

  const notifyReady = () => {
    try {
      if (localStorage.getItem(NOTIFICATIONS_STORAGE_KEY) !== 'true') return;
      if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
      new Notification(t('editor.notificationReady'), { body: t('editor.notificationBody') });
    } catch {
      // Notifications are best-effort only.
    }
  };

  const handleGenerate = async () => {
    if (!supabase || isGenerating) return;
    if (!selectedReference) {
      setGenerationError(t('editor.referenceRequired'));
      return;
    }

    setIsGenerating(true);
    setGenerationError('');
    setIsInsufficientBalance(false);
    setResults([]);
    setSavedGenerationId(null);
    setIsFavorited(false);

    try {
      const sourceImages = await Promise.all(
        selectedSources.map(async (source) => ({
          url: await api.getSignedPhotoUrl(source.storagePath),
          description: source.description,
        })),
      );

      const prompt = buildPromptText({
        hasReference: true,
        sources: sourceImages,
        textOverlay: textOverlay.trim(),
        extraNotes: extraNotes.trim(),
      });

      const { data, error } = await supabase.functions.invoke('generate-preview', {
        body: {
          prompt,
          referenceImageUrl: selectedReference.thumbnailUrl,
          sourceImages,
        },
      });

      if (error) {
        const code = await resolveFunctionErrorCode(error);
        const message = await resolveFunctionError(error, t('editor.genericError'));
        const wrapped = new Error(message);
        wrapped.code = code;
        throw wrapped;
      }
      if (!data?.images?.length) throw new Error(t('editor.genericError'));

      setResults(data.images);
      notifyReady();
      if (typeof data.balanceTokens === 'number') onBalanceChange?.(data.balanceTokens);

      // Create the DB row right away (fast single insert) so the user can
      // favorite the result immediately; uploading the actual images to
      // Storage can keep happening in the background afterwards.
      try {
        const generation = await api.createGeneration({
          referenceImageUrl: selectedReference.thumbnailUrl,
          referenceSource: 'youtube',
          textOverlay: textOverlay.trim(),
          extraNotes: extraNotes.trim(),
          sourcePhotoIds: selectedSources.map((source) => source.photoId),
          resultImageUrls: [],
        });
        setSavedGenerationId(generation.id);

        (async () => {
          try {
            const storedPaths = await Promise.all(
              data.images.map((image, index) => api.uploadGenerationResult(generation.id, index, image.url)),
            );
            await supabase
              .from('generations')
              .update({ result_image_urls: storedPaths })
              .eq('id', generation.id);
            onGenerationSaved?.();
          } catch {
            // Non-fatal: the user already has their images on screen.
          }
        })();
      } catch {
        // Non-fatal: images are already shown, just can't be favorited/saved.
      }
    } catch (err) {
      setGenerationError(err.message || t('editor.genericError'));
      setIsInsufficientBalance(err.code === 'insufficient_balance');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleToggleFavorite = async () => {
    if (!savedGenerationId || isTogglingFavorite) return;
    setIsTogglingFavorite(true);
    try {
      if (isFavorited) {
        await api.removeFavorite(savedGenerationId);
      } else {
        await api.addFavorite(savedGenerationId);
      }
      setIsFavorited((current) => !current);
    } catch (err) {
      setGenerationError(err.message || t('editor.favoriteError'));
    } finally {
      setIsTogglingFavorite(false);
    }
  };

  const handleDownload = (image, index) => {
    const link = document.createElement('a');
    link.href = image.url;
    link.download = `preview-${index + 1}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  return (
    <div className="editor-overlay">
      <div className="editor-shell">
        <header className="editor-header">
          <h2>{t('editor.title')}</h2>
          <button type="button" className="modal-close" onClick={onClose} aria-label="Close">×</button>
        </header>

        <div className="editor-columns">
          <div className="editor-column">
            <label className="editor-field">
              <span>{t('editor.referenceLabel')}</span>
              <button type="button" className="editor-picker" onClick={() => setShowReferencePopup(true)}>
                {selectedReference ? (
                  <>
                    <div className="editor-picker-thumb" style={{ backgroundImage: `url(${selectedReference.thumbnailUrl})` }} />
                    <span>{selectedReference.title}</span>
                  </>
                ) : (
                  <span className="editor-picker-empty">{t('editor.referenceEmpty')}</span>
                )}
              </button>
            </label>

            <label className="editor-field">
              <span>{t('editor.sourcesLabel')}</span>
              <div className="editor-sources">
                {selectedSources.map((source) => (
                  <div key={source.photoId} className="editor-source-chip">
                    <div className="editor-source-thumb" style={{ backgroundImage: `url(${source.signedUrl})` }} />
                    <button type="button" onClick={() => removeSource(source.photoId)} aria-label="Remove">×</button>
                  </div>
                ))}
                {selectedSources.length < MAX_SOURCES && (
                  <button type="button" className="editor-add-source" onClick={handleOpenSourcesPopup}>+</button>
                )}
              </div>
            </label>

            <label className="editor-field">
              <span>{t('editor.textLabel')}</span>
              <input
                type="text"
                value={textOverlay}
                onChange={(event) => setTextOverlay(event.target.value)}
                placeholder={t('editor.textPlaceholder')}
              />
            </label>

            <label className="editor-field">
              <span>{t('editor.extraLabel')}</span>
              <textarea
                rows={4}
                value={extraNotes}
                onChange={(event) => setExtraNotes(event.target.value)}
                placeholder={t('editor.extraPlaceholder')}
              />
            </label>

            {generationError && <p className="auth-error">{generationError}</p>}
            {isInsufficientBalance && (
              <button
                type="button"
                className="ghost-btn small-btn"
                onClick={() => onOpenTariffs?.()}
              >
                {t('editor.topUpBalance')}
              </button>
            )}

            <button type="button" className="primary-btn" onClick={handleGenerate} disabled={isGenerating}>
              {isGenerating ? t('editor.generating') : t('editor.generate')}
            </button>
          </div>

          <div className="editor-column editor-results">
            {results.length > 0 && (
              <div className="editor-results-header">
                <h4>{t('editor.resultsTitle')}</h4>
                <button
                  type="button"
                  className="favorite-button"
                  onClick={handleToggleFavorite}
                  disabled={!savedGenerationId || isTogglingFavorite}
                >
                  {isFavorited ? '★' : '☆'}
                </button>
              </div>
            )}

            {results.length === 0 && !isGenerating && (
              <div className="editor-results-empty">{t('editor.resultsEmpty')}</div>
            )}

            {isGenerating && results.length === 0 && (
              <div className="editor-results-grid">
                {[0, 1, 2].map((index) => (
                  <div key={index} className="editor-result-skeleton" />
                ))}
              </div>
            )}

            {results.length > 0 && (
              <div className="editor-results-grid">
                {results.map((image, index) => (
                  <div key={index} className="editor-result-card">
                    <div className="editor-result-image" style={{ backgroundImage: `url(${image.url})` }} />
                    <button type="button" className="ghost-btn small-btn" onClick={() => handleDownload(image, index)}>
                      {t('editor.download')}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {showReferencePopup && (
        <SelectionPopup
          mode="reference"
          referenceCards={referenceCards}
          selectedReferenceId={selectedReference?.id}
          onSelectReference={setSelectedReference}
          onClose={() => setShowReferencePopup(false)}
        />
      )}

      {showSourcesPopup && (
        <SelectionPopup
          mode="sources"
          albumGroups={albumGroups}
          isLoadingPhotos={isLoadingPhotos}
          initialSelectedPhotoIds={selectedSources.map((source) => source.photoId)}
          maxSources={MAX_SOURCES}
          onUploadPhoto={handleUploadSourcePhoto}
          onConfirmSources={handleConfirmSources}
          onClose={() => setShowSourcesPopup(false)}
        />
      )}
    </div>
  );
}
