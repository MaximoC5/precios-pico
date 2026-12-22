const WORD_NUMBERS: Record<string, number> = {
  un: 1,
  una: 1,
  uno: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  seis: 6,
  siete: 7,
  ocho: 8,
  nueve: 9,
  diez: 10,
  doce: 12,
};

const LEADING_VERBS_RE =
  /^(?:quiero|necesito|comprar|compra|agregar|agrega|anotar|anota|traer|trae|poner|pone|sumar|suma|lista de|lista|buscar|busca|dame|llevo|llevar)\s+/i;

const CONTAINER_WORDS_RE =
  /^(?:latas?|paquetes?|botellas?|cajas?|bolsas?|frascos?|sachets?|potes?|packs?|unidades?|kilos?|litros?|tarros?|sobres?|tubos?|rollos?|bidones?)\s+(?:de\s+)?/i;

export interface ParsedVoiceItem {
  query: string;
  qty: number;
}

/**
 * Lightweight, 100% offline deterministic parser for Spanish (es-AR) shopping lists.
 * Example: "dos latas de atún, arroz y aceite de girasol"
 *  -> [{ query: "atún", qty: 2 }, { query: "arroz", qty: 1 }, { query: "aceite de girasol", qty: 1 }]
 */
export function parseVoiceList(rawText: string): ParsedVoiceItem[] {
  const cleaned = (rawText || '')
    .replace(/\r?\n/g, ',')
    .replace(/[;•·]+/g, ',')
    .replace(/\.\s+/g, ',')
    .replace(/\s+(?:y|e|también|tambien|más|mas|además|ademas|después|despues|luego)\s+/gi, ',')
    .trim();

  if (!cleaned) return [];

  const chunks = cleaned
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean);

  const out: ParsedVoiceItem[] = [];

  for (let chunk of chunks) {
    // Strip leading conversational verbs
    chunk = chunk.replace(LEADING_VERBS_RE, '').trim();
    chunk = chunk.replace(/^(?:también|tambien|algo de|poco de|un poco de)\s+/i, '').trim();

    let qty = 1;

    // Detect numeric prefix: "2 latas de atun" or "3 arroz"
    const mDigit = chunk.match(/^(\d{1,2})\s+(.+)$/);
    if (mDigit) {
      const n = parseInt(mDigit[1], 10);
      if (n >= 1 && n <= 30) {
        qty = n;
        chunk = mDigit[2].trim();
      }
    } else {
      // Detect word number: "dos latas de atun"
      const mWord = chunk.match(/^([a-záéíóúñ]+)\s+(.+)$/i);
      if (mWord) {
        const w = mWord[1].toLowerCase();
        if (WORD_NUMBERS[w] !== undefined) {
          qty = WORD_NUMBERS[w];
          chunk = mWord[2].trim();
        }
      }
    }

    // Strip container words ("latas de ", "paquete de ", etc.)
    chunk = chunk.replace(CONTAINER_WORDS_RE, '').trim();
    // Strip trailing punctuation
    chunk = chunk.replace(/[.!?]+$/, '').trim();

    if (chunk.length >= 2) {
      out.push({ query: chunk, qty });
    }
  }

  return out;
}
