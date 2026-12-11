import {
  Camera,
  CameraOff,
  Flashlight,
  FlashlightOff,
  ImageUp,
  RefreshCw,
  SwitchCamera,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';
import {
  decodeBarcodeFromFile,
  startCameraScan,
  type CameraDeviceOption,
  type CameraScanController,
  type DetectedBarcode,
  type ScannerEngine,
} from '../lib/barcode-scanner.js';
import type { CameraErrorCode } from '../lib/barcode-utils.js';

interface BarcodeScannerViewProps {
  onBarcodeDetected: (barcode: string, meta: { engine: ScannerEngine; source: string }) => void;
}

const CAN_RETRY_ERRORS = new Set<CameraErrorCode>([
  'permission_denied',
  'not_found',
  'not_readable',
  'unknown',
]);

export function BarcodeScannerView({ onBarcodeDetected }: BarcodeScannerViewProps) {
  const { t } = useTranslation();
  const tRef = useRef(t);
  tRef.current = t;
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const controllerRef = useRef<CameraScanController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const detectedLockRef = useRef(false);

  const [cameraActive, setCameraActive] = useState(true);
  const [status, setStatus] = useState<'starting' | 'scanning' | 'paused' | 'error'>('starting');
  const [errorCode, setErrorCode] = useState<CameraErrorCode | null>(null);
  const [engine, setEngine] = useState<ScannerEngine | null>(null);
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchOn, setTorchOn] = useState(false);
  const [devices, setDevices] = useState<CameraDeviceOption[]>([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState<string | undefined>(undefined);
  const [announcement, setAnnouncement] = useState('');
  const [retryToken, setRetryToken] = useState(0);

  const stopController = useCallback(() => {
    controllerRef.current?.stop();
    controllerRef.current = null;
    setTorchOn(false);
    setTorchSupported(false);
  }, []);

  useEffect(() => {
    if (!cameraActive || !videoRef.current) {
      stopController();
      setStatus('paused');
      return;
    }

    let cancelled = false;
    detectedLockRef.current = false;
    setStatus('starting');
    setErrorCode(null);

    void startCameraScan({
      video: videoRef.current,
      deviceId: selectedDeviceId,
      onDetected: (detection: DetectedBarcode) => {
        if (cancelled || detectedLockRef.current) return;
        detectedLockRef.current = true;
        if (typeof navigator.vibrate === 'function') {
          navigator.vibrate(50);
        }
        setAnnouncement(`Detected barcode ${detection.barcode}`);
        stopController();
        onBarcodeDetected(detection.barcode, {
          engine: detection.engine,
          source: 'camera',
        });
      },
      onError: (code) => {
        if (cancelled) return;
        setErrorCode(code);
        setStatus('error');
        setAnnouncement(tRef.current(`scanner.errors.${code}.title`));
      },
    }).then((controller) => {
      if (!controller) return;
      if (cancelled) {
        controller.stop();
        return;
      }
      controllerRef.current = controller;
      setEngine(controller.engine);
      setTorchSupported(controller.torchSupported);
      setDevices(controller.devices);
      setStatus('scanning');
      setAnnouncement('Camera ready. Point at a food package barcode.');
    });

    return () => {
      cancelled = true;
      stopController();
    };
  }, [cameraActive, onBarcodeDetected, retryToken, selectedDeviceId, stopController]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden) {
        stopController();
        setCameraActive(false);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [stopController]);

  const handleToggleTorch = async () => {
    if (!controllerRef.current) return;
    const next = !torchOn;
    const ok = await controllerRef.current.setTorch(next);
    if (ok) {
      setTorchOn(next);
      setAnnouncement(next ? 'Flashlight turned on' : 'Flashlight turned off');
    }
  };

  const handleSwitchCamera = () => {
    if (devices.length < 2) return;
    const currentIdx = devices.findIndex((d) => d.deviceId === selectedDeviceId);
    const nextDevice = devices[(currentIdx + 1) % devices.length];
    if (nextDevice) {
      setSelectedDeviceId(nextDevice.deviceId);
      setAnnouncement(`Switched camera to ${nextDevice.label}`);
    }
  };

  const handleImageUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setAnnouncement('Scanning uploaded image for barcode...');
    try {
      const hit = await decodeBarcodeFromFile(file);
      if (hit) {
        setAnnouncement(`Detected barcode ${hit.barcode}`);
        stopController();
        onBarcodeDetected(hit.barcode, { engine: hit.engine, source: 'image' });
      } else {
        setAnnouncement(t('scanner.imageNotFound'));
      }
    } catch {
      setAnnouncement(t('scanner.imageNotFound'));
    }
  };

  const canRetryError = errorCode ? CAN_RETRY_ERRORS.has(errorCode) : false;

  return (
    <section aria-label="Barcode camera scanner" className="space-y-3">
      <div className="relative overflow-hidden rounded-3xl border border-slate-200 bg-slate-950 shadow-md">
        <div className="relative aspect-[4/3] w-full overflow-hidden sm:aspect-[16/10]">
          <video
            ref={videoRef}
            playsInline
            muted
            aria-label="Live camera viewfinder for scanning food barcodes"
            className={`absolute inset-0 h-full w-full object-cover ${status === 'error' || !cameraActive ? 'invisible' : 'visible'}`}
          />

          {status === 'scanning' && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex items-center justify-center p-6"
            >
              <div className="relative h-44 w-full max-w-xs rounded-2xl border-2 border-teal-300/90 shadow-[0_0_0_9999px_rgba(2,6,23,0.42)]">
                <div className="scanline-animate h-0.5 w-full bg-emerald-400 shadow-[0_0_8px_#34d399]" />
                <span className="absolute -bottom-7 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-slate-900/85 px-3 py-0.5 text-xs font-medium text-teal-100">
                  {t('scanner.pointHint')}
                </span>
              </div>
            </div>
          )}

          {status === 'starting' && cameraActive && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/90 p-6 text-center text-slate-200">
              <Camera className="h-8 w-8 animate-pulse text-teal-300" aria-hidden="true" />
              <p className="text-sm font-medium">{t('scanner.starting')}</p>
            </div>
          )}

          {!cameraActive && status !== 'error' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950 p-6 text-center text-slate-200">
              <CameraOff className="h-8 w-8 text-slate-400" aria-hidden="true" />
              <p className="text-sm text-slate-300">Camera paused to save battery.</p>
              <button
                type="button"
                onClick={() => setCameraActive(true)}
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-600"
              >
                <Camera className="h-4 w-4" aria-hidden="true" />
                Resume Camera
              </button>
            </div>
          )}

          {status === 'error' && errorCode && (
            <div
              role="alert"
              className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-900 p-6 text-center text-slate-100"
            >
              <CameraOff className="h-9 w-9 text-amber-400" aria-hidden="true" />
              <div className="max-w-sm space-y-1">
                <p className="text-base font-semibold">{t(`scanner.errors.${errorCode}.title`)}</p>
                <p className="text-xs leading-relaxed text-slate-300">
                  {t(`scanner.errors.${errorCode}.detail`)}
                </p>
              </div>
              {canRetryError && (
                <button
                  type="button"
                  onClick={() => {
                    setCameraActive(true);
                    setRetryToken((n) => n + 1);
                  }}
                  className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-600"
                >
                  <RefreshCw className="h-4 w-4" aria-hidden="true" />
                  {t('common.retry')}
                </button>
              )}
            </div>
          )}
        </div>

        {/* Scanner toolbar */}
        <div className="flex min-h-13 flex-nowrap items-center justify-between gap-2 overflow-x-auto border-t border-slate-800 bg-slate-900/95 px-3 py-2 text-xs text-slate-200">
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium ${
                status === 'scanning'
                  ? 'bg-emerald-950 text-emerald-300 ring-1 ring-emerald-700/60'
                  : 'bg-slate-800 text-slate-300'
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  status === 'scanning' ? 'bg-emerald-400' : 'bg-slate-500'
                }`}
                aria-hidden="true"
              />
              {status === 'scanning'
                ? engine === 'native'
                  ? 'Native Detector'
                  : 'ZXing Scanner'
                : status === 'error'
                  ? 'Camera Off'
                  : status === 'starting'
                    ? 'Initializing'
                    : 'Paused'}
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            {torchSupported && status === 'scanning' && (
              <button
                type="button"
                onClick={() => void handleToggleTorch()}
                aria-pressed={torchOn}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-slate-800 px-3 py-1.5 font-medium text-slate-100 hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-teal-400"
              >
                {torchOn ? (
                  <FlashlightOff className="h-4 w-4 text-amber-300" aria-hidden="true" />
                ) : (
                  <Flashlight className="h-4 w-4" aria-hidden="true" />
                )}
                <span>{torchOn ? 'Torch Off' : 'Torch'}</span>
              </button>
            )}

            {devices.length > 1 && status === 'scanning' && (
              <button
                type="button"
                onClick={handleSwitchCamera}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-slate-800 px-3 py-1.5 font-medium text-slate-100 hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-teal-400"
              >
                <SwitchCamera className="h-4 w-4" aria-hidden="true" />
                <span>Switch</span>
              </button>
            )}

            {cameraActive && status !== 'error' && (
              <button
                type="button"
                onClick={() => setCameraActive(false)}
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-slate-800 px-3 py-1.5 font-medium text-slate-100 hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-teal-400"
              >
                <CameraOff className="h-4 w-4" aria-hidden="true" />
                <span>Pause</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-slate-800 px-3 py-1.5 font-medium text-slate-100 hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-teal-400"
            >
              <ImageUp className="h-4 w-4" aria-hidden="true" />
              <span>{t('scanner.uploadBarcode')}</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              aria-label={t('scanner.uploadImageAria')}
              onChange={(e) => void handleImageUpload(e)}
              className="hidden"
            />
          </div>
        </div>
      </div>

      <p
        role="status"
        aria-live="polite"
        className="h-5 truncate px-1 text-xs font-medium text-slate-600"
      >
        {announcement}
      </p>
    </section>
  );
}
