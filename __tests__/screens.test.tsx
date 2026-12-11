/**
 * Screen-level regression tests for bugs found in the QA review.
 * Services, auth and native-only components are mocked; the screens render
 * for real.
 */
import React from "react";
import { Alert } from "react-native";
import { render, screen, fireEvent, act } from "@testing-library/react-native";

jest.mock("react-native-safe-area-context", () =>
  require("react-native-safe-area-context/jest/mock").default,
);
jest.mock("react-native-qrcode-svg", () => () => null);
jest.mock("../src/config/firebase", () => ({ db: {}, auth: {} }));
jest.mock("firebase/app", () => ({
  FirebaseError: class FirebaseError extends Error {
    code: string;
    constructor(code: string, message = code) {
      super(message);
      this.code = code;
    }
  },
}));
// Icons are irrelevant here, and loading them pulls in expo-font's asset
// loader. Render each icon set as nothing.
jest.mock("@expo/vector-icons", () => ({
  Feather: () => null,
  MaterialCommunityIcons: () => null,
}));
jest.mock("../src/services/AuthService", () => ({
  AuthService: { login: jest.fn(), logout: jest.fn() },
}));
jest.mock("../src/services/ProductService", () => ({
  DuplicateQRCodeError: class DuplicateQRCodeError extends Error {},
  ProductService: {
    isQRCodeTaken: jest.fn(),
    isAssetCodeTaken: jest.fn(),
    saveProduct: jest.fn(),
    updateProduct: jest.fn(),
  },
}));
jest.mock("../src/hooks/useAuth", () => ({
  useAuth: () => ({ isAdmin: true, isStaff: false, user: {}, loading: false }),
}));
// Native date picker → picks 15 Jan 2026 as soon as it's shown.
jest.mock("@react-native-community/datetimepicker", () => {
  return function MockDateTimePicker(props: any) {
    const { useEffect: useEff } = require("react");
    useEff(() => {
      props.onValueChange({}, new Date(2026, 0, 15));
    }, []);
    return null;
  };
});

import LoginScreen from "../src/screens/LoginScreen";
import ProductDetailsPreview from "../src/screens/ProductDetailsPreview";
import RegisterProductScreen from "../src/screens/RegisterProductScreen";
import { AuthService } from "../src/services/AuthService";
import { ProductService } from "../src/services/ProductService";

const nav = () =>
  ({
    navigate: jest.fn(),
    replace: jest.fn(),
    reset: jest.fn(),
    goBack: jest.fn(),
  }) as any;

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(Alert, "alert").mockImplementation(() => {});
  jest.spyOn(console, "error").mockImplementation(() => {});
});

describe("LoginScreen", () => {
  it("sends the password exactly as typed (no trimming)", async () => {
    (AuthService.login as jest.Mock).mockResolvedValue({});
    const navigation = nav();
    await render(
      <LoginScreen navigation={navigation} route={{} as any} />,
    );

    await fireEvent.changeText(
      screen.getByPlaceholderText("E-mail address"),
      "  user@example.com ",
    );
    await fireEvent.changeText(
      screen.getByPlaceholderText("Password"),
      " pass with spaces ",
    );
    await fireEvent.press(screen.getByLabelText("Log in"));

    expect(AuthService.login).toHaveBeenCalledWith(
      "user@example.com", // email is still trimmed
      " pass with spaces ",
    );
    expect(navigation.replace).toHaveBeenCalledWith("Dashboard");
  });

  it("still rejects a whitespace-only password", async () => {
    await render(<LoginScreen navigation={nav()} route={{} as any} />);
    await fireEvent.changeText(
      screen.getByPlaceholderText("E-mail address"),
      "user@example.com",
    );
    await fireEvent.changeText(screen.getByPlaceholderText("Password"), "   ");
    await fireEvent.press(screen.getByLabelText("Log in"));

    expect(screen.getByText("Password is required")).toBeTruthy();
    expect(AuthService.login).not.toHaveBeenCalled();
  });
});

describe("ProductDetailsPreview", () => {
  const sparseProduct = {
    id: "p1",
    itemName: "Laptop",
    assetCode: "ASYA-1234",
    qrCode: "ASYA-1234",
  } as any; // brand/category/unit/date/location missing

  it("shows display fallbacks for missing fields", async () => {
    await render(
      <ProductDetailsPreview
        navigation={nav()}
        route={{ params: { product: sparseProduct } } as any}
      />,
    );
    expect(screen.getByText("Generic")).toBeTruthy();
    expect(screen.getByText("Uncategorized")).toBeTruthy();
  });

  it("passes raw values (not display placeholders) to the edit form", async () => {
    const navigation = nav();
    await render(
      <ProductDetailsPreview
        navigation={navigation}
        route={{ params: { product: sparseProduct } } as any}
      />,
    );
    await fireEvent.press(screen.getByLabelText("Edit product"));

    const { editProduct } = navigation.navigate.mock.calls[0][1];
    expect(editProduct).toMatchObject({
      id: "p1",
      itemName: "Laptop",
      brand: "",
      category: "",
      unit: "",
      purchaseDate: "",
      location: "",
    });
  });
});

describe("RegisterProductScreen", () => {
  it("clears legacy placeholder values so they can't be saved back", async () => {
    await render(
      <RegisterProductScreen
        navigation={nav()}
        route={
          {
            params: {
              editProduct: {
                id: "p1",
                itemName: "Laptop",
                assetCode: "ASYA-1234",
                brand: "Generic",
                category: "Uncategorized", // not a real category
                unit: "Piece",
                purchaseDate: "N/A",
                location: "N/A",
              },
            },
          } as any
        }
      />,
    );

    expect(screen.getByText("Select Category")).toBeTruthy();
    expect(screen.getByText("mm/dd/yyyy")).toBeTruthy();
    expect(screen.queryByDisplayValue("N/A")).toBeNull();
    expect(screen.getByText("Piece")).toBeTruthy(); // valid values are kept
    expect(screen.getByLabelText("Update Product")).toBeDisabled();
  });

  it("pre-fills and locks the asset code from the scanned QR", async () => {
    await render(
      <RegisterProductScreen
        navigation={nav()}
        route={{ params: { scannedCode: "ASYA-1234" } } as any}
      />,
    );
    const assetInput = screen.getByDisplayValue("ASYA-1234");
    expect(assetInput.props.editable).toBe(false);
  });

  it("blocks creating a product whose asset code is already used", async () => {
    (ProductService.isQRCodeTaken as jest.Mock).mockResolvedValue(false);
    (ProductService.isAssetCodeTaken as jest.Mock).mockResolvedValue(true);

    await render(
      <RegisterProductScreen
        navigation={nav()}
        route={{ params: { scannedCode: "ASYA-1234" } } as any}
      />,
    );

    await fireEvent.changeText(
      screen.getByPlaceholderText("e.g. Laptop"),
      "Laptop",
    );
    await fireEvent.press(screen.getByText("Select Category"));
    await fireEvent.press(screen.getByText("Equipment"));
    await fireEvent.press(screen.getByText("Select Unit"));
    await fireEvent.press(screen.getByText("Piece"));
    await fireEvent.press(screen.getByText("mm/dd/yyyy")); // mock picks a date
    await fireEvent.changeText(
      screen.getByPlaceholderText("e.g. Storage Room, 3F"),
      "Storage Room",
    );

    await act(async () => {
      fireEvent.press(screen.getByLabelText("Add Product"));
    });

    expect(ProductService.isAssetCodeTaken).toHaveBeenCalledWith("ASYA-1234");
    expect((Alert.alert as jest.Mock).mock.calls[0][0]).toBe(
      "Duplicate Asset Code",
    );
    expect(ProductService.saveProduct).not.toHaveBeenCalled();
  });
});
