import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Camera, Loader2, RefreshCw, RotateCcw, Send, X } from 'lucide-react';

export function CameraCaptureModal({
  open,
  sending = false,
  onClose,
  onSendPhoto,
  onStagePhoto,
}: {
  open: boolean;
  sending?: boolean;
  onClose: () => void;
  onSendPhoto: (file: File) => Promise<void> | void;
  onStagePhoto?: (file: File) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState('');
  const [starting, setStarting] = useState(false);
  const [capturedFile, setCapturedFile] = useState<File | null>(null);
  const [capturedUrl, setCapturedUrl] = useState<string | null>(null);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const clearCaptured = useCallback(() => {
    setCapturedFile(null);
    setCapturedUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return null;
    });
  }, []);

  const startCamera = useCallback(async () => {
    if (!open) return;
    stopStream();
    setCameraError('');
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Live camera preview is unavailable here. Use the device camera button below.');
      return;
    }
    setStarting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: facingMode }, width: { ideal: 1600 }, height: { ideal: 1200 } },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
    } catch {
      setCameraError('Camera access was blocked or no camera was found. You can still take a photo using your device camera below.');
    } finally {
      setStarting(false);
    }
  }, [open, facingMode, stopStream]);

  useEffect(() => {
    if (!open) {
      stopStream();
      clearCaptured();
      setCameraError('');
      return;
    }
    if (!capturedFile) {
      void startCamera();
    }
    return () => {
      stopStream();
    };
  }, [open, capturedFile, startCamera, stopStream, clearCaptured]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !sending) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, sending, onClose]);

  const handleCapture = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `camera_${Date.now()}.jpg`, { type: 'image/jpeg' });
        const preview = URL.createObjectURL(blob);
        stopStream();
        setCapturedFile(file);
        setCapturedUrl(preview);
      },
      'image/jpeg',
      0.9
    );
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-sm flex flex-col items-center justify-center p-3 sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="Camera photo capture"
      onClick={() => !sending && onClose()}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg rounded-3xl bg-slate-900 border border-white/10 overflow-hidden shadow-2xl flex flex-col"
      >
        <div className="px-4 py-3 flex items-center justify-between border-b border-white/10 text-white">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <Camera className="w-4 h-4 text-sky-400" />
            <span>{capturedUrl ? 'Preview Photo' : 'Take Photo'}</span>
          </div>
          <div className="flex items-center gap-1">
            {!capturedUrl && !cameraError && (
              <button
                type="button"
                onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
                title="Switch camera"
                className="w-9 h-9 rounded-full flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
              >
                <RefreshCw className="w-4 h-4" />
              </button>
            )}
            <button
              type="button"
              disabled={sending}
              onClick={onClose}
              aria-label="Close camera"
              className="w-9 h-9 rounded-full flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/10 transition-colors disabled:opacity-50"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        <div className="relative bg-black aspect-[4/3] w-full flex items-center justify-center overflow-hidden">
          {capturedUrl ? (
            <img src={capturedUrl} alt="Captured preview" className="w-full h-full object-contain" />
          ) : cameraError ? (
            <div className="p-6 text-center space-y-4">
              <Camera className="w-10 h-10 text-slate-500 mx-auto" />
              <p className="text-xs sm:text-sm text-slate-300 max-w-xs mx-auto leading-relaxed">{cameraError}</p>
              <label className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-sky-600 hover:bg-sky-700 text-white text-sm font-medium cursor-pointer transition-colors">
                <Camera className="w-4 h-4" />
                <span>Open Device Camera</span>
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) {
                      setCapturedFile(file);
                      setCapturedUrl(URL.createObjectURL(file));
                    }
                  }}
                />
              </label>
            </div>
          ) : (
            <>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`w-full h-full object-cover ${facingMode === 'user' ? '-scale-x-100' : ''}`}
              />
              {starting && (
                <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                  <Loader2 className="w-7 h-7 text-white animate-spin" />
                </div>
              )}
            </>
          )}
        </div>

        <div className="px-4 py-4 bg-slate-900 border-t border-white/10 flex items-center justify-center gap-3">
          {capturedFile ? (
            <>
              <button
                type="button"
                disabled={sending}
                onClick={clearCaptured}
                className="px-4 py-2.5 rounded-full bg-white/10 hover:bg-white/15 text-white text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 transition-colors disabled:opacity-50"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Retake</span>
              </button>
              {onStagePhoto && (
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => {
                    onStagePhoto(capturedFile);
                    onClose();
                  }}
                  className="px-4 py-2.5 rounded-full bg-white/10 hover:bg-white/15 text-white text-xs sm:text-sm font-medium transition-colors disabled:opacity-50"
                >
                  Add Caption
                </button>
              )}
              <button
                type="button"
                disabled={sending}
                onClick={async () => {
                  await onSendPhoto(capturedFile);
                  onClose();
                }}
                className="px-5 py-2.5 rounded-full bg-sky-600 hover:bg-sky-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-50"
              >
                {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
                <span>{sending ? 'Sending...' : 'Send Photo'}</span>
              </button>
            </>
          ) : (
            <div className="flex items-center justify-between w-full">
              <label className="px-3 py-2 rounded-full bg-white/10 hover:bg-white/15 text-slate-200 text-xs font-medium cursor-pointer transition-colors">
                Device Cam
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) {
                      stopStream();
                      setCapturedFile(file);
                      setCapturedUrl(URL.createObjectURL(file));
                    }
                  }}
                />
              </label>

              <button
                type="button"
                disabled={Boolean(cameraError) || starting}
                onClick={handleCapture}
                aria-label="Capture photo"
                className="w-16 h-16 rounded-full border-4 border-white/80 p-1 flex items-center justify-center hover:scale-105 active:scale-95 transition-transform disabled:opacity-40"
              >
                <span className="w-full h-full rounded-full bg-white block" />
              </button>

              <div className="w-20" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
