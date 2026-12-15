import { Capacitor } from "@capacitor/core";
import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";

export type HapticType = "light" | "medium" | "heavy" | "selection" | "success" | "warning" | "error";

export async function triggerHaptic(type: HapticType = "light") {
  if (!Capacitor.isNativePlatform()) return;
  try {
    if (type === "selection") {
      await Haptics.selectionChanged();
    } else if (type === "success" || type === "warning" || type === "error") {
      const notif =
        type === "error"
          ? NotificationType.Error
          : type === "warning"
          ? NotificationType.Warning
          : NotificationType.Success;
      await Haptics.notification({ type: notif });
    } else {
      const style =
        type === "heavy"
          ? ImpactStyle.Heavy
          : type === "medium"
          ? ImpactStyle.Medium
          : ImpactStyle.Light;
      await Haptics.impact({ style });
    }
  } catch {
    // Ignore if unsupported on current environment
  }
}

export const haptics = {
  trigger: triggerHaptic,
  impact: async (style: "light" | "medium" | "heavy" = "light") => triggerHaptic(style),
  selection: async () => triggerHaptic("selection"),
  notification: async (type: "success" | "warning" | "error" = "success") => triggerHaptic(type),
};

export const haptic = Object.assign(triggerHaptic, haptics);
