import { Tabs } from 'expo-router';
import { CircleUser, ReceiptText, Store } from 'lucide-react-native';

import { tabScreenOptions } from '@/components/TabBar';

export default function CustomerTabs() {
  return (
    <Tabs screenOptions={tabScreenOptions}>
      <Tabs.Screen name="index" options={{ title: 'Shop', tabBarIcon: ({ color }) => <Store size={22} color={color} /> }} />
      <Tabs.Screen name="orders" options={{ title: 'Orders', tabBarIcon: ({ color }) => <ReceiptText size={22} color={color} /> }} />
      <Tabs.Screen name="account" options={{ title: 'Account', tabBarIcon: ({ color }) => <CircleUser size={22} color={color} /> }} />
    </Tabs>
  );
}
