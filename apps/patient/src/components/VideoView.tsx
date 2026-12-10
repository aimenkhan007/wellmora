import type { StyleProp, ViewStyle } from 'react-native';
import { View } from 'react-native';

/** Native video surface. react-native-webrtc's RTCView renders a MediaStream by its URL. */
export function VideoView({ stream, mirror, style }: { stream: any; mirror?: boolean; muted?: boolean; style?: StyleProp<ViewStyle>; testID?: string }) {
  if (!stream) return <View style={style} />;
  try {
    const { RTCView } = require('react-native-webrtc');
    return <RTCView streamURL={stream.toURL()} mirror={mirror} objectFit="cover" style={style} />;
  } catch {
    return <View style={style} />;
  }
}
