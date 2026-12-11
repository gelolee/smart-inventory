import { resetStore, store } from "./firestoreMock";

jest.mock("firebase/firestore", () => require("./firestoreMock").firestoreMock);
jest.mock("../src/config/firebase", () => ({ db: {}, auth: {} }));
jest.mock("../src/utils/qr", () => ({ generateAssetCode: jest.fn() }));

import {
  QrCodeService,
  CodePoolExhaustedError,
} from "../src/services/QrCodeService";
import { generateAssetCode } from "../src/utils/qr";

const mockGenerate = generateAssetCode as jest.Mock;
const sequence = (...codes: string[]) => {
  codes.forEach((c) => mockGenerate.mockReturnValueOnce(c));
};

beforeEach(() => {
  resetStore();
  mockGenerate.mockReset();
});

describe("QrCodeService.generateUniqueCodes", () => {
  it("reserves each code as generatedCodes/{code}", async () => {
    sequence("ASYA-1001", "ASYA-1002", "ASYA-1003");

    const codes = await QrCodeService.generateUniqueCodes(3);

    expect(codes).toEqual(["ASYA-1001", "ASYA-1002", "ASYA-1003"]);
    expect(Object.keys(store.generatedCodes).sort()).toEqual(codes);
    expect(store.generatedCodes["ASYA-1001"]).toMatchObject({
      code: "ASYA-1001",
      generatedAt: expect.any(String),
    });
  });

  it("skips duplicates within the same batch", async () => {
    sequence("ASYA-1001", "ASYA-1001", "ASYA-1002");
    expect(await QrCodeService.generateUniqueCodes(2)).toEqual([
      "ASYA-1001",
      "ASYA-1002",
    ]);
  });

  it("skips codes already used by a product or a legacy auto-ID generatedCodes doc", async () => {
    resetStore({
      products: { p1: { assetCode: "ASYA-1001" } },
      generatedCodes: { legacyAutoId: { code: "ASYA-1002" } },
    });
    sequence("ASYA-1001", "ASYA-1002", "ASYA-1003");

    expect(await QrCodeService.generateUniqueCodes(1)).toEqual(["ASYA-1003"]);
  });

  it("skips a code another admin reserved first (doc already exists)", async () => {
    // Simulate the race: the field query found nothing, but by the time the
    // transaction runs another admin has created generatedCodes/ASYA-1001.
    const { firestoreMock } = require("./firestoreMock");
    firestoreMock.runTransaction.mockImplementationOnce(async () => false);
    sequence("ASYA-1001", "ASYA-1002");

    expect(await QrCodeService.generateUniqueCodes(1)).toEqual(["ASYA-1002"]);
  });

  it("throws CodePoolExhaustedError instead of looping forever", async () => {
    resetStore({ products: { p1: { assetCode: "ASYA-1001" } } });
    mockGenerate.mockReturnValue("ASYA-1001"); // every candidate is taken

    await expect(QrCodeService.generateUniqueCodes(2)).rejects.toBeInstanceOf(
      CodePoolExhaustedError,
    );
    // 2 codes × 25 attempts each, then stop.
    expect(mockGenerate).toHaveBeenCalledTimes(50);
  });
});

describe("QrCodeService.isGeneratedCode", () => {
  it("finds codes by field, covering both new and legacy docs", async () => {
    resetStore({
      generatedCodes: {
        "ASYA-1001": { code: "ASYA-1001" },
        legacyAutoId: { code: "ASYA-1002" },
      },
    });
    expect(await QrCodeService.isGeneratedCode("ASYA-1001")).toBe(true);
    expect(await QrCodeService.isGeneratedCode("ASYA-1002")).toBe(true);
    expect(await QrCodeService.isGeneratedCode("ASYA-9999")).toBe(false);
  });
});
