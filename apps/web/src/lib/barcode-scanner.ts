import { BrowserMultiFormatReader } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';
import {
  classifyCameraError,
  isCameraContextAllowed,
  normalizeBarcode,
  type CameraErrorCode,
} from './barcode-utils.js';

export type ScannerEngine = 'native' | 'zxing';

export interface CameraDeviceOption {
  deviceId: string;
  label: string;
}

export interface DetectedBarcode {
  barcode: string;
  rawValue: string;
  engine: ScannerEngine;
  format?: string;
}

interface BarcodeDetectorResult {
  rawValue?: string;
  format?: string;
}

interface BarcodeDetectorInstance {
  detect(source: ImageBitmapSource): Promise<BarcodeDetectorResult[]>;
}

interface BarcodeDetectorConstructor {
  new (options?: { formats?: string[] }): BarcodeDetectorInstance;
  getSupportedFormats?: () => Promise<string[]>;
}

const TARGET_NATIVE_FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'itf'] as const;

const TARGET_ZXING_FORMATS = [
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
  BarcodeFormat.CODE_128,
  BarcodeFormat.ITF,
];

function getGlobalBarcodeDetector(): BarcodeDetectorConstructor | null {
  const ctor = (globalThis as { BarcodeDetector?: BarcodeDetectorConstructor }).BarcodeDetector;
  return typeof ctor === 'function' ? ctor : null;
}

export async function isNativeBarcodeDetectorAvailable(): Promise<boolean> {
  const Ctor = getGlobalBarcodeDetector();
  if (!Ctor) return false;
  if (typeof Ctor.getSupportedFormats === 'function') {
    try {
      const supported = await Ctor.getSupportedFormats();
      return TARGET_NATIVE_FORMATS.some((fmt) => supported.includes(fmt));
    } catch {
      return false;
    }
  }
  return true;
}

export function createZxingReader(): BrowserMultiFormatReader {
  const hints = new Map<DecodeHintType, unknown>();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, TARGET_ZXING_FORMATS);
  hints.set(DecodeHintType.TRY_HARDER, true);
  return new BrowserMultiFormatReader(hints);
}

export function isTorchSupportedOnTrack(track: MediaStreamTrack | null | undefined): boolean {
  if (!track || typeof track.getCapabilities !== 'function') return false;
  try {
    const caps = track.getCapabilities() as MediaTrackCapabilities & { torch?: boolean };
    return Boolean(caps.torch);
  } catch {
    return false;
  }
}

export async function applyTrackTorch(
  track: MediaStreamTrack | null | undefined,
  enabled: boolean,
): Promise<boolean> {
  if (!isTorchSupportedOnTrack(track) || !track) return false;
  try {
    await track.applyConstraints({
      advanced: [{ torch: enabled } as MediaTrackConstraintSet],
    });
    return true;
  } catch {
    return false;
  }
}

export async function listCameraDevices(): Promise<CameraDeviceOption[]> {
  if (!navigator.mediaDevices?.enumerateDevices) return [];
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
      .filter((d) => d.kind === 'videoinput')
      .map((d, index) => ({
        deviceId: d.deviceId,
        label: d.label || `Camera ${index + 1}`,
      }));
  } catch {
    return [];
  }
}

export class HybridBarcodeScanner {
  private nativeDetector: BarcodeDetectorInstance | null = null;
  private zxingReader: BrowserMultiFormatReader | null = null;
  private activeEngine: ScannerEngine = 'zxing';
  private nativeEmptyFrameCount = 0;

  async initialize(preferredEngine: 'auto' | ScannerEngine = 'auto'): Promise<ScannerEngine> {
    if (preferredEngine !== 'zxing' && (await isNativeBarcodeDetectorAvailable())) {
      const Ctor = getGlobalBarcodeDetector();
      if (Ctor) {
        try {
          const supported =
            typeof Ctor.getSupportedFormats === 'function'
              ? await Ctor.getSupportedFormats()
              : [...TARGET_NATIVE_FORMATS];
          const formats = TARGET_NATIVE_FORMATS.filter((f) => supported.includes(f));
          this.nativeDetector = new Ctor({
            formats: formats.length > 0 ? formats : [...TARGET_NATIVE_FORMATS],
          });
          this.activeEngine = 'native';
          return this.activeEngine;
        } catch {
          this.nativeDetector = null;
        }
      }
    }

    this.zxingReader = createZxingReader();
    this.activeEngine = 'zxing';
    return this.activeEngine;
  }

  private ensureZxing(): BrowserMultiFormatReader {
    if (!this.zxingReader) {
      this.zxingReader = createZxingReader();
    }
    return this.zxingReader;
  }

  async detectFromCanvas(canvas: HTMLCanvasElement): Promise<DetectedBarcode | null> {
    if (this.nativeDetector) {
      try {
        const hits = await this.nativeDetector.detect(canvas);
        for (const hit of hits) {
          const rawValue = hit.rawValue ?? '';
          const barcode = normalizeBarcode(rawValue);
          if (barcode) {
            this.nativeEmptyFrameCount = 0;
            return {
              barcode,
              rawValue,
              engine: 'native',
              format: hit.format,
            };
          }
        }
        this.nativeEmptyFrameCount += 1;
        // Periodically double-check with ZXing if native detector sees nothing over consecutive frames.
        if (this.nativeEmptyFrameCount % 4 !== 0) {
          return null;
        }
      } catch {
        // Fall through to ZXing fallback on platform detector failure.
        this.nativeDetector = null;
        this.activeEngine = 'zxing';
      }
    }

    try {
      const result = this.ensureZxing().decodeFromCanvas(canvas);
      const rawValue = result.getText();
      const barcode = normalizeBarcode(rawValue);
      if (!barcode) return null;
      return {
        barcode,
        rawValue,
        engine: 'zxing',
        format: String(result.getBarcodeFormat()),
      };
    } catch {
      return null;
    }
  }

  getActiveEngine(): ScannerEngine {
    return this.activeEngine;
  }
}

export async function decodeBarcodeFromFile(file: File): Promise<DetectedBarcode | null> {
  const scanner = new HybridBarcodeScanner();
  await scanner.initialize('auto');

  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(bitmap, 0, 0);
    return await scanner.detectFromCanvas(canvas);
  } finally {
    bitmap.close();
  }
}

export interface CameraScanController {
  engine: ScannerEngine;
  torchSupported: boolean;
  devices: CameraDeviceOption[];
  setTorch: (enabled: boolean) => Promise<boolean>;
  stop: () => void;
}

export interface StartCameraScanOptions {
  video: HTMLVideoElement;
  deviceId?: string;
  onDetected: (detection: DetectedBarcode) => void;
  onError: (code: CameraErrorCode, error?: unknown) => void;
}

export async function startCameraScan(
  options: StartCameraScanOptions,
): Promise<CameraScanController | null> {
  if (!isCameraContextAllowed()) {
    options.onError('insecure_context');
    return null;
  }

  if (!navigator.mediaDevices?.getUserMedia) {
    options.onError('unsupported');
    return null;
  }

  let stream: MediaStream;
  try {
    const videoConstraints: MediaTrackConstraints = options.deviceId
      ? {
          deviceId: { exact: options.deviceId },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        }
      : {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        };

    stream = await navigator.mediaDevices.getUserMedia({
      video: videoConstraints,
      audio: false,
    });
  } catch (error) {
    options.onError(classifyCameraError(error), error);
    return null;
  }

  const video = options.video;
  video.srcObject = stream;
  video.setAttribute('playsinline', 'true');
  video.muted = true;

  try {
    await video.play();
  } catch {
    // Ignore autoplay AbortError when rapidly re-mounting or navigating away.
  }

  const scanner = new HybridBarcodeScanner();
  const engine = await scanner.initialize('auto');
  const videoTrack = stream.getVideoTracks()[0] ?? null;
  const torchSupported = isTorchSupportedOnTrack(videoTrack);
  const devices = await listCameraDevices();

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });

  let stopped = false;
  let timerId: number | null = null;
  let scanningFrame = false;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (timerId !== null) {
      window.clearTimeout(timerId);
      timerId = null;
    }
    for (const track of stream.getTracks()) {
      track.stop();
    }
    if (video.srcObject === stream) {
      video.srcObject = null;
    }
  };

  const scheduleNext = (delayMs = 150) => {
    if (stopped) return;
    timerId = window.setTimeout(() => {
      void tick();
    }, delayMs);
  };

  const tick = async () => {
    if (stopped) return;
    if (scanningFrame) {
      scheduleNext(150);
      return;
    }

    if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0 && ctx) {
      scanningFrame = true;
      try {
        if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
        }
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        const hit = await scanner.detectFromCanvas(canvas);
        if (hit && !stopped) {
          options.onDetected(hit);
          return;
        }
      } finally {
        scanningFrame = false;
      }
    }

    scheduleNext(150);
  };

  scheduleNext(120);

  return {
    engine,
    torchSupported,
    devices,
    setTorch: (enabled) => applyTrackTorch(videoTrack, enabled),
    stop,
  };
}
