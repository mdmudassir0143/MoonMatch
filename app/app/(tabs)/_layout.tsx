import { Tabs } from 'expo-router'
import { StyleSheet } from 'react-native'
import { Icon, type IconName } from '../../src/components/Icon'
import { copy } from '../../src/copy'
import { useTheme } from '../../src/useTheme'

const icon = (name: IconName) =>
  function TabIcon({ focused }: { focused: boolean }) {
    const { colors } = useTheme()
    return <Icon name={name} size={26} color={focused ? colors.brand : colors.muted} />
  }

/** Icon-only bottom nav (mockups): Deck · Top Picks · Matches · Hall of Flames · Me. */
export default function TabsLayout() {
  const { colors } = useTheme()

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.ink },
        tabBarShowLabel: false,
        tabBarStyle: {
          backgroundColor: colors.ink,
          borderTopColor: colors.line,
          borderTopWidth: StyleSheet.hairlineWidth,
          elevation: 0,
        },
        tabBarActiveTintColor: colors.brand,
        tabBarInactiveTintColor: colors.muted,
      }}
    >
      <Tabs.Screen name="index" options={{ title: copy.tabs.deck, tabBarIcon: icon('cards') }} />
      <Tabs.Screen name="picks" options={{ title: copy.tabs.picks, tabBarIcon: icon('crown-simple') }} />
      <Tabs.Screen name="matches" options={{ title: copy.tabs.matches, tabBarIcon: icon('chats-circle') }} />
      <Tabs.Screen name="leaderboard" options={{ title: copy.tabs.hallOfFlames, tabBarIcon: icon('fire') }} />
      <Tabs.Screen name="profile" options={{ title: copy.tabs.me, tabBarIcon: icon('user-circle') }} />
    </Tabs>
  )
}
