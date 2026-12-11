import { db } from "../config/firebase";
import {
  collection,
  doc,
  getDocs,
  query,
  runTransaction,
  where,
} from "firebase/firestore";
import { generateAssetCode } from "../utils/qr";

const PRODUCTS_COLLECTION = "products";
const GENERATED_CODES_COLLECTION = "generatedCodes";

// The ASYA-#### space holds only 9,000 codes. Cap the attempts so a nearly
// exhausted pool fails with a clear error instead of looping forever.
const MAX_ATTEMPTS_PER_CODE = 25;

export class CodePoolExhaustedError extends Error {
  constructor() {
    super("Could not find enough unused asset codes.");
    this.name = "CodePoolExhaustedError";
  }
}

async function isCodeUsedLegacy(code: string): Promise<boolean> {
  // Older generatedCodes docs have auto IDs, so also check by field.
  const [productSnap, generatedSnap] = await Promise.all([
    getDocs(
      query(
        collection(db, PRODUCTS_COLLECTION),
        where("assetCode", "==", code),
      ),
    ),
    getDocs(
      query(
        collection(db, GENERATED_CODES_COLLECTION),
        where("code", "==", code),
      ),
    ),
  ]);
  return !productSnap.empty || !generatedSnap.empty;
}

/**
 * Atomically reserves `code` by creating generatedCodes/{code}. Returns
 * false if another admin reserved it first, so two devices can never hand
 * out the same code.
 */
async function reserveCode(code: string): Promise<boolean> {
  const ref = doc(db, GENERATED_CODES_COLLECTION, code);
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists()) return false;
    tx.set(ref, { code, generatedAt: new Date().toISOString() });
    return true;
  });
}

export const QrCodeService = {
  generateUniqueCodes: async (count: number): Promise<string[]> => {
    const codes: string[] = [];
    let attempts = 0;
    const maxAttempts = count * MAX_ATTEMPTS_PER_CODE;

    while (codes.length < count) {
      if (attempts++ >= maxAttempts) {
        throw new CodePoolExhaustedError();
      }
      const candidate = generateAssetCode();
      if (codes.includes(candidate)) continue;
      if (await isCodeUsedLegacy(candidate)) continue;
      if (await reserveCode(candidate)) {
        codes.push(candidate);
      }
    }
    return codes;
  },

  /** True if this code was issued by the in-app QR generator. Admin-only read. */
  isGeneratedCode: async (code: string): Promise<boolean> => {
    const snap = await getDocs(
      query(
        collection(db, GENERATED_CODES_COLLECTION),
        where("code", "==", code),
      ),
    );
    return !snap.empty;
  },
};
