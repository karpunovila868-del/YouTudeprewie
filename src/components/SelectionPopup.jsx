import { useRef, useState } from 'react';
import Modal from './Modal';
import * as api from '../lib/api';
import { useI18n } from '../lib/i18n';

// mode="reference": single-select from a flat list of reference cards, plus
// an "upload your own" tile so the user isn't limited to the auto-fetched
// YouTube references.
// mode="sources": multi-select photos grouped by album; picking a photo
// automatically carries its parent album's description along.
export default function SelectionPopup({
  mode,
  onClose,
  referenceCards,
  selectedReferenceId,
  onSelectReference,
  albumGroups,
  isLoadingPhotos,
  initialSelectedPhotoIds,
  maxSources,
  onConfirmSources,
  onUploadPhoto,
}) {
  const { t } = useI18n();
  const [checkedIds, setCheckedIds] = useState(() => new Set(initialSelectedPhotoIds || []));
  const [isUploadingReference, setIsUploadingReference] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const [isUploadingSource, setIsUploadingSource] = useState(false);
  const [sourceUploadError, setSourceUploadError] = useState('');
  const fileInputRef = useRef(null);
  const sourceFileInputRef = useRef(null);

  const togglePhoto = (photoId) => {
    setCheckedIds((current) => {
      const next = new Set(current);
      if (next.has(photoId)) {
        next.delete(photoId);
      } else if (next.size < maxSources) {
        next.add(photoId);
      }
      return next;
    });
  };

  const handleUploadSourceFile = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !onUploadPhoto) return;
    if (checkedIds.size >= maxSources) return;

    setIsUploadingSource(true);
    setSourceUploadError('');
    try {
      const photo = await onUploadPhoto(file);
      setCheckedIds((current) => {
        if (current.size >= maxSources) return current;
        const next = new Set(current);
        next.add(photo.id);
        return next;
      });
    } catch (err) {
      setSourceUploadError(err.message || t('selectionPopup.uploadPhotoError'));
    } finally {
      setIsUploadingSource(false);
    }
  };

  const handleUploadReference = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setIsUploadingReference(true);
    setUploadError('');
    try {
      const { signedUrl } = await api.uploadReferenceImage(file);
      onSelectReference({
        id: `custom-${crypto.randomUUID()}`,
        title: t('selectionPopup.yourReference'),
        thumbnailUrl: signedUrl,
        custom: true,
      });
      onClose();
    } catch (err) {
      setUploadError(err.message || t('selectionPopup.uploadError'));
    } finally {
      setIsUploadingReference(false);
    }
  };

  if (mode === 'reference') {
    return (
      <Modal title={t('selectionPopup.referenceTitle')} onClose={onClose} wide>
        {uploadError && <p className="auth-error">{uploadError}</p>}
        <div className="popup-reference-grid">
          <button
            type="button"
            className="popup-reference-card popup-reference-upload"
            onClick={() => fileInputRef.current?.click()}
            disabled={isUploadingReference}
          >
            <div className="popup-reference-thumb popup-reference-upload-thumb">
              <span>{isUploadingReference ? t('selectionPopup.uploading') : '+'}</span>
            </div>
            <span>{t('selectionPopup.uploadOwn')}</span>
          </button>
          <input ref={fileInputRef} type="file" accept="image/*" hidden onChange={handleUploadReference} />

          {referenceCards.map((card) => (
            <button
              type="button"
              key={card.id}
              className={card.id === selectedReferenceId ? 'popup-reference-card selected' : 'popup-reference-card'}
              onClick={() => {
                onSelectReference(card);
                onClose();
              }}
            >
              <div
                className="popup-reference-thumb"
                style={card.thumbnailUrl
                  ? { backgroundImage: `url(${card.thumbnailUrl})` }
                  : { background: `linear-gradient(135deg, #0b0912 0%, ${card.accent || '#b6a4ff'} 100%)` }}
              />
              <span>{card.title}</span>
            </button>
          ))}
        </div>
        {referenceCards.length === 0 && <p className="popup-empty">{t('selectionPopup.referenceEmpty')}</p>}
      </Modal>
    );
  }

  const selectedCount = checkedIds.size;

  return (
    <Modal title={t('selectionPopup.sourcesTitle')} onClose={onClose} wide>
      <p className="popup-hint">{t('selectionPopup.hint', { max: maxSources })}</p>

      {onUploadPhoto && (
        <div className="popup-upload-row">
          <button
            type="button"
            className="ghost-btn small-btn"
            onClick={() => sourceFileInputRef.current?.click()}
            disabled={isUploadingSource || selectedCount >= maxSources}
          >
            {isUploadingSource ? t('selectionPopup.uploading') : `+ ${t('selectionPopup.uploadPhoto')}`}
          </button>
          <input ref={sourceFileInputRef} type="file" accept="image/*" hidden onChange={handleUploadSourceFile} />
        </div>
      )}
      {sourceUploadError && <p className="auth-error">{sourceUploadError}</p>}

      {isLoadingPhotos && <p className="popup-empty">{t('selectionPopup.loadingPhotos')}</p>}

      {!isLoadingPhotos && albumGroups.length === 0 && (
        <p className="popup-empty">{t('selectionPopup.noPhotos')}</p>
      )}

      {!isLoadingPhotos && albumGroups.map((group) => (
        <div key={group.albumId || 'no-album'} className="popup-album-group">
          <h4>{group.albumName}</h4>
          <div className="popup-photo-grid">
            {group.photos.map((photo) => {
              const checked = checkedIds.has(photo.id);
              const disabled = !checked && selectedCount >= maxSources;
              return (
                <button
                  type="button"
                  key={photo.id}
                  className={checked ? 'popup-photo-card selected' : 'popup-photo-card'}
                  disabled={disabled}
                  onClick={() => togglePhoto(photo.id)}
                >
                  <div className="popup-photo-thumb" style={{ backgroundImage: `url(${photo.signedUrl})` }} />
                  {checked && <span className="popup-photo-check">✓</span>}
                </button>
              );
            })}
          </div>
        </div>
      ))}

      <div className="popup-footer">
        <span>{t('selectionPopup.selectedCount', { count: selectedCount, max: maxSources })}</span>
        <button
          type="button"
          className="primary-btn small-btn"
          onClick={() => {
            onConfirmSources(Array.from(checkedIds));
            onClose();
          }}
        >
          {t('selectionPopup.done')}
        </button>
      </div>
    </Modal>
  );
}
