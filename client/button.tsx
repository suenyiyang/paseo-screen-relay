import { Pressable, StyleSheet, Text } from "react-native";
import type { PluginScreenProps } from "@getpaseo/plugin/client";
import { Icon } from "@getpaseo/plugin/client/ui";
export type Colors = PluginScreenProps["theme"]["colors"];
const blue = "#205EA6";
const buttonRadius = 8;
export function Button({
  label,
  icon,
  onPress,
  colors,
  primary,
  selected,
  iconOnly,
  disabled,
  textOnly = false,
}: {
  label: string;
  icon?: string;
  onPress: () => void;
  colors: Colors;
  primary?: boolean;
  selected?: boolean;
  iconOnly?: boolean;
  disabled?: boolean;
  textOnly?: boolean;
}) {
  const ink =
    textOnly && primary
      ? blue
      : primary || selected
        ? "white"
        : colors.foreground;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected, disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          backgroundColor: textOnly
            ? "transparent"
            : primary || selected
              ? blue
              : colors.surface1,
          ...(textOnly && { paddingHorizontal: 6 }),
          opacity: pressed || disabled ? 0.65 : 1,
          borderRadius:
            selected !== undefined ? 0 : iconOnly ? 99 : buttonRadius,
        },
      ]}
    >
      {icon && <Icon name={icon} size={16} color={ink} />}
      {!iconOnly && (
        <Text style={{ color: ink, fontWeight: "600", fontSize: 13 }}>
          {label}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 34,
    paddingHorizontal: 10,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
});
