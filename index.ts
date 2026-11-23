import { registerWidgetTaskHandler } from 'react-native-android-widget';
import { widgetTaskHandler } from './widgets/widgetTaskHandler';

// The home-screen widget renders in a headless task, possibly with the app closed.
registerWidgetTaskHandler(widgetTaskHandler);

import 'expo-router/entry';
