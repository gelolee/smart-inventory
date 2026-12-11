import React, { useState } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Platform,
  Image,
  Alert,
  useWindowDimensions,
  ScrollView,
} from "react-native";
import Flaticon from "../components/Flaticon";
import { SafeAreaView } from "react-native-safe-area-context";
import { ActivityIndicator } from "react-native";
import { AuthService } from "../services/AuthService";
import { useAuth } from "../hooks/useAuth";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";
import type { RootStackParamList } from "../navigation/types";
import { getTimeBasedGreeting } from "../utils/date";

type Props = NativeStackScreenProps<RootStackParamList, "Dashboard">;

const GRID_GAP = 10;
const GRID_HORIZONTAL_PADDING = 20;
const GRID_VERTICAL_PADDING = 8;
// Low enough that narrow (<320pt) phones keep 2 columns, and short phones
// can shrink the grid to fit instead of cutting off the bottom row.
const MIN_BUTTON_SIZE = 100;
const MAX_BUTTON_SIZE = 200;
// Below this window height, use a slimmer footer to give the grid room.
const COMPACT_HEIGHT = 700;

export default function DashboardScreen({ navigation }: Props) {
  const { isAdmin, isStaff, user, loading } = useAuth();
  const hasNoRole = !loading && !!user && !isAdmin && !isStaff;
  const [logoLoaded, setLogoLoaded] = useState(false);
  const { width, height } = useWindowDimensions();

  // Height of the area between the greeting and the footer, measured on
  // layout, so the grid can be sized to fit it.
  const [gridAreaHeight, setGridAreaHeight] = useState<number | null>(null);
  const isCompact = height < COMPACT_HEIGHT;

  const handleLogout = () => {
    Alert.alert("Log Out", "Are you sure you want to log out?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Log Out",
        style: "destructive",
        onPress: async () => {
          try {
            await AuthService.logout();
            navigation.replace("Login");
          } catch (error) {
            console.error("Logout failed:", error);
            Alert.alert(
              "Log Out Failed",
              "Could not log out. Please check your connection and try again.",
            );
          }
        },
      },
    ]);
  };

  const menuItems = [
    isAdmin && {
      key: "add",
      icon: "qrCode",
      label: "Add QR Code",
      onPress: () => navigation.navigate("AddQr"),
    },
    {
      key: "scan",
      icon: "qrScan",
      label: "Scan QR Tag",
      onPress: () => navigation.navigate("QRScannerScreen"),
    },
    {
      key: "products",
      icon: "box",
      label: "Products",
      onPress: () => navigation.navigate("ProductDetails"),
    },
    isAdmin && {
      key: "inventory",
      icon: "boxes",
      label: "Export Inventory",
      onPress: () => navigation.navigate("Inventory"),
    },
  ].filter(Boolean) as {
    key: string;
    icon: string;
    label: string;
    onPress: () => void;
  }[];

  // Columns that divide the buttons evenly: 2 on phones, all in one row on
  // wide screens (never 3 + 1 orphan for the admin's 4 buttons).
  const itemCount = Math.max(menuItems.length, 1);
  const columns = width >= 700 ? Math.min(4, itemCount) : Math.min(2, itemCount);
  const rows = Math.ceil(itemCount / columns);

  // Size buttons to fit BOTH the width and the measured height, so short
  // phones show every row without scrolling. Scroll remains a fallback.
  const sizeFromWidth =
    (width - GRID_HORIZONTAL_PADDING * 2 - GRID_GAP * (columns - 1)) / columns;
  const sizeFromHeight =
    gridAreaHeight === null
      ? Infinity
      : (gridAreaHeight - GRID_VERTICAL_PADDING * 2 - GRID_GAP * (rows - 1)) /
        rows;
  const buttonSize = Math.floor(
    Math.min(
      Math.max(Math.min(sizeFromWidth, sizeFromHeight), MIN_BUTTON_SIZE),
      MAX_BUTTON_SIZE,
    ),
  );

  const buttonRadius = buttonSize * 0.25;
  const iconSize = buttonSize * 0.2;
  const buttonFontSize = Math.max(13, Math.min(18, buttonSize * 0.11));

  const logoWidth = isCompact ? 110 : 140;
  const logoHeight = isCompact ? 60 : 80;

  return (
    <SafeAreaView style={styles.container}>
      {/* Top Header Bar */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle} maxFontSizeMultiplier={1.3}>
            Inventory
          </Text>
          <Text style={styles.headerTitleSub} maxFontSizeMultiplier={1.3}>
            Dashboard
          </Text>
        </View>
        <TouchableOpacity
          onPress={handleLogout}
          style={styles.headerButton}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel="Log out"
        >
          <Flaticon name="exit" size={24} color="#8E8E93" />
        </TouchableOpacity>
      </View>
      <View style={styles.divider} />

      {/* Greeting */}
      <View style={styles.greetingContainer}>
        {loading ? (
          <>
            <View
              style={[
                styles.skeletonBlock,
                { width: 100, height: 14, marginBottom: 6 },
              ]}
            />
            <View style={[styles.skeletonBlock, { width: 70, height: 22 }]} />
          </>
        ) : (
          <>
            <Text style={styles.greetingText} maxFontSizeMultiplier={1.3}>
              {getTimeBasedGreeting()},{" "}
            </Text>
            <Text style={styles.greetingRole} maxFontSizeMultiplier={1.3}>
              {isAdmin ? "Admin" : isStaff ? "Staff" : "Guest"}!
            </Text>
            {hasNoRole && (
              <Text
                maxFontSizeMultiplier={1.3}
                style={{
                  marginTop: 6,
                  fontSize: 13,
                  color: "#B3261E",
                  fontFamily: "Helvetica-three",
                }}
              >
                Your account has no role assigned. Contact an administrator
                for access.
              </Text>
            )}
          </>
        )}
      </View>

      {/* Main Menu Form Content */}
      {loading ? (
        <View style={styles.menuLoadingContainer}>
          <ActivityIndicator size="large" color="#6C7075" />
        </View>
      ) : (
        <ScrollView
          style={styles.menuScroll}
          contentContainerStyle={styles.menuContainer}
          onLayout={(e) => setGridAreaHeight(e.nativeEvent.layout.height)}
          showsVerticalScrollIndicator={false}
        >
          <View
            style={[
              styles.grid,
              {
                gap: GRID_GAP,
                // Hide until measured so buttons don't visibly resize.
                opacity: gridAreaHeight === null ? 0 : 1,
              },
            ]}
          >
            {menuItems.map((item) => (
              <TouchableOpacity
                key={item.key}
                accessibilityRole="button"
                accessibilityLabel={item.label}
                style={[
                  styles.menuButton,
                  {
                    width: buttonSize,
                    height: buttonSize,
                    borderRadius: buttonRadius,
                  },
                ]}
                activeOpacity={0.8}
                onPress={item.onPress}
              >
                <Flaticon
                  name={item.icon}
                  size={iconSize}
                  color="#FFFFFF"
                  style={styles.buttonIcon}
                />
                <Text
                  style={[styles.menuButtonText, { fontSize: buttonFontSize }]}
                  maxFontSizeMultiplier={1.2}
                >
                  {item.label}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </ScrollView>
      )}

      <View
        style={[styles.footer, { paddingVertical: isCompact ? 14 : 30 }]}
      >
        <View
          style={[
            styles.logoWrapper,
            { width: logoWidth, height: logoHeight },
          ]}
        >
          {!logoLoaded && <View style={styles.logoSkeleton} />}
          <Image
            source={require("../../assets/logo/logo-ac.png")}
            style={[
              styles.logoImage,
              { width: logoWidth, height: logoHeight },
            ]}
            onLoad={() => setLogoLoaded(true)}
            fadeDuration={0}
          />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#FFFFFF",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 15,
  },
  headerButton: {
    padding: 5,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: "600",
    color: "#55555C",
    lineHeight: 22,
    fontFamily: "Helvetica-one",
  },
  headerTitleSub: {
    fontSize: 20,
    fontWeight: "600",
    color: "#55555C",
    lineHeight: 22,
    fontFamily: "Helvetica-one",
  },
  divider: {
    height: 1,
    backgroundColor: "#E5E5EA",
    marginHorizontal: 24,
    marginBottom: 20,
  },
  menuScroll: {
    flex: 1,
  },
  menuContainer: {
    flexGrow: 1,
    paddingHorizontal: GRID_HORIZONTAL_PADDING,
    paddingVertical: GRID_VERTICAL_PADDING,
    justifyContent: "center",
  },
  grid: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "center",
  },
  menuButton: {
    flexDirection: "column-reverse",
    backgroundColor: "#6C7075",
    // Keeps wide labels like "Export Inventory" off the edges.
    paddingHorizontal: 8,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 1,
    elevation: 2,
  },
  buttonIcon: {
    marginTop: 5,
  },
  menuButtonText: {
    color: "#FFFFFF",
    fontWeight: "600",
    fontFamily: "Helvetica-three",
    letterSpacing: 0.3,
    textAlign: "center",
  },
  greetingContainer: {
    paddingHorizontal: 20,
    marginTop: -4,
    marginBottom: 15,
  },
  greetingText: {
    fontSize: 20,
    fontFamily: "Helvetica-three",
    color: "#76767C", // 4.5:1 on white (was #AEAEB2, 2.2:1)
    textTransform: "uppercase",
    letterSpacing: 1.2,
  },
  greetingRole: {
    fontSize: 22,
    fontFamily: "Helvetica-two",
    color: "#3A3F47",
    marginTop: 2,
  },
  menuLoadingContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  skeletonBlock: {
    backgroundColor: "#E5E5EA",
    borderRadius: 4,
  },
  footer: {
    alignItems: "center",
    paddingVertical: 30,
    width: "100%",
  },
  logoWrapper: {
    width: 140,
    height: 80,
    justifyContent: "center",
    alignItems: "center",
  },
  logoImage: {
    width: 140,
    height: 80,
    resizeMode: "contain",
  },
  logoSkeleton: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: "#E5E5EA",
    borderRadius: 8,
  },
});
