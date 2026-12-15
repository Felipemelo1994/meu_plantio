import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppIcon } from '../AppIcon';
import { LeafStamp } from '../LeafStamp';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

/** Folhas espalhadas no fundo (posições em fração da área; tamanho em px). */
const LEAVES: { x: number; y: number; size: number; rotate: number; opacity: number }[] = [
  { x: 0.08, y: 0.22, size: 64, rotate: -28, opacity: 0.07 },
  { x: 0.3, y: 0.55, size: 38, rotate: 40, opacity: 0.06 },
  { x: 0.62, y: 0.3, size: 50, rotate: 12, opacity: 0.05 },
  { x: 0.86, y: 0.62, size: 72, rotate: -52, opacity: 0.07 },
  { x: 0.48, y: 0.82, size: 44, rotate: 70, opacity: 0.05 },
  { x: 0.12, y: 0.78, size: 30, rotate: 15, opacity: 0.06 },
];

const BLOBS = [
  { id: 'a', x: 0.82, y: 0.18, r: 0.85, color: '#23A763', opacity: 0.55 },
  { id: 'b', x: 0.1, y: 0.7, r: 0.75, color: '#0F6B45', opacity: 0.6 },
  { id: 'c', x: 0.5, y: 1.0, r: 0.7, color: '#3DDC84', opacity: 0.16 },
  { id: 'd', x: 0.0, y: 0.0, r: 0.6, color: '#3B4D43', opacity: 0.5 },
];

/**
 * Arte do topo nas telas sem mapa: verde profundo com brilhos difusos e folhas apagadas ao fundo,
 * mais um ícone grande e translúcido (o "assunto" da tela).
 */
export function HeroArt({ icon }: { icon?: keyof typeof Ionicons.glyphMap }) {
  const [size, setSize] = useState({ w: 400, h: 400 });
  const { w, h } = size;
  return (
    <View
      style={[StyleSheet.absoluteFill, styles.base]}
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      pointerEvents="none"
    >
      <Svg width={w} height={h} style={StyleSheet.absoluteFill}>
        <Defs>
          {BLOBS.map((b) => (
            <RadialGradient key={b.id} id={`hero-${b.id}`} cx={b.x * w} cy={b.y * h} r={b.r * w} gradientUnits="userSpaceOnUse">
              <Stop offset="0" stopColor={b.color} stopOpacity={b.opacity} />
              <Stop offset="0.5" stopColor={b.color} stopOpacity={b.opacity * 0.4} />
              <Stop offset="1" stopColor={b.color} stopOpacity={0} />
            </RadialGradient>
          ))}
        </Defs>
        {BLOBS.map((b) => (
          <Rect key={b.id} x={0} y={0} width={w} height={h} fill={`url(#hero-${b.id})`} />
        ))}
      </Svg>
      {LEAVES.map((l, i) => (
        <LeafStamp
          key={i}
          size={l.size}
          color="#C6F1CF"
          style={{
            position: 'absolute',
            left: l.x * w - l.size / 2,
            top: l.y * h - l.size / 2,
            opacity: l.opacity,
            transform: [{ rotate: `${l.rotate}deg` }],
          }}
        />
      ))}
      {icon ? <AppIcon name={icon} size={210} color="#C6F1CF" style={[styles.icon, { top: h * 0.12 }]} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  base: { backgroundColor: '#07160D' },
  icon: { position: 'absolute', right: -36, opacity: 0.1, transform: [{ rotate: '-14deg' }] },
});
