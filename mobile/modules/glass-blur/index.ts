import { createElement, useEffect, useState, type ComponentType } from 'react';
import { findNodeHandle, processColor, StyleSheet } from 'react-native';
import { requireNativeViewManager, requireOptionalNativeModule } from 'expo-modules-core';

interface NativeProps {
  targetId?: number | null;
  radius: number;
  saturation?: number;
  overlayColor?: number | null;
  fallbackColor?: number | null;
  pointerEvents?: 'none';
  style?: unknown;
}

/** Só existe no Android com o app nativo novo (o app de desenvolvimento antigo não tem: cai no expo-blur). */
const available = !!requireOptionalNativeModule('GlassBlur');
const NativeGlassBlur: ComponentType<NativeProps> | null = available ? requireNativeViewManager<NativeProps>('GlassBlur') : null;

/** Se o desfoque leve existe neste aparelho. */
export const hasGlassBlur = available;

export interface GlassBlurProps {
  /** O `BlurTargetView` do expo-blur cujo conteúdo é desfocado. */
  target: { readonly current: unknown };
  /** Raio do desfoque, em dp. */
  radius: number;
  /** Saturação das cores desfocadas (1 = igual; acima de 1 = mais vivas). */
  saturation?: number;
  /** Cor por cima do desfoque. */
  overlayColor?: string;
  /** Cor no lugar do desfoque quando ele não existe neste aparelho (Android < 12). */
  fallbackColor?: string;
}

/**
 * Vidro desfocado leve (Android): desfoca só a área dele, em resolução reduzida, a partir do conteúdo que o alvo
 * do expo-blur já grava. Preenche o pai.
 */
export function GlassBlur({ target, radius, saturation = 1, overlayColor, fallbackColor }: GlassBlurProps) {
  const [targetId, setTargetId] = useState<number | null>(null);
  useEffect(() => {
    // A tag nativa do alvo só existe depois de montar (o expo-blur faz o mesmo no componentDidMount)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTargetId(target.current ? (findNodeHandle(target.current as Parameters<typeof findNodeHandle>[0]) ?? null) : null);
  }, [target]);
  if (!NativeGlassBlur) return null;
  return createElement(NativeGlassBlur, {
    targetId,
    radius,
    saturation,
    overlayColor: overlayColor ? (processColor(overlayColor) as number) : 0,
    fallbackColor: fallbackColor ? (processColor(fallbackColor) as number) : 0,
    pointerEvents: 'none',
    style: StyleSheet.absoluteFill,
  });
}
