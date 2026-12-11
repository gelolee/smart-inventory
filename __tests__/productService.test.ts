import {
  firestoreMock,
  resetStore,
  store,
  SERVER_TIMESTAMP,
} from "./firestoreMock";

jest.mock("firebase/firestore", () => require("./firestoreMock").firestoreMock);
jest.mock("../src/config/firebase", () => ({ db: {}, auth: {} }));

import {
  ProductService,
  DuplicateQRCodeError,
  type CreateProductDto,
} from "../src/services/ProductService";

const newProduct = (overrides: Partial<CreateProductDto> = {}) => ({
  itemName: "Laptop",
  assetCode: "ASYA-1234",
  qrCode: "ASYA-1234",
  brand: "ASUS",
  category: "Equipment",
  unit: "Piece",
  purchaseDate: "01/15/2026",
  location: "Storage Room",
  ...overrides,
});

beforeEach(() => {
  resetStore();
  jest.clearAllMocks();
  jest.spyOn(console, "error").mockImplementation(() => {});
});

describe("ProductService.saveProduct", () => {
  it("stores the product under its QR code as document ID, with a server timestamp", async () => {
    const ref = await ProductService.saveProduct(newProduct());

    expect(ref).toEqual({ collection: "products", id: "ASYA-1234" });
    expect(store.products["ASYA-1234"]).toEqual({
      ...newProduct(),
      createdAt: SERVER_TIMESTAMP,
    });
    expect(firestoreMock.runTransaction).toHaveBeenCalledTimes(1);
  });

  it("throws DuplicateQRCodeError and writes nothing if the QR is already taken", async () => {
    resetStore({ products: { "ASYA-1234": { itemName: "Existing" } } });

    await expect(ProductService.saveProduct(newProduct())).rejects.toBeInstanceOf(
      DuplicateQRCodeError,
    );
    expect(store.products["ASYA-1234"]).toEqual({ itemName: "Existing" });
  });

  it("only one of two concurrent saves of the same QR succeeds", async () => {
    const results = await Promise.allSettled([
      ProductService.saveProduct(newProduct({ itemName: "First" })),
      ProductService.saveProduct(newProduct({ itemName: "Second" })),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([
      "fulfilled",
      "rejected",
    ]);
    const rejected = results.find((r) => r.status === "rejected");
    expect((rejected as PromiseRejectedResult).reason).toBeInstanceOf(
      DuplicateQRCodeError,
    );
    expect(store.products["ASYA-1234"].itemName).toBe("First");
  });
});

describe("ProductService.updateProduct", () => {
  it("never sends qrCode or createdAt (security rules make them immutable)", async () => {
    resetStore({
      products: { p1: { ...newProduct(), createdAt: "original" } },
    });

    await ProductService.updateProduct({
      id: "p1",
      itemName: "Renamed",
      assetCode: "ASYA-1234",
      brand: "ASUS",
      category: "Equipment",
      unit: "Box",
      purchaseDate: "01/15/2026",
      location: "Room 2",
    });

    const sent = firestoreMock.updateDoc.mock.calls[0][1];
    expect(sent).not.toHaveProperty("qrCode");
    expect(sent).not.toHaveProperty("createdAt");
    expect(store.products.p1).toMatchObject({
      itemName: "Renamed",
      unit: "Box",
      qrCode: "ASYA-1234",
      createdAt: "original",
    });
  });
});

describe("ProductService lookups", () => {
  beforeEach(() =>
    resetStore({
      products: {
        p1: { assetCode: "ASYA-1111", qrCode: "ASYA-1111", itemName: "A" },
        // Legacy doc: no qrCode field, only qrValue
        p2: { assetCode: "ASYA-2222", qrValue: "ASYA-2222", itemName: "B" },
      },
    }),
  );

  it("isAssetCodeTaken ignores the product being edited", async () => {
    expect(await ProductService.isAssetCodeTaken("ASYA-1111")).toBe(true);
    expect(await ProductService.isAssetCodeTaken("ASYA-1111", "p1")).toBe(false);
    expect(await ProductService.isAssetCodeTaken("ASYA-1111", "p2")).toBe(true);
    expect(await ProductService.isAssetCodeTaken("ASYA-9999")).toBe(false);
  });

  it("isQRCodeTaken / findProductByQRCode match on qrCode", async () => {
    expect(await ProductService.isQRCodeTaken("ASYA-1111")).toBe(true);
    expect(await ProductService.isQRCodeTaken("ASYA-9999")).toBe(false);
    expect(await ProductService.findProductByQRCode("ASYA-1111")).toMatchObject({
      id: "p1",
      itemName: "A",
    });
    expect(await ProductService.findProductByQRCode("ASYA-9999")).toBeNull();
  });

  it("getProducts fills qrCode from legacy qrValue", async () => {
    const products = await ProductService.getProducts();
    expect(products.find((p) => p.id === "p2")?.qrCode).toBe("ASYA-2222");
  });
});
