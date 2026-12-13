import React, { useRef, useState } from 'react';
import {
  Camera,
  ImagePlus,
  Trash2,
  RefreshCw,
  X,
  ChevronLeft,
  ChevronRight,
  Download,
  Box,
  FileText,
  ZoomIn,
} from 'lucide-react';
import { cn } from '@/lib/format';
import { OverlayPortal } from '@/components/ui/Primitives';
import { apiRequest } from '@/lib/api';
import { toast } from 'sonner';

export interface MediaItem {
  id: string;
  fileName: string;
  storagePath: string;
  mimeType?: string;
  kind?: string;
  caption?: string | null;
  category?: string;
  createdAt?: string;
  /** Present only for local draft files not yet uploaded */
  file?: File;
}

/**
 * Lightly resizes massive mobile camera shots (>2200px) so Android camera photos
 * upload instantaneously while remaining crystal sharp.
 */
async function optimizeCameraImage(file: File): Promise<File> {
  if (!file.type.startsWith('image/') || file.size < 1.2 * 1024 * 1024) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const maxDim = 2200;
    if (bitmap.width <= maxDim && bitmap.height <= maxDim) {
      bitmap.close();
      return file;
    }
    const scale = maxDim / Math.max(bitmap.width, bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      bitmap.close();
      return file;
    }
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.88),
    );
    if (!blob) return file;
    return new File([blob], file.name.replace(/\.[^.]+$/, '.jpg'), { type: 'image/jpeg' });
  } catch {
    return file;
  }
}

/**
 * Universal Photo & File Manager supporting:
 * - Android native camera capture (`capture="environment"`)
 * - Gallery / multi-file upload
 * - Full-screen Lightbox preview with navigation
 * - In-place Replace Photo & Delete Photo
 * - Both Live API mode (orders, completed works, patients, doctors) AND Draft mode (before entity creation)
 */
export const PhotoManager: React.FC<{
  items: MediaItem[];
  readOnly?: boolean;
  allowAllFiles?: boolean;
  compact?: boolean;
  emptyText?: string;
  onAddFiles?: (files: File[]) => Promise<void> | void;
  onReplaceItem?: (item: MediaItem, newFile: File) => Promise<void> | void;
  onDeleteItem?: (item: MediaItem) => Promise<void> | void;
  onOpenStl?: (item: MediaItem) => void;
}> = ({
  items,
  readOnly = false,
  allowAllFiles = false,
  compact = false,
  emptyText = 'Додайте фото з камери або галереї',
  onAddFiles,
  onReplaceItem,
  onDeleteItem,
  onOpenStl,
}) => {
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);

  const [busy, setBusy] = useState(false);
  const [replacingItem, setReplacingItem] = useState<MediaItem | null>(null);
  const [lightboxIdx, setLightboxIdx] = useState<number | null>(null);

  const imageItems = items.filter(
    (it) =>
      it.kind === 'photo' ||
      it.kind === 'completed_work' ||
      it.mimeType?.startsWith('image/') ||
      /\.(jpe?g|png|webp|gif|heic)$/i.test(it.fileName || ''),
  );

  const handlePickedFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || !onAddFiles) return;
    setBusy(true);
    try {
      const prepared: File[] = [];
      for (const f of Array.from(fileList)) {
        prepared.push(await optimizeCameraImage(f));
      }
      await onAddFiles(prepared);
    } catch (err: any) {
      toast.error(err?.message || 'Помилка завантаження фото');
    } finally {
      setBusy(false);
    }
  };

  const handleReplacePicked = async (fileList: FileList | null) => {
    const file = fileList?.[0];
    if (!file || !replacingItem || !onReplaceItem) return;
    setBusy(true);
    try {
      const prepared = await optimizeCameraImage(file);
      await onReplaceItem(replacingItem, prepared);
      toast.success('Зображення замінено');
    } catch (err: any) {
      toast.error(err?.message || 'Не вдалося замінити зображення');
    } finally {
      setBusy(false);
      setReplacingItem(null);
    }
  };

  const handleDelete = async (item: MediaItem) => {
    if (!onDeleteItem) return;
    setBusy(true);
    try {
      await onDeleteItem(item);
      setLightboxIdx(null);
    } catch (err: any) {
      toast.error(err?.message || 'Не вдалося видалити файл');
    } finally {
      setBusy(false);
    }
  };

  const acceptAttr = allowAllFiles ? 'image/*,.stl,.obj,.ply,.pdf' : 'image/*';
  const activeLightbox = lightboxIdx !== null ? imageItems[lightboxIdx] : null;

  return (
    <div className="space-y-3">
      {/* Hidden File Inputs (Camera + Gallery + Replace) */}
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          handlePickedFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={galleryInputRef}
        type="file"
        accept={acceptAttr}
        multiple
        className="hidden"
        onChange={(e) => {
          handlePickedFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={replaceInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          handleReplacePicked(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Action Buttons: Native Camera (Android) + Gallery */}
      {!readOnly && onAddFiles && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => cameraInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold btn-primary-themed shadow-xs hover:shadow transition cursor-pointer disabled:opacity-50"
          >
            <Camera className="w-3.5 h-3.5" />
            <span>{busy ? 'Завантаження...' : 'Зробити фото'}</span>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => galleryInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-semibold surface-card border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-[var(--accent)] transition cursor-pointer disabled:opacity-50"
          >
            <ImagePlus className="w-3.5 h-3.5 accent-text" />
            <span>{allowAllFiles ? 'Галерея / STL / PDF' : 'Обрати з галереї'}</span>
          </button>
        </div>
      )}

      {/* Thumbnails Grid */}
      {items.length === 0 ? (
        <div className="p-4 radius-control border border-dashed border-slate-300/80 dark:border-slate-700/80 text-center text-xs text-slate-400">
          {emptyText}
        </div>
      ) : (
        <div
          className={cn(
            'grid gap-2.5',
            compact ? 'grid-cols-3 sm:grid-cols-4' : 'grid-cols-2 sm:grid-cols-3 md:grid-cols-4',
          )}
        >
          {items.map((item) => {
            const isImg =
              item.kind === 'photo' ||
              item.kind === 'completed_work' ||
              item.mimeType?.startsWith('image/') ||
              /\.(jpe?g|png|webp|gif|heic)$/i.test(item.fileName || '');
            const isStl = item.kind === 'stl' || /\.stl$/i.test(item.fileName || '');
            const imgIndex = isImg ? imageItems.findIndex((x) => x.id === item.id) : -1;

            return (
              <div
                key={item.id}
                className="group relative surface-card border border-slate-200/75 dark:border-slate-800 overflow-hidden"
              >
                {isImg ? (
                  <button
                    type="button"
                    onClick={() => setLightboxIdx(imgIndex >= 0 ? imgIndex : 0)}
                    className="block w-full relative overflow-hidden cursor-pointer"
                  >
                    <img
                      src={item.storagePath}
                      alt={item.fileName}
                      className={cn(
                        'w-full object-cover transition duration-200 group-hover:scale-[1.03]',
                        compact ? 'h-22' : 'h-28 sm:h-32',
                      )}
                    />
                    <span className="absolute bottom-1.5 right-1.5 w-6 h-6 rounded-full bg-black/50 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition">
                      <ZoomIn className="w-3.5 h-3.5" />
                    </span>
                  </button>
                ) : (
                  <div
                    className={cn(
                      'flex flex-col items-center justify-center p-3 text-center bg-slate-50 dark:bg-slate-950/60',
                      compact ? 'h-22' : 'h-28 sm:h-32',
                    )}
                  >
                    {isStl ? (
                      <>
                        <Box className="w-7 h-7 accent-text mb-1" />
                        {onOpenStl && (
                          <button
                            type="button"
                            onClick={() => onOpenStl(item)}
                            className="text-[11px] font-bold accent-text hover:underline cursor-pointer"
                          >
                            3D-перегляд
                          </button>
                        )}
                      </>
                    ) : (
                      <>
                        <FileText className="w-7 h-7 text-slate-400 mb-1" />
                        <a
                          href={item.storagePath}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[11px] font-bold accent-text hover:underline"
                        >
                          Відкрити
                        </a>
                      </>
                    )}
                  </div>
                )}

                {/* Quick Replace & Delete Controls */}
                {!readOnly && (onReplaceItem || onDeleteItem) && (
                  <div className="absolute top-1.5 right-1.5 flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition">
                    {isImg && onReplaceItem && (
                      <button
                        type="button"
                        title="Замінити фото"
                        onClick={(e) => {
                          e.stopPropagation();
                          setReplacingItem(item);
                          replaceInputRef.current?.click();
                        }}
                        className="w-6.5 h-6.5 rounded-full bg-slate-900/75 hover:bg-blue-600 text-white flex items-center justify-center cursor-pointer shadow"
                      >
                        <RefreshCw className="w-3 h-3" />
                      </button>
                    )}
                    {onDeleteItem && (
                      <button
                        type="button"
                        title="Видалити"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDelete(item);
                        }}
                        className="w-6.5 h-6.5 rounded-full bg-slate-900/75 hover:bg-rose-600 text-white flex items-center justify-center cursor-pointer shadow"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                )}

                <div className="px-2 py-1 text-[10px] truncate text-slate-500 dark:text-slate-400 border-t border-slate-100 dark:border-slate-800/80">
                  {item.caption || item.fileName}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Full-Screen Photo Lightbox */}
      {activeLightbox && lightboxIdx !== null && (
        <OverlayPortal>
        <div
          className="fixed inset-0 z-[70] bg-slate-950/92 backdrop-blur-md flex flex-col animate-fadeIn"
          onClick={() => setLightboxIdx(null)}
        >
          <div
            className="flex items-center justify-between gap-3 px-4 py-3 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate">
                {activeLightbox.caption || activeLightbox.fileName}
              </div>
              <div className="text-xs text-slate-400">
                {lightboxIdx + 1} / {imageItems.length}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <a
                href={activeLightbox.storagePath}
                download={activeLightbox.fileName}
                className="w-9 h-9 rounded-full bg-white/12 hover:bg-white/20 flex items-center justify-center text-white"
                title="Завантажити"
              >
                <Download className="w-4 h-4" />
              </a>
              {!readOnly && onReplaceItem && (
                <button
                  type="button"
                  onClick={() => {
                    setReplacingItem(activeLightbox);
                    replaceInputRef.current?.click();
                  }}
                  className="w-9 h-9 rounded-full bg-white/12 hover:bg-blue-500 flex items-center justify-center text-white cursor-pointer"
                  title="Замінити фото"
                >
                  <RefreshCw className="w-4 h-4" />
                </button>
              )}
              {!readOnly && onDeleteItem && (
                <button
                  type="button"
                  onClick={() => handleDelete(activeLightbox)}
                  className="w-9 h-9 rounded-full bg-white/12 hover:bg-rose-600 flex items-center justify-center text-white cursor-pointer"
                  title="Видалити фото"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setLightboxIdx(null)}
                className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          <div
            className="flex-1 flex items-center justify-center relative px-4 pb-6 min-h-0"
            onClick={(e) => e.stopPropagation()}
          >
            {imageItems.length > 1 && (
              <button
                type="button"
                onClick={() =>
                  setLightboxIdx((i) => ((i ?? 0) - 1 + imageItems.length) % imageItems.length)
                }
                className="absolute left-3 sm:left-6 w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
            )}

            <img
              src={activeLightbox.storagePath}
              alt={activeLightbox.fileName}
              className="max-h-[82vh] max-w-[90vw] object-contain rounded-2xl shadow-2xl"
            />

            {imageItems.length > 1 && (
              <button
                type="button"
                onClick={() => setLightboxIdx((i) => ((i ?? 0) + 1) % imageItems.length)}
                className="absolute right-3 sm:right-6 w-11 h-11 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
              >
                <ChevronRight className="w-6 h-6" />
              </button>
            )}
          </div>
        </div>
        </OverlayPortal>
      )}
    </div>
  );
};

/**
 * Helper to upload an array of File objects to universal /media/upload endpoint.
 */
export async function uploadEntityMedia(
  entityType: 'patient' | 'doctor' | 'employee' | 'order' | 'order_item' | 'comment',
  entityId: string,
  files: File[],
  options?: { kind?: string; setAsAvatar?: boolean },
) {
  const uploaded: MediaItem[] = [];
  for (let i = 0; i < files.length; i++) {
    const fd = new FormData();
    fd.append('file', files[i]);
    fd.append('entityType', entityType);
    fd.append('entityId', entityId);
    if (options?.kind) fd.append('kind', options.kind);
    if (options?.setAsAvatar && i === 0) fd.append('setAsAvatar', 'true');
    const res = await apiRequest('/media/upload', {
      method: 'POST',
      body: fd,
      isFormData: true,
    });
    uploaded.push(res);
  }
  return uploaded;
}
