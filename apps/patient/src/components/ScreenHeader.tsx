import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Text } from './ui';
import { colors } from '../theme';

export function ScreenHeader({ title, back = true }: { title: string; back?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingTop: 8, paddingBottom: 12 }}>
      {back ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={12}
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        >
          <Ionicons name="arrow-back" size={24} color={colors.ink} />
        </Pressable>
      ) : null}
      <Text weight="bold" accessibilityRole="header" style={{ fontSize: 26 }}>
        {title}
      </Text>
    </View>
  );
}
