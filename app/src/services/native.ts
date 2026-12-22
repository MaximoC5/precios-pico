import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import {
  BarcodeFormat,
  BarcodeScanner,
  LensFacing,
} from '@capacitor-mlkit/barcode-scanning';
import { SpeechRecognition } from '@capacitor-community/speech-recognition';

let activeListeners: PluginListenerHandle[] = [];
let scanActive = false;

async function cleanupScanListeners(): Promise<void> {
  const list = activeListeners;
  activeListeners = [];
  for (const l of list) {
    try {
      await l.remove();
    } catch {
      // Ignore cleanup error
    }
  }
}

/**
 * Embedded live ML Kit + CameraX scanner (100% offline, stays inside MainActivity
 * so Android never drops Activity results and native torch works directly).
 */
export async function startLiveBarcodeScan(
  onBarcode: (code: string) => void,
  onError: (message: string) => void
): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) {
    return false;
  }

  try {
    await stopLiveBarcodeScan();

    const perm = await BarcodeScanner.requestPermissions();
    if (perm.camera !== 'granted' && perm.camera !== 'limited') {
      onError('Necesitamos permiso de cámara para escanear códigos de barras.');
      return false;
    }

    let handled = false;
    const handleDetected = async (raw: string | null | undefined) => {
      const code = (raw || '').trim();
      if (!code || handled) return;
      handled = true;
      await stopLiveBarcodeScan();
      onBarcode(code);
    };

    const l1 = await BarcodeScanner.addListener('barcodesScanned', (event) => {
      const first = event.barcodes?.[0];
      if (first) {
        handleDetected(first.rawValue || first.displayValue);
      }
    });
    const l2 = await BarcodeScanner.addListener('scanError', (event) => {
      if (event?.message) {
        onError(event.message);
      }
    });
    activeListeners.push(l1, l2);

    document.documentElement.classList.add('scanner-live');
    scanActive = true;

    await BarcodeScanner.startScan({
      formats: [
        BarcodeFormat.Ean13,
        BarcodeFormat.Ean8,
        BarcodeFormat.UpcA,
        BarcodeFormat.UpcE,
        BarcodeFormat.Code128,
      ],
      lensFacing: LensFacing.Back,
    });

    return true;
  } catch (err) {
    await stopLiveBarcodeScan();
    const msg = err instanceof Error ? err.message : String(err);
    onError(
      msg && !msg.toLowerCase().includes('cancel')
        ? 'No se pudo iniciar la cámara. Podés ingresar el código abajo.'
        : 'Escáner cerrado.'
    );
    return false;
  }
}

export async function stopLiveBarcodeScan(): Promise<void> {
  document.documentElement.classList.remove('scanner-live');
  await cleanupScanListeners();
  if (!Capacitor.isNativePlatform()) {
    scanActive = false;
    return;
  }
  if (scanActive) {
    scanActive = false;
    try {
      await BarcodeScanner.stopScan();
    } catch {
      // Ignore if already stopped
    }
  }
}

export async function toggleNativeTorch(on: boolean): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return on;
  try {
    const { available } = await BarcodeScanner.isTorchAvailable();
    if (!available) return false;
    if (on) await BarcodeScanner.enableTorch();
    else await BarcodeScanner.disableTorch();
    return on;
  } catch {
    return false;
  }
}

/**
 * Native Android es-AR Speech Recognition with automatic Web Speech API fallback.
 */
export async function startVoiceDictation(
  onListeningChange: (listening: boolean) => void
): Promise<{ text: string | null; error?: string }> {
  if (Capacitor.isNativePlatform()) {
    try {
      const avail = await SpeechRecognition.available();
      if (!avail.available) {
        return {
          text: null,
          error: 'El dictado por voz no está disponible en este teléfono.',
        };
      }
      const perm = await SpeechRecognition.requestPermissions();
      if (perm.speechRecognition !== 'granted') {
        return {
          text: null,
          error: 'Necesitamos permiso de micrófono para dictar tu lista.',
        };
      }
      onListeningChange(true);
      const res = await SpeechRecognition.start({
        language: 'es-AR',
        maxResults: 1,
        prompt: 'Dictá tu lista... ej: atún, arroz y aceite',
        partialResults: false,
        popup: true,
      });
      onListeningChange(false);
      const text = res.matches?.[0]?.trim() || null;
      return { text };
    } catch (err) {
      onListeningChange(false);
      const msg = err instanceof Error ? err.message : String(err);
      if (
        msg.toLowerCase().includes('cancel') ||
        msg.toLowerCase().includes('no match')
      ) {
        return { text: null };
      }
      return {
        text: null,
        error: 'No se pudo escuchar. Podés escribir los productos abajo.',
      };
    }
  }

  const w = window as unknown as {
    SpeechRecognition?: new () => {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      onresult:
        | ((ev: {
            results: { [i: number]: { [j: number]: { transcript: string } } };
          }) => void)
        | null;
      onerror: (() => void) | null;
      onend: (() => void) | null;
      start: () => void;
    };
    webkitSpeechRecognition?: new () => {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      onresult:
        | ((ev: {
            results: { [i: number]: { [j: number]: { transcript: string } } };
          }) => void)
        | null;
      onerror: (() => void) | null;
      onend: (() => void) | null;
      start: () => void;
    };
  };
  const SR = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!SR) {
    return {
      text: null,
      error: 'Tu navegador no soporta dictado por voz. Escribí la lista abajo.',
    };
  }

  return new Promise((resolve) => {
    let settled = false;
    const rec = new SR();
    rec.lang = 'es-AR';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    onListeningChange(true);

    rec.onresult = (ev) => {
      if (settled) return;
      settled = true;
      onListeningChange(false);
      resolve({ text: ev.results?.[0]?.[0]?.transcript || null });
    };
    rec.onerror = () => {
      if (settled) return;
      settled = true;
      onListeningChange(false);
      resolve({ text: null, error: 'No se pudo capturar el audio.' });
    };
    rec.onend = () => {
      if (settled) return;
      settled = true;
      onListeningChange(false);
      resolve({ text: null });
    };
    try {
      rec.start();
    } catch {
      onListeningChange(false);
      resolve({ text: null, error: 'No se pudo iniciar el micrófono.' });
    }
  });
}

export function openInGoogleMaps(mapsQuery: string): void {
  const url = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
    mapsQuery
  )}`;
  window.open(url, '_blank', 'noopener,noreferrer');
}
