import { Tabs } from 'expo-router';
import { CircleUser, Truck } from 'lucide-react-native';

import { tabScreenOptions } from '@/components/TabBar';

export default function DriverTabs() {
  return (
    <Tabs screenOptions={tabScreenOptions}>
      <Tabs.Screen name="index" options={{ title: 'Deliveries', tabBarIcon: ({ color }) => <Truck size={22} color={color} /> }} />
      <Tabs.Screen name="account" options={{ title: 'Account', tabBarIcon: ({ color }) => <CircleUser size={22} color={color} /> }} />
    </Tabs>
  );
}
