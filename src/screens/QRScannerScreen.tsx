import React, { useEffect, useState } from "react";
import {
  View,
  useWindowDimensions,
  Text,
  StyleSheet,
  TouchableOpacity,
  Animated,
  ActivityIndicator,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import { CameraView, useCameraPermissions } from "expo-camera";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types";
import { useAuth } from "../hooks/useAuth";
import { useScanner, type TargetRect } from "../hooks/useScanner";

// The scan frame is 60% of the screen width, kept between these bounds:
// ~240pt on phones (as before), up to 320pt on tablets.
const MIN_TARGET_SIZE = 240;
const MAX_TARGET_SIZE = 320;
const TARGET_WIDTH_RATIO = 0.6;

type Props = NativeStackScreenProps<RootStackParamList, "QRScannerScreen">;

export default function ScannerScreen({ navigation }: Props) {
  const [permission, requestPermission] = useCameraPermissions();
  const [animationValue] = useState(new Animated.Value(0));
  const { isAdmin } = useAuth();
  const { width: windowWidth } = useWindowDimensions();
  const targetSize = Math.round(
    Math.min(
      Math.max(windowWidth * TARGET_WIDTH_RATIO, MIN_TARGET_SIZE),
      MAX_TARGET_SIZE,
    ),
  );
  // Frame position within the overlay (which shares the CameraView's
  // coordinate space): row offset from the top, square offset within the row.
  const [rowY, setRowY] = useState<number | null>(null);
  const [squareX, setSquareX] = useState<number | null>(null);
  const targetRect: TargetRect | null =
    rowY === null || squareX === null
      ? null
      : { x: squareX, y: rowY, width: targetSize, height: targetSize };

  const { scanned, guideText, isAligned, isCheckingDB, handleBarcodeScanned } =
    useScanner({
      targetRect,
      isAdmin,
      onNavigateToRegister: (scannedCode) =>
        navigation.replace("RegisterProduct", { scannedCode }),
      onNavigateToDetails: (product) =>
        navigation.replace("ProductDetailsPreview", { product }),
    });

  useEffect(() => {
    const loopAnimation = Animated.loop(
      Animated.sequence([
        Animated.timing(animationValue, {
          toValue: 1,
          duration: 2000,
          useNativeDriver: true,
        }),
        Animated.timing(animationValue, {
          toValue: 0,
          duration: 2000,
          useNativeDriver: true,
        }),
      ]),
    );
    loopAnimation.start();
    return () => loopAnimation.stop();
  }, []);

  const laserTranslateY = animationValue.interpolate({
    inputRange: [0, 1],
    outputRange: [0, targetSize - 20],
  });

  if (!permission) {
    return (
      <View style={styles.fallbackContainer}>
        <Text style={styles.infoText}>Requesting camera permission...</Text>
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={styles.fallbackContainer}>
        <Text style={styles.errorText}>
          We need your permission to open the camera scanner.
        </Text>
        <TouchableOpacity
          style={styles.permissionButton}
          onPress={requestPermission}
        >
          <Text style={styles.permissionButtonText}>
            Grant Camera Permission
          </Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <CameraView
        style={StyleSheet.absoluteFill}
        barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
        onBarcodeScanned={scanned ? undefined : handleBarcodeScanned}
      />

      <View style={styles.maskContainer}>
        <View style={styles.maskRow}>
          <SafeAreaView style={styles.header}>
            <TouchableOpacity
              onPress={() => navigation.navigate("Dashboard")}
              style={styles.backButton}
              accessibilityRole="button"
              accessibilityLabel="Close scanner"
            >
              <Feather name="x" size={26} color="#FFFFFF" />
            </TouchableOpacity>
            <Text style={styles.headerText}>Secure Asset Scan</Text>
            <View style={{ width: 40 }} />
          </SafeAreaView>
        </View>

        <View
          style={[styles.centerRow, { height: targetSize }]}
          onLayout={(e) => setRowY(e.nativeEvent.layout.y)}
        >
          <View style={styles.sideMask} />
          <View
            style={[
              styles.targetSquare,
              { width: targetSize, height: targetSize },
            ]}
            onLayout={(e) => setSquareX(e.nativeEvent.layout.x)}
          >
            <Animated.View
              style={[
                styles.laserLine,
                {
                  transform: [{ translateY: laserTranslateY }],
                  backgroundColor: isAligned ? "#34C759" : "#FF3B30",
                  shadowColor: isAligned ? "#34C759" : "#FF3B30",
                },
              ]}
            />
            <View
              style={[
                styles.corner,
                styles.topLeft,
                { borderColor: isAligned ? "#34C759" : "#FFFFFF" },
              ]}
            />
            <View
              style={[
                styles.corner,
                styles.topRight,
                { borderColor: isAligned ? "#34C759" : "#FFFFFF" },
              ]}
            />
            <View
              style={[
                styles.corner,
                styles.bottomLeft,
                { borderColor: isAligned ? "#34C759" : "#FFFFFF" },
              ]}
            />
            <View
              style={[
                styles.corner,
                styles.bottomRight,
                { borderColor: isAligned ? "#34C759" : "#FFFFFF" },
              ]}
            />
          </View>
          <View style={styles.sideMask} />
        </View>

        <View style={[styles.maskRow, styles.footerRow]}>
          <Text
            style={[
              styles.hintText,
              {
                color: guideText.includes("Multiple")
                  ? "#FF3B30"
                  : isAligned
                    ? "#34C759"
                    : "#E5E5EA",
              },
            ]}
          >
            {guideText}
          </Text>
          {isCheckingDB && (
            <ActivityIndicator
              color="#34C759"
              size="small"
              style={{ marginTop: 12 }}
            />
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#000000" },
  fallbackContainer: {
    flex: 1,
    backgroundColor: "#FFFFFF",
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 40,
  },
  infoText: { color: "#55555C", fontSize: 16 },
  errorText: {
    color: "#55555C",
    fontSize: 16,
    textAlign: "center",
    marginBottom: 20,
  },
  permissionButton: {
    backgroundColor: "#6C7075",
    paddingVertical: 12,
    paddingHorizontal: 25,
    borderRadius: 25,
  },
  permissionButtonText: { color: "#FFFFFF", fontSize: 15, fontWeight: "600" },
  maskContainer: {
    ...StyleSheet.absoluteFill,
    justifyContent: "space-between",
  },
  maskRow: {
    flex: 1,
    backgroundColor: "rgba(0, 0, 0, 0.65)",
    width: "100%",
    justifyContent: "center",
    alignItems: "center",
  },
  header: {
    flexDirection: "row",
    width: "100%",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 25,
  },
  backButton: { padding: 6 },
  headerText: {
    color: "#FFFFFF",
    fontSize: 18,
    fontWeight: "600",
    letterSpacing: 0.5,
  },
  centerRow: { flexDirection: "row" },
  sideMask: { flex: 1, backgroundColor: "rgba(0, 0, 0, 0.65)" },
  targetSquare: {
    position: "relative",
    backgroundColor: "transparent",
  },
  laserLine: {
    height: 3,
    width: "100%",
    position: "absolute",
    zIndex: 10,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.8,
    shadowRadius: 4,
  },
  corner: { position: "absolute", width: 24, height: 24, zIndex: 11 },
  topLeft: { top: 0, left: 0, borderTopWidth: 4, borderLeftWidth: 4 },
  topRight: { top: 0, right: 0, borderTopWidth: 4, borderRightWidth: 4 },
  bottomLeft: { bottom: 0, left: 0, borderBottomWidth: 4, borderLeftWidth: 4 },
  bottomRight: {
    bottom: 0,
    right: 0,
    borderBottomWidth: 4,
    borderRightWidth: 4,
  },
  footerRow: {
    paddingBottom: 40,
    justifyContent: "flex-start",
    paddingTop: 40,
  },
  hintText: {
    fontSize: 15,
    textAlign: "center",
    paddingHorizontal: 40,
    fontWeight: "600",
  },
});
