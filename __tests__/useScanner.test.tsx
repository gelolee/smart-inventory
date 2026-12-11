import { Alert } from "react-native";
import { act, renderHook } from "@testing-library/react-native";

jest.mock("../src/services/ProductService", () => ({
  ProductService: { findProductByQRCode: jest.fn() },
}));
jest.mock("../src/services/QrCodeService", () => ({
  QrCodeService: { isGeneratedCode: jest.fn() },
}));

import { useScanner, type TargetRect } from "../src/hooks/useScanner";
import { ProductService } from "../src/services/ProductService";
import { QrCodeService } from "../src/services/QrCodeService";

const findProduct = ProductService.findProductByQRCode as jest.Mock;
const isGenerated = QrCodeService.isGeneratedCode as jest.Mock;

// Frame drawn at (60, 200), 240×240 — deliberately NOT screen-centred, as in
// the real overlay, to guard the alignment fix.
const FRAME: TargetRect = { x: 60, y: 200, width: 240, height: 240 };

const scanEvent = (
  data: string,
  { x = 80, y = 220, size = 200 }: { x?: number; y?: number; size?: number } = {},
) => ({
  data,
  bounds: { origin: { x, y }, size: { width: size, height: size } },
});

const PRODUCT = { id: "p1", qrCode: "ASYA-1234", itemName: "Laptop" };

async function setup({
  isAdmin = true,
  targetRect = FRAME as TargetRect | null,
} = {}) {
  const onNavigateToRegister = jest.fn();
  const onNavigateToDetails = jest.fn();
  const hook = await renderHook(() =>
    useScanner({ targetRect, isAdmin, onNavigateToRegister, onNavigateToDetails }),
  );
  const scan = async (event: ReturnType<typeof scanEvent>) => {
    await act(async () => {
      await hook.result.current.handleBarcodeScanned(event);
    });
  };
  const finishDelay = async () => {
    await act(async () => {
      jest.advanceTimersByTime(800);
    });
  };
  return { ...hook, scan, finishDelay, onNavigateToRegister, onNavigateToDetails };
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
  jest.spyOn(console, "error").mockImplementation(() => {});
  findProduct.mockResolvedValue(null);
  isGenerated.mockResolvedValue(true);
});

afterEach(() => jest.useRealTimers());

const alertTitle = () => (Alert.alert as jest.Mock).mock.calls[0]?.[0];
const pressAlertButton = async (label: string) => {
  const buttons = (Alert.alert as jest.Mock).mock.calls[0][2];
  await act(async () => buttons.find((b: any) => b.text === label).onPress());
};

describe("alignment and distance guidance", () => {
  it("asks the user to move closer when the QR is too small", async () => {
    const s = await setup();
    await s.scan(scanEvent("ASYA-1234", { size: 90 }));
    expect(s.result.current.guideText).toBe("Move closer to fill the box");
    expect(findProduct).not.toHaveBeenCalled();
  });

  it("rejects a QR outside the measured frame", async () => {
    const s = await setup();
    await s.scan(scanEvent("ASYA-1234", { x: 80, y: 20 })); // above the frame
    expect(s.result.current.guideText).toBe("Center the QR code in the box");
    expect(s.result.current.isAligned).toBe(false);
  });

  it("accepts a QR inside the measured (off-centre) frame", async () => {
    const s = await setup();
    await s.scan(scanEvent("ASYA-1234"));
    expect(s.result.current.isAligned).toBe(true);
    expect(findProduct).toHaveBeenCalledWith("ASYA-1234");
  });

  it("allows the 30pt alignment tolerance at the edges", async () => {
    const s = await setup();
    // Frame spans x 60–300; QR spans 35–275 → 25pt outside on the left.
    await s.scan(scanEvent("ASYA-1234", { x: 35, size: 240 }));
    expect(s.result.current.isAligned).toBe(true);
  });

  it("does nothing until the frame has been measured", async () => {
    const s = await setup({ targetRect: null });
    await s.scan(scanEvent("ASYA-1234"));
    expect(findProduct).not.toHaveBeenCalled();
    expect(s.result.current.scanned).toBe(false);
  });

  it("scales the minimum QR size with the frame (tablet-sized frame)", async () => {
    const big: TargetRect = { x: 0, y: 0, width: 320, height: 320 };
    const s = await setup({ targetRect: big });
    // 140pt is enough for a 240 frame (min 110) but not a 320 frame (min ~147).
    await s.scan(scanEvent("ASYA-1234", { x: 10, y: 10, size: 140 }));
    expect(s.result.current.guideText).toBe("Move closer to fill the box");
  });

  it("warns when two different QR codes are in view", async () => {
    const s = await setup();
    await s.scan(scanEvent("ASYA-1111", { size: 50 })); // too small, but seen
    await s.scan(scanEvent("ASYA-2222"));
    expect(s.result.current.guideText).toBe(
      "Multiple QRs detected! Isolate only 1",
    );
    expect(findProduct).not.toHaveBeenCalled();
  });
});

describe("format validation", () => {
  it("rejects codes not in ASYA-#### format without hitting the database", async () => {
    const s = await setup();
    await s.scan(scanEvent("https://example.com"));
    expect(alertTitle()).toBe("Invalid QR Code");
    expect(findProduct).not.toHaveBeenCalled();
  });

  it("'Scan Another' unlocks the scanner", async () => {
    const s = await setup();
    await s.scan(scanEvent("not-ours"));
    await pressAlertButton("Scan Another");
    expect(s.result.current.scanned).toBe(false);

    await s.scan(scanEvent("ASYA-1234"));
    expect(findProduct).toHaveBeenCalledTimes(1);
  });
});

describe("duplicate scan protection", () => {
  it("handles one QR only once even if the camera fires repeatedly before re-render", async () => {
    const s = await setup();
    const handler = s.result.current.handleBarcodeScanned; // same stale closure
    await act(async () => {
      await Promise.all([
        handler(scanEvent("ASYA-1234")),
        handler(scanEvent("ASYA-1234")),
        handler(scanEvent("ASYA-1234")),
      ]);
    });
    findProduct.mockResolvedValue(PRODUCT);
    await s.finishDelay();

    expect(findProduct).toHaveBeenCalledTimes(1);
    expect(
      s.onNavigateToDetails.mock.calls.length +
        s.onNavigateToRegister.mock.calls.length,
    ).toBe(1);
  });
});

describe("routing after lookup", () => {
  it("any role: a registered QR opens its details", async () => {
    findProduct.mockResolvedValue(PRODUCT);
    const s = await setup({ isAdmin: false });
    await s.scan(scanEvent("ASYA-1234"));
    expect(s.onNavigateToDetails).not.toHaveBeenCalled(); // waits for delay
    await s.finishDelay();
    expect(s.onNavigateToDetails).toHaveBeenCalledWith(PRODUCT);
    expect(s.result.current.scanned).toBe(false); // reset for next scan
  });

  it("staff: an unregistered QR is blocked", async () => {
    const s = await setup({ isAdmin: false });
    await s.scan(scanEvent("ASYA-1234"));
    await s.finishDelay();
    expect(alertTitle()).toBe("Access Restricted");
    expect(s.onNavigateToRegister).not.toHaveBeenCalled();
    expect(isGenerated).not.toHaveBeenCalled(); // staff can't read that collection
  });

  it("admin: an unregistered QR issued by this system opens registration", async () => {
    const s = await setup({ isAdmin: true });
    await s.scan(scanEvent("ASYA-1234"));
    await s.finishDelay();
    expect(isGenerated).toHaveBeenCalledWith("ASYA-1234");
    expect(s.onNavigateToRegister).toHaveBeenCalledWith("ASYA-1234");
  });

  it("admin: a look-alike code not issued by this system is rejected", async () => {
    isGenerated.mockResolvedValue(false);
    const s = await setup({ isAdmin: true });
    await s.scan(scanEvent("ASYA-1234"));
    await s.finishDelay();
    expect(alertTitle()).toBe("Unknown QR Code");
    expect(s.onNavigateToRegister).not.toHaveBeenCalled();
  });

  it("shows a sync error and resets when the lookup fails", async () => {
    findProduct.mockRejectedValue(new Error("offline"));
    const s = await setup();
    await s.scan(scanEvent("ASYA-1234"));
    expect(alertTitle()).toBe("Sync Error");
    expect(s.result.current.scanned).toBe(false);
    expect(s.result.current.isCheckingDB).toBe(false);
  });

  it("does not navigate if the screen unmounted during the delay", async () => {
    findProduct.mockResolvedValue(PRODUCT);
    const s = await setup();
    await s.scan(scanEvent("ASYA-1234"));
    await s.unmount();
    await s.finishDelay();
    expect(s.onNavigateToDetails).not.toHaveBeenCalled();
  });
});
