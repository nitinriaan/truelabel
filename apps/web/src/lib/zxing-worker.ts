import {
  BarcodeFormat,
  BinaryBitmap,
  DecodeHintType,
  HybridBinarizer,
  MultiFormatReader,
  RGBLuminanceSource,
} from '@zxing/library';

interface DecodeRequest {
  id: number;
  width: number;
  height: number;
  rgbaBuffer: ArrayBuffer;
  tryHarder?: boolean;
}

const TARGET_FORMATS = [
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
  BarcodeFormat.CODE_128,
  BarcodeFormat.ITF,
];

const standardReader = new MultiFormatReader();
const standardHints = new Map<DecodeHintType, unknown>();
standardHints.set(DecodeHintType.POSSIBLE_FORMATS, TARGET_FORMATS);
standardReader.setHints(standardHints);

const harderReader = new MultiFormatReader();
const harderHints = new Map<DecodeHintType, unknown>();
harderHints.set(DecodeHintType.POSSIBLE_FORMATS, TARGET_FORMATS);
harderHints.set(DecodeHintType.TRY_HARDER, true);
harderReader.setHints(harderHints);

self.addEventListener('message', (event: MessageEvent<DecodeRequest>) => {
  const { id, width, height, rgbaBuffer, tryHarder } = event.data;
  try {
    const rgba = new Uint8ClampedArray(rgbaBuffer);
    const size = width * height;
    const luminances = new Uint8ClampedArray(size);
    for (let i = 0; i < size; i += 1) {
      const p = i * 4;
      const r = rgba[p] ?? 0;
      const g = rgba[p + 1] ?? 0;
      const b = rgba[p + 2] ?? 0;
      luminances[i] = (r + (g << 1) + b) >> 2;
    }

    const source = new RGBLuminanceSource(luminances, width, height);
    const bitmap = new BinaryBitmap(new HybridBinarizer(source));
    const reader = tryHarder ? harderReader : standardReader;
    const result = reader.decode(bitmap);
    self.postMessage({
      id,
      rawValue: result.getText(),
      format: String(result.getBarcodeFormat()),
    });
  } catch {
    self.postMessage({ id, rawValue: null });
  }
});
