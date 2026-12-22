import { Capacitor } from '@capacitor/core';
import {
  BarcodeFormat,
  BarcodeScanner,
} from '@capacitor-mlkit/barcode-scanning';
import { SpeechRecognition } from '@capacitor-community/speech-recognition';

/**
 * Native Google ML Kit Barcode Scanner (100% offline on-device on Android).
 * Returns scanned barcode string, or null if cancelled/unavailable.
 */
export async function scanBarcodeNative(): Promise<{
  value: string | null;
  error?: string;
}> {
  if (!Capacitor.isNativePlatform()) {
    return {
      value: null,
      error: 'Cámara ML Kit disponible en Android. Podés ingresar el código abajo.',
    };
  }

  try {
    const supported = await BarcodeScanner.isSupported();
    if (!supported.supported) {
      return { value: null, error: 'Escáner no soportado en este dispositivo.' };
    }

    const perm = await BarcodeScanner.requestPermissions();
    if (perm.camera !== 'granted' && perm.camera !== 'limited') {
      return {
        value: null,
        error: 'Necesitamos permiso de cámara para escanear códigos de barras.',
      };
    }

    // Ensure Google Barcode Scanner module is installed on Android (first launch only)
    try {
      const mod = await BarcodeScanner.isGoogleBarcodeScannerModuleAvailable();
      if (!mod.available) {
        await BarcodeScanner.installGoogleBarcodeScannerModule();
      }
    } catch {
      // Proceed to scan() directly if module check isn't required on this device
    }

    const { barcodes } = await BarcodeScanner.scan({
      formats: [
        BarcodeFormat.Ean13,
        BarcodeFormat.Ean8,
        BarcodeFormat.UpcA,
        BarcodeFormat.UpcE,
        BarcodeFormat.Code128,
      ],
    });

    const first = barcodes?.[0]?.rawValue || barcodes?.[0]?.displayValue || null;
    return { value: first };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.toLowerCase().includes('cancel')) {
      return { value: null };
    }
    return {
      value: null,
      error: 'No se pudo abrir la cámara. Podés ingresar el código manualmente.',
    };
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
      if (msg.toLowerCase().includes('cancel') || msg.toLowerCase().includes('no match')) {
        return { text: null };
      }
      return {
        text: null,
        error: 'No se pudo escuchar. Podés escribir los productos abajo.',
      };
    }
  }

  // Browser fallback (Web Speech API)
  const w = window as unknown as {
    SpeechRecognition?: new () => {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      onresult: ((ev: { results: { [i: number]: { [j: number]: { transcript: string } } } }) => void) | null;
      onerror: (() => void) | null;
      onend: (() => void) | null;
      start: () => void;
    };
    webkitSpeechRecognition?: new () => {
      lang: string;
      interimResults: boolean;
      maxAlternatives: number;
      onresult: ((ev: { results: { [i: number]: { [j: number]: { transcript: string } } } }) => void) | null;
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
