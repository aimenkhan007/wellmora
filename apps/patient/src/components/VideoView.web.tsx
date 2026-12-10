import { useEffect, useRef } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

/** Web preview: a plain <video> element bound to the MediaStream. */
export function VideoView({ stream, mirror, muted, style, testID }: { stream: any; mirror?: boolean; muted?: boolean; style?: StyleProp<ViewStyle>; testID?: string }) {
  const ref = useRef<HTMLVideoElement | null>(null);
  useEffect(() => {
    if (ref.current) ref.current.srcObject = stream ?? null;
  }, [stream]);
  return (
    <View style={[{ overflow: 'hidden' }, style]}>
      <video
        ref={ref}
        data-testid={testID}
        autoPlay
        playsInline
        muted={muted}
        style={{ width: '100%', height: '100%', objectFit: 'cover', transform: mirror ? 'scaleX(-1)' : undefined }}
      />
    </View>
  );
}
