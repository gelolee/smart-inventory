import { db } from "../config/firebase";
import {
  collection,
  getDocs,
  doc,
  runTransaction,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp,
  updateDoc,
  where,
} from "firebase/firestore";
import type { Product } from "../types/Product";

export interface CreateProductDto {
  itemName: string;
  assetCode: string;
  qrCode: string;
  brand: string;
  category: string;
  unit: string;
  purchaseDate: string;
  location: string;
}

export interface UpdateProductDto {
  id: string;
  itemName: string;
  assetCode: string;
  brand: string;
  category: string;
  unit: string;
  purchaseDate: string;
  location: string;
}

const PRODUCTS_COLLECTION = "products";

export class DuplicateQRCodeError extends Error {
  constructor() {
    super("This QR code is already assigned to a product.");
    this.name = "DuplicateQRCodeError";
  }
}

function mapDocToProduct(docSnapshot: any): Product {
  const data = docSnapshot.data();
  return {
    id: docSnapshot.id,
    ...data,
    qrCode: data.qrCode || data.qrValue || data.assetCode || "",
  } as Product;
}

export const ProductService = {
  subscribeToProducts: (
    onUpdate: (products: Product[]) => void,
    onError: (error: Error) => void,
  ): (() => void) => {
    const productsRef = collection(db, PRODUCTS_COLLECTION);
    const q = query(productsRef, orderBy("createdAt", "desc"));

    return onSnapshot(
      q,
      (snapshot) => onUpdate(snapshot.docs.map(mapDocToProduct)),
      onError,
    );
  },

  updateProduct: async (product: UpdateProductDto): Promise<void> => {
    try {
      const productRef = doc(db, PRODUCTS_COLLECTION, product.id);
      await updateDoc(productRef, {
        itemName: product.itemName,
        assetCode: product.assetCode,
        brand: product.brand,
        category: product.category,
        unit: product.unit,
        purchaseDate: product.purchaseDate,
        location: product.location,
      });
    } catch (error) {
      console.error("Firebase update error:", error);
      throw error;
    }
  },

  isQRCodeTaken: async (qrCode: string): Promise<boolean> => {
    const productsRef = collection(db, PRODUCTS_COLLECTION);
    const q = query(productsRef, where("qrCode", "==", qrCode));
    const snapshot = await getDocs(q);
    return !snapshot.empty;
  },

  findProductByQRCode: async (qrCode: string): Promise<Product | null> => {
    const productsRef = collection(db, PRODUCTS_COLLECTION);
    const q = query(productsRef, where("qrCode", "==", qrCode));
    const snapshot = await getDocs(q);
    if (snapshot.empty) {
      return null;
    }
    return mapDocToProduct(snapshot.docs[0]);
  },

  isAssetCodeTaken: async (
    assetCode: string,
    currentProductId?: string,
  ): Promise<boolean> => {
    const productsRef = collection(db, PRODUCTS_COLLECTION);
    const q = query(productsRef, where("assetCode", "==", assetCode));
    const snapshot = await getDocs(q);
    if (!currentProductId) {
      return !snapshot.empty;
    }
    return snapshot.docs.some((doc) => doc.id !== currentProductId);
  },

  getProducts: async (): Promise<Product[]> => {
    const productsRef = collection(db, PRODUCTS_COLLECTION);
    const q = query(productsRef, orderBy("createdAt", "desc"));
    const querySnapshot = await getDocs(q);

    return querySnapshot.docs.map(mapDocToProduct);
  },

  /**
   * Creates the product with its QR code as the document ID, inside a
   * transaction. If two admins register the same QR at the same moment, only
   * one succeeds; the other gets DuplicateQRCodeError. (Older products keep
   * their auto IDs — callers should still run isQRCodeTaken first.)
   */
  saveProduct: async (product: CreateProductDto) => {
    try {
      const productRef = doc(db, PRODUCTS_COLLECTION, product.qrCode);
      await runTransaction(db, async (tx) => {
        const existing = await tx.get(productRef);
        if (existing.exists()) {
          throw new DuplicateQRCodeError();
        }
        tx.set(productRef, { ...product, createdAt: serverTimestamp() });
      });
      return productRef;
    } catch (error) {
      console.error("Firebase save error:", error);
      throw error;
    }
  },
};
