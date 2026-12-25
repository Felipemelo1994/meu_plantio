// Tipos dos ícones Unicons para React Native (o pacote não traz os dele): cada arquivo exporta um componente SVG.
declare module '@iconscout/react-native-unicons/icons/*' {
  import type { ComponentType } from 'react';
  import type { SvgProps } from 'react-native-svg';

  const Icon: ComponentType<SvgProps & { size?: number | string; color?: string }>;
  export default Icon;
}
