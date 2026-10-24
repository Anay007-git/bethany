import 'react-native-gesture-handler';
import 'react-native-url-polyfill/auto';
import { enableScreens } from 'react-native-screens';
import * as SplashScreen from 'expo-splash-screen';
import { registerRootComponent } from 'expo';
import App from './App';

// Disable native screens to prevent crash on Old Architecture (newArchEnabled=false)
enableScreens(false);

// Prevent splash screen auto-hide before App mounts
SplashScreen.preventAutoHideAsync().catch(() => {});

registerRootComponent(App);

