import React, { useState, useRef, useEffect } from 'react';
import { Camera, Image as ImageIcon, Smile, Sparkles, Check, Trash2, X, RefreshCw, AlertCircle } from 'lucide-react';
import { api } from '../../lib/api.js';
import { PALETTE_COLORS, PRESET_AVATAR_KEYS, PRESET_AVATAR_INFO, STUDY_EMOJIS, PresetSvg, PresetKey } from './presetAvatars.js';

interface AvatarPickerPanelProps {
  currentType?: 'photo' | 'emoji' | 'preset' | null;
  currentValue?: string | null;
  currentBg?: string | null;
  onAvatarSaved: (saved: { avatar_type: string; avatar_value: string; avatar_bg: string | null; completion?: any }) => void;
  onClose: () => void;
}

export const AvatarPickerPanel: React.FC<AvatarPickerPanelProps> = ({
  currentType,
  currentValue,
  currentBg,
  onAvatarSaved,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'photo' | 'emoji' | 'preset'>(currentType || 'emoji');
  const [selectedBg, setSelectedBg] = useState<string>(currentBg || PALETTE_COLORS[0].hex);
  const [selectedEmoji, setSelectedEmoji] = useState<string>(currentType === 'emoji' && currentValue ? currentValue : STUDY_EMOJIS[0]);
  const [selectedPreset, setSelectedPreset] = useState<PresetKey>(
    currentType === 'preset' && PRESET_AVATAR_KEYS.includes(currentValue as PresetKey)
      ? (currentValue as PresetKey)
      : 'owl'
  );

  // Photo state
  const [photoPreview, setPhotoPreview] = useState<string | null>(currentType === 'photo' ? '/api/profile/avatar' : null);
  const [croppedBlob, setCroppedBlob] = useState<Blob | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [isProcessingPhoto, setIsProcessingPhoto] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // General saving state
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Close on Escape key press
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  /**
   * Process and crop uploaded image in client canvas to 256x256 WebP/PNG.
   * Enforces 5 MB input limit and produces <= 100 KB payload while stripping EXIF.
   */
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setPhotoError(null);
    setErrorMsg(null);

    // 1. Max 5 MB check
    if (file.size > 5 * 1024 * 1024) {
      setPhotoError('Selected image is too large. Please choose an image under 5 MB.');
      return;
    }

    // 2. Type check
    const validMimes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp'];
    if (!validMimes.includes(file.type.toLowerCase())) {
      setPhotoError('Only PNG, JPEG, or WebP images are allowed.');
      return;
    }

    setIsProcessingPhoto(true);
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = 256;
          canvas.height = 256;
          const ctx = canvas.getContext('2d');
          if (!ctx) throw new Error('Canvas context unavailable');

          // Center-square crop calculation
          const minSide = Math.min(img.width, img.height);
          const startX = (img.width - minSide) / 2;
          const startY = (img.height - minSide) / 2;

          ctx.drawImage(img, startX, startY, minSide, minSide, 0, 0, 256, 256);

          canvas.toBlob(
            (blob) => {
              setIsProcessingPhoto(false);
              if (!blob) {
                setPhotoError('Failed to process image crop.');
                return;
              }
              if (blob.size > 100 * 1024) {
                // If slightly over 100 KB, re-export as webp quality 0.8
                canvas.toBlob(
                  (compressedBlob) => {
                    if (compressedBlob) {
                      setCroppedBlob(compressedBlob);
                      setPhotoPreview(canvas.toDataURL('image/webp', 0.8));
                    }
                  },
                  'image/webp',
                  0.8
                );
              } else {
                setCroppedBlob(blob);
                setPhotoPreview(canvas.toDataURL(blob.type));
              }
            },
            'image/webp',
            0.85
          );
        } catch (cropErr: any) {
          setIsProcessingPhoto(false);
          setPhotoError('Error cropping image: ' + cropErr.message);
        }
      };
      img.onerror = () => {
        setIsProcessingPhoto(false);
        setPhotoError('Failed to decode image.');
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  };

  const handleSavePhoto = async () => {
    if (!croppedBlob && !photoPreview) return;
    try {
      setSaving(true);
      setErrorMsg(null);
      let res;
      if (croppedBlob) {
        res = await api.user.uploadAvatarPhoto(croppedBlob, 'avatar.webp');
      } else {
        res = await api.user.updateAvatar({
          avatar_type: 'photo',
          avatar_value: '/api/profile/avatar',
          avatar_bg: null,
        });
      }
      onAvatarSaved({
        avatar_type: 'photo',
        avatar_value: '/api/profile/avatar',
        avatar_bg: null,
        completion: res.completion,
      });
      onClose();
    } catch (err: any) {
      console.error('Save photo error:', err);
      setErrorMsg(err.message || 'Failed to save photo');
    } finally {
      setSaving(false);
    }
  };

  const handleRemovePhoto = async () => {
    try {
      setSaving(true);
      setErrorMsg(null);
      const res = await api.user.deleteAvatar();
      setPhotoPreview(null);
      setCroppedBlob(null);
      onAvatarSaved({
        avatar_type: '',
        avatar_value: '',
        avatar_bg: null,
        completion: res.completion,
      });
    } catch (err: any) {
      console.error('Remove avatar error:', err);
      setErrorMsg(err.message || 'Failed to remove avatar');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveEmoji = async () => {
    try {
      setSaving(true);
      setErrorMsg(null);
      const res = await api.user.updateAvatar({
        avatar_type: 'emoji',
        avatar_value: selectedEmoji,
        avatar_bg: selectedBg,
      });
      onAvatarSaved({
        avatar_type: 'emoji',
        avatar_value: selectedEmoji,
        avatar_bg: selectedBg,
        completion: res.completion,
      });
      onClose();
    } catch (err: any) {
      console.error('Save emoji error:', err);
      setErrorMsg(err.message || 'Failed to save emoji');
    } finally {
      setSaving(false);
    }
  };

  const handleSavePreset = async () => {
    try {
      setSaving(true);
      setErrorMsg(null);
      const res = await api.user.updateAvatar({
        avatar_type: 'preset',
        avatar_value: selectedPreset,
        avatar_bg: selectedBg,
      });
      onAvatarSaved({
        avatar_type: 'preset',
        avatar_value: selectedPreset,
        avatar_bg: selectedBg,
        completion: res.completion,
      });
      onClose();
    } catch (err: any) {
      console.error('Save preset error:', err);
      setErrorMsg(err.message || 'Failed to save preset');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      id="avatar-picker-panel"
      data-testid="avatar-picker-panel"
      className="p-5 sm:p-6 rounded-2xl bg-white dark:bg-[#241B1D] border-2 border-[#7B3F57]/30 dark:border-[#FFB7C5]/30 shadow-md flex flex-col gap-5 animate-fadeIn"
      role="region"
      aria-label="Avatar Picker Panel"
    >
      {/* Top Header */}
      <div className="flex items-center justify-between border-b border-[#E8DDE0] dark:border-[#4A383C] pb-3">
        <div className="flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-[#7B3F57] dark:text-[#FFB7C5]" />
          <h3 className="font-bold text-base sm:text-lg text-[var(--primitive-ink)] dark:text-white">
            Choose Your Study Avatar
          </h3>
        </div>
        <button
          type="button"
          id="btn-cancel-avatar"
          data-testid="btn-cancel-avatar"
          onClick={onClose}
          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-gray-500 hover:text-[var(--primitive-ink)] dark:hover:text-white transition-colors cursor-pointer"
          aria-label="Close avatar picker"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Tabs */}
      <div className="flex rounded-xl bg-[#F7F1F3] dark:bg-[#1D1618] p-1 gap-1">
        <button
          type="button"
          id="tab-avatar-emoji"
          data-testid="tab-avatar-emoji"
          onClick={() => setActiveTab('emoji')}
          className={`min-h-[44px] flex-1 flex items-center justify-center gap-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'emoji'
              ? 'bg-white dark:bg-[#2E2325] text-[#7B3F57] dark:text-[#FFB7C5] shadow-xs'
              : 'text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] hover:text-[var(--primitive-ink)]'
          }`}
        >
          <Smile className="w-4 h-4" />
          <span>Emoji</span>
        </button>

        <button
          type="button"
          id="tab-avatar-preset"
          data-testid="tab-avatar-preset"
          onClick={() => setActiveTab('preset')}
          className={`min-h-[44px] flex-1 flex items-center justify-center gap-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'preset'
              ? 'bg-white dark:bg-[#2E2325] text-[#7B3F57] dark:text-[#FFB7C5] shadow-xs'
              : 'text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] hover:text-[var(--primitive-ink)]'
          }`}
        >
          <Sparkles className="w-4 h-4" />
          <span>Illustrated</span>
        </button>

        <button
          type="button"
          id="tab-avatar-photo"
          data-testid="tab-avatar-photo"
          onClick={() => setActiveTab('photo')}
          className={`min-h-[44px] flex-1 flex items-center justify-center gap-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${
            activeTab === 'photo'
              ? 'bg-white dark:bg-[#2E2325] text-[#7B3F57] dark:text-[#FFB7C5] shadow-xs'
              : 'text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)] hover:text-[var(--primitive-ink)]'
          }`}
        >
          <ImageIcon className="w-4 h-4" />
          <span>Photo</span>
        </button>
      </div>

      {/* Error Banner */}
      {(errorMsg || photoError) && (
        <div
          id="avatar-picker-error"
          data-testid="avatar-picker-error"
          className="p-3.5 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 flex items-center justify-between gap-3 text-xs text-red-800 dark:text-red-200"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-600 dark:text-red-400 shrink-0" />
            <span>{errorMsg || photoError}</span>
          </div>
          <button
            type="button"
            id="btn-retry-avatar"
            data-testid="btn-retry-avatar"
            onClick={() => {
              setErrorMsg(null);
              setPhotoError(null);
            }}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-xs font-bold underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* ==================== TAB: EMOJI ==================== */}
      {activeTab === 'emoji' && (
        <div className="flex flex-col gap-4 animate-fadeIn">
          {/* Live Preview */}
          <div className="flex items-center gap-4 p-3 rounded-xl bg-[#F7F1F3] dark:bg-[#1D1618]">
            <div
              style={{ backgroundColor: selectedBg }}
              className="w-16 h-16 rounded-full flex items-center justify-center text-3xl shadow-xs shrink-0 select-none border border-black/5"
            >
              <span>{selectedEmoji}</span>
            </div>
            <div className="flex flex-col">
              <span className="font-bold text-sm text-[var(--primitive-ink)] dark:text-white">
                Emoji Avatar Preview
              </span>
              <span className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                Selected: {selectedEmoji} on {PALETTE_COLORS.find((c) => c.hex === selectedBg)?.name || 'Custom'}
              </span>
            </div>
          </div>

          {/* Palette Color Selection */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold text-[var(--primitive-ink)] dark:text-white">
              Background Color
            </label>
            <div className="flex items-center gap-2.5 flex-wrap">
              {PALETTE_COLORS.map((c) => {
                const isSelected = selectedBg === c.hex;
                const cleanHex = c.hex.replace('#', '');
                const slug = c.name.toLowerCase().replace(/\s+/g, '-');
                return (
                  <button
                    key={c.hex}
                    type="button"
                    id={`swatch-emoji-${cleanHex}`}
                    data-testid={`color-swatch-${slug}`}
                    onClick={() => setSelectedBg(c.hex)}
                    style={{ backgroundColor: c.hex, width: '44px', height: '44px' }}
                    className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center transition-transform cursor-pointer border ${
                      isSelected ? 'ring-2 ring-offset-2 ring-[#7B3F57] dark:ring-[#FFB7C5] scale-105' : 'hover:scale-105'
                    }`}
                    title={c.name}
                    aria-label={`Select background ${c.name}`}
                  >
                    {isSelected && <Check className="w-4 h-4 text-[#1A1A1A]" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 48 Neutral Emojis Grid */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold text-[var(--primitive-ink)] dark:text-white">
              Choose Study Emoji (48 neutral icons)
            </label>
            <div
              id="emoji-grid"
              data-testid="emoji-grid"
              className="grid grid-cols-6 sm:grid-cols-8 gap-2 max-h-48 overflow-y-auto p-1.5 rounded-xl border border-[#E8DDE0] dark:border-[#4A383C]"
            >
              {STUDY_EMOJIS.map((emoji, idx) => {
                const isSelected = selectedEmoji === emoji;
                return (
                  <button
                    key={idx}
                    type="button"
                    data-testid={`emoji-option-${idx}`}
                    data-emoji={emoji}
                    onClick={() => setSelectedEmoji(emoji)}
                    className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center text-xl transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#7B3F57]/15 dark:bg-[#FFB7C5]/20 ring-2 ring-[#7B3F57] dark:ring-[#FFB7C5] scale-105'
                        : 'hover:bg-gray-100 dark:hover:bg-gray-800'
                    }`}
                    aria-label={`Emoji ${emoji}`}
                  >
                    <span>{emoji}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-xl text-xs font-bold text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              id="btn-save-emoji"
              data-testid="btn-save-emoji"
              disabled={saving}
              onClick={handleSaveEmoji}
              className="min-h-[44px] px-6 rounded-xl text-xs font-bold bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#171214] hover:opacity-90 transition-all shadow-xs cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Set Emoji Avatar'}
            </button>
          </div>
        </div>
      )}

      {/* ==================== TAB: PRESETS ==================== */}
      {activeTab === 'preset' && (
        <div className="flex flex-col gap-4 animate-fadeIn">
          {/* Live Preview */}
          <div className="flex items-center gap-4 p-3 rounded-xl bg-[#F7F1F3] dark:bg-[#1D1618]">
            <div
              style={{ backgroundColor: selectedBg }}
              className="w-16 h-16 rounded-full flex items-center justify-center p-2 shadow-xs shrink-0 select-none border border-black/5"
            >
              <PresetSvg name={selectedPreset} />
            </div>
            <div className="flex flex-col">
              <span className="font-bold text-sm text-[var(--primitive-ink)] dark:text-white">
                {PRESET_AVATAR_INFO[selectedPreset]?.name || 'Illustrated Avatar'}
              </span>
              <span className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                {PRESET_AVATAR_INFO[selectedPreset]?.description || 'Original study persona'}
              </span>
            </div>
          </div>

          {/* Palette Color Selection */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold text-[var(--primitive-ink)] dark:text-white">
              Background Color
            </label>
            <div className="flex items-center gap-2.5 flex-wrap">
              {PALETTE_COLORS.map((c) => {
                const isSelected = selectedBg === c.hex;
                const cleanHex = c.hex.replace('#', '');
                const slug = c.name.toLowerCase().replace(/\s+/g, '-');
                return (
                  <button
                    key={c.hex}
                    type="button"
                    id={`swatch-preset-${cleanHex}`}
                    data-testid={`preset-color-swatch-${slug}`}
                    onClick={() => setSelectedBg(c.hex)}
                    style={{ backgroundColor: c.hex, width: '44px', height: '44px' }}
                    className={`min-h-[44px] min-w-[44px] rounded-xl flex items-center justify-center transition-transform cursor-pointer border ${
                      isSelected ? 'ring-2 ring-offset-2 ring-[#7B3F57] dark:ring-[#FFB7C5] scale-105' : 'hover:scale-105'
                    }`}
                    title={c.name}
                    aria-label={`Select background ${c.name}`}
                  >
                    {isSelected && <Check className="w-4 h-4 text-[#1A1A1A]" />}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 12 Illustrated Presets Grid */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-bold text-[var(--primitive-ink)] dark:text-white">
              Choose Preset Character (12 original SVG designs)
            </label>
            <div
              id="preset-grid"
              data-testid="preset-grid"
              className="grid grid-cols-3 sm:grid-cols-4 gap-2.5 max-h-56 overflow-y-auto p-1.5 rounded-xl border border-[#E8DDE0] dark:border-[#4A383C]"
            >
              {PRESET_AVATAR_KEYS.map((key) => {
                const isSelected = selectedPreset === key;
                const info = PRESET_AVATAR_INFO[key];
                return (
                  <button
                    key={key}
                    type="button"
                    id={`preset-${key}`}
                    data-testid={`preset-option-${key}`}
                    onClick={() => setSelectedPreset(key)}
                    className={`min-h-[52px] p-2 rounded-xl flex items-center gap-2 transition-all cursor-pointer border text-left ${
                      isSelected
                        ? 'bg-[#7B3F57]/10 dark:bg-[#FFB7C5]/15 border-[#7B3F57] dark:border-[#FFB7C5] ring-2 ring-[#7B3F57] dark:ring-[#FFB7C5]'
                        : 'bg-white dark:bg-[#2E2325] border-[#E8DDE0] dark:border-[#4A383C] hover:border-gray-400'
                    }`}
                    aria-label={`Select ${info.name}`}
                  >
                    <div
                      style={{ backgroundColor: selectedBg }}
                      className="w-9 h-9 rounded-full flex items-center justify-center p-1.5 shrink-0"
                    >
                      <PresetSvg name={key} />
                    </div>
                    <div className="flex flex-col min-w-0">
                      <span className="font-bold text-xs truncate text-[var(--primitive-ink)] dark:text-white">
                        {info.name}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-xl text-xs font-bold text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              id="btn-save-preset"
              data-testid="btn-save-preset"
              disabled={saving}
              onClick={handleSavePreset}
              className="min-h-[44px] px-6 rounded-xl text-xs font-bold bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#171214] hover:opacity-90 transition-all shadow-xs cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Set Illustrated Avatar'}
            </button>
          </div>
        </div>
      )}

      {/* ==================== TAB: PHOTO ==================== */}
      {activeTab === 'photo' && (
        <div className="flex flex-col gap-4 animate-fadeIn">
          {/* Photo guidelines */}
          <div className="p-3 rounded-xl bg-[#F7F1F3] dark:bg-[#1D1618] flex flex-col gap-1 text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
            <span className="font-bold text-[var(--primitive-ink)] dark:text-white">
              Student Privacy Guarantee
            </span>
            <p>
              Photos are strictly private to you. In leaderboards and public forums, your photo is never shown (only an initial or emoji appears). Photos are auto-cropped to 256×256 and stripped of all metadata.
            </p>
          </div>

          {/* Photo Preview and Upload Controls */}
          <div className="flex flex-col sm:flex-row items-center gap-5 p-4 rounded-xl border border-dashed border-[#E8DDE0] dark:border-[#4A383C] bg-white dark:bg-[#1E1719]">
            {/* Circle Preview */}
            <div
              id="avatar-photo-preview"
              data-testid="avatar-photo-preview"
              className="relative w-24 h-24 rounded-full overflow-hidden bg-gray-100 dark:bg-gray-800 border-2 border-[#7B3F57] dark:border-[#FFB7C5] flex items-center justify-center shrink-0 shadow-sm"
            >
              {photoPreview ? (
                <img src={photoPreview} alt="Avatar Crop Preview" className="w-full h-full object-cover" />
              ) : (
                <Camera className="w-8 h-8 text-gray-400" />
              )}
              {isProcessingPhoto && (
                <div className="absolute inset-0 bg-black/40 flex items-center justify-center">
                  <RefreshCw className="w-5 h-5 text-white animate-spin" />
                </div>
              )}
            </div>

            <div className="flex flex-col gap-2.5 flex-1 w-full text-center sm:text-left">
              <span className="font-bold text-sm text-[var(--primitive-ink)] dark:text-white">
                {photoPreview ? 'Photo Selected (256×256 square crop)' : 'Choose a profile photo'}
              </span>
              <p className="text-xs text-[var(--primitive-text-secondary-light)] dark:text-[var(--primitive-text-secondary-dark)]">
                PNG, JPEG or WebP up to 5 MB. Stored size optimized to ≤ 100 KB.
              </p>

              <div className="flex items-center gap-2.5 flex-wrap justify-center sm:justify-start">
                <input
                  ref={fileInputRef}
                  type="file"
                  id="input-avatar-photo"
                  data-testid="input-avatar-photo"
                  accept="image/png,image/jpeg,image/webp,image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <button
                  type="button"
                  id="btn-choose-file"
                  data-testid="btn-choose-file"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-bold bg-[#7B3F57]/10 dark:bg-[#FFB7C5]/15 text-[#7B3F57] dark:text-[#FFB7C5] hover:bg-[#7B3F57]/20 transition-colors cursor-pointer"
                >
                  {photoPreview ? 'Change Image...' : 'Choose Image...'}
                </button>

                {photoPreview && (
                  <button
                    type="button"
                    id="btn-remove-photo"
                    data-testid="btn-remove-photo"
                    disabled={saving}
                    onClick={handleRemovePhoto}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-bold text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors cursor-pointer flex items-center gap-1.5"
                  >
                    <Trash2 className="w-4 h-4" />
                    <span>Remove photo</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 rounded-xl text-xs font-bold text-gray-500 hover:text-gray-700 dark:hover:text-gray-300 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              id="btn-save-photo"
              data-testid="btn-save-photo"
              disabled={saving || (!croppedBlob && !photoPreview)}
              onClick={handleSavePhoto}
              className="min-h-[44px] px-6 rounded-xl text-xs font-bold bg-[#7B3F57] dark:bg-[#FFB7C5] text-white dark:text-[#171214] hover:opacity-90 transition-all shadow-xs cursor-pointer disabled:opacity-50"
            >
              {saving ? 'Saving...' : 'Set Photo Avatar'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

