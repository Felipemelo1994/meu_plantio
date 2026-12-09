import type { ReactNode } from 'react';
import { Pressable, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring } from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { motion } from '@/theme/tokens';

export interface PressableScaleProps extends Omit<PressableProps, 'style' | 'children'> {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Escala ao pressionar (padrão 0.96). */
  scaleTo?: number;
  /** Feedback háptico leve no toque (padrão: sim). */
  haptic?: boolean;
}

/** Área tocável que "afunda" com mola ao pressionar e volta com um leve rebote. */
export function PressableScale({ children, style, scaleTo = 0.96, haptic = true, onPressIn, onPressOut, onPress, disabled, ...rest }: PressableScaleProps) {
  const scale = useSharedValue(1);
  const animated = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <Animated.View style={[animated, style, disabled ? { opacity: 0.5 } : null]}>
      <Pressable
        {...rest}
        disabled={disabled}
        onPressIn={(e) => {
          scale.set(withSpring(scaleTo, motion.press));
          onPressIn?.(e);
        }}
        onPressOut={(e) => {
          scale.set(withSpring(1, motion.press));
          onPressOut?.(e);
        }}
        onPress={(e) => {
          if (haptic) Haptics.selectionAsync().catch(() => {});
          onPress?.(e);
        }}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}
