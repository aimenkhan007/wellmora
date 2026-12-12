import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Text } from './ui';
import { colors } from '../theme';

export function ScreenHeader({ title, back = true }: { title: string; back?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingTop: 4, paddingBottom: 8 }}>
      {back ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={4}
          style={{ width: 44, height: 44, marginLeft: -10, alignItems: 'center', justifyContent: 'center', borderRadius: 22 }}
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
