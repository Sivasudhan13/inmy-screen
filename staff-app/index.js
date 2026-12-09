import { AppRegistry } from 'react-native';
import messaging from '@react-native-firebase/messaging';
import App from './src/App';
import { name as appName } from './app.json';

messaging().setBackgroundMessageHandler(async () => {
  // Handled by system notification tray when app is in background/killed
});

AppRegistry.registerComponent(appName, () => App);
